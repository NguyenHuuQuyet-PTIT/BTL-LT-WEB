import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../app.js";
import { User } from "../models/User.js";
import { Court } from "../models/Court.js";
import { Booking, migrateBookingIndexes } from "../models/Booking.js";

test("only an admin can reschedule a confirmed booking without changing its payment", { timeout: 180000 }, async () => {
  const keys = ["JWT_SECRET", "MONGOMS_DOWNLOAD_DIR"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  process.env.JWT_SECRET = "test-admin-reschedule-secret-more-than-thirty-two";
  process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(mongo.getUri());
    await Promise.all([User.init(), Court.init(), migrateBookingIndexes()]);
    const passwordHash = await bcrypt.hash("password123", 10);
    const [customer, owner, admin] = await User.create([
      { name: "Khách thử", email: "edit-customer@example.test", role: "customer", passwordHash },
      { name: "Chủ sân thử", email: "edit-owner@example.test", role: "owner", passwordHash },
      { name: "Admin thử", email: "edit-admin@example.test", role: "admin", passwordHash },
    ]);
    const court = await Court.create({ owner: owner._id, name: "Sân thử đổi giờ", sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy", address: "1 Đường kiểm thử", pricePerHour: 80000, openMinute: 360, closeMinute: 1320, subCourts: ["Sân A", "Sân B"] });
    const date = "2035-06-11";
    const base = { user: customer._id, court: court._id, date, subCourt: "Sân A", price: 50000, paymentStatus: "paid", paidAt: new Date("2030-01-01T00:00:00Z") };
    const [booking, occupied, pending, cancelled, cancelling, raceA, raceB, historical, locked] = await Booking.create([
      { ...base, startMinute: 360, bookingCode: "MD-A10001" },
      { ...base, startMinute: 420, bookingCode: "MD-A10002" },
      { ...base, startMinute: 480, status: "pending_payment", paymentStatus: "unpaid", holdExpiresAt: new Date(Date.now() + 600000), bookingCode: "MD-A10003" },
      { ...base, startMinute: 510, status: "cancelled", bookingCode: "MD-A10004" },
      { ...base, startMinute: 540, cancellationRequestedAt: new Date(), bookingCode: "MD-A10005" },
      { ...base, startMinute: 570, bookingCode: "MD-A10006" },
      { ...base, startMinute: 600, bookingCode: "MD-A10007" },
      { ...base, date: "2020-01-01", startMinute: 360, bookingCode: "MD-A10008" },
      { ...base, startMinute: 630, source: "owner_lock", bookingCode: "MD-A10009" },
    ]);
    const app = createApp();
    app.set("trust proxy", 1);
    const agent = () => request.agent(app).set("X-Forwarded-For", "198.51.100.31");
    const [player, manager, administrator, customerAdmin] = [agent(), agent(), agent(), agent()];
    const login = (client, email, portal) => client.post("/api/auth/login").set("X-SanNha-Portal", portal).send({ email, password: "password123", portal });
    assert.equal((await login(player, customer.email, "customer")).status, 200);
    assert.equal((await login(manager, owner.email, "management")).status, 200);
    assert.equal((await login(administrator, admin.email, "management")).status, 200);
    assert.equal((await login(customerAdmin, admin.email, "customer")).status, 200);
    const destination = { date, subCourt: "Sân B", startMinute: 660 };
    const pathFor = (item) => `/api/admin/bookings/${item._id}`;

    assert.equal((await player.put(`/api/bookings/${booking._id}`).send(destination)).status, 403);
    assert.equal((await manager.put(`/api/bookings/${booking._id}`).set("X-SanNha-Portal", "management").send(destination)).status, 403);
    assert.equal((await manager.put(pathFor(booking)).set("X-SanNha-Portal", "management").send(destination)).status, 403);
    assert.equal((await player.put(pathFor(booking)).set("X-SanNha-Portal", "customer").send(destination)).status, 403);
    assert.equal((await customerAdmin.put(pathFor(booking)).set("X-SanNha-Portal", "customer").send(destination)).status, 403);
    assert.equal((await request(app).put(pathFor(booking)).send(destination)).status, 401);
    assert.equal((await Booking.findById(booking._id)).startMinute, 360);

    const changed = await administrator.put(pathFor(booking)).set("X-SanNha-Portal", "management")
      .send({ ...destination, price: 1, paymentStatus: "unpaid", user: String(admin._id) });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.booking.subCourt, "Sân B");
    assert.equal(changed.body.booking.startMinute, 660);
    assert.equal(changed.body.booking.price, 50000);
    assert.equal(changed.body.booking.paymentStatus, "paid");
    assert.equal(String(changed.body.booking.user), String(customer._id));
    assert.equal(changed.body.booking.bookingCode, booking.bookingCode);
    const nextDay = { date: "2035-06-12", subCourt: "Sân B", startMinute: 720 };
    assert.equal((await administrator.put(pathFor(booking)).set("X-SanNha-Portal", "management").send(nextDay)).status, 200);
    const customerList = await player.get("/api/bookings/mine");
    const changedForCustomer = customerList.body.bookings.find((item) => item._id === String(booking._id));
    assert.equal(changedForCustomer.date, nextDay.date);
    assert.equal(changedForCustomer.startMinute, nextDay.startMinute);
    assert.equal(changedForCustomer.price, 50000);
    for (const startMinute of [occupied.startMinute, pending.startMinute, locked.startMinute]) {
      assert.equal((await administrator.put(pathFor(booking)).set("X-SanNha-Portal", "management").send({ date, subCourt: "Sân A", startMinute })).status, 409);
    }
    assert.equal((await administrator.put(pathFor(booking)).set("X-SanNha-Portal", "management").send({ ...destination, subCourt: "Sân không tồn tại" })).status, 400);
    assert.equal((await administrator.put(pathFor(booking)).set("X-SanNha-Portal", "management").send({ ...destination, startMinute: 661 })).status, 400);
    for (const item of [pending, cancelled, cancelling])
      assert.equal((await administrator.put(pathFor(item)).set("X-SanNha-Portal", "management").send(destination)).status, 409);
    assert.equal((await administrator.put(pathFor(historical)).set("X-SanNha-Portal", "management").send(destination)).status, 400);
    assert.equal((await administrator.put(pathFor(locked)).set("X-SanNha-Portal", "management").send(destination)).status, 404);

    const simultaneous = await Promise.all([raceA, raceB].map((item) => administrator.put(pathFor(item)).set("X-SanNha-Portal", "management").send({ date, subCourt: "Sân B", startMinute: 690 })));
    assert.deepEqual(simultaneous.map((response) => response.status).sort(), [200, 409]);
    assert.equal(await Booking.countDocuments({ court: court._id, date, subCourt: "Sân B", startMinute: 690, status: "confirmed" }), 1);
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
