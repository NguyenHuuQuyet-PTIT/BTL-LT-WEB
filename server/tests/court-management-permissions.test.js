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
import { BookingNotification } from "../models/BookingNotification.js";

test("only admin can assign a court and management data follows its assigned owner", { timeout: 180000 }, async () => {
  const previousSecret = process.env.JWT_SECRET;
  const previousMongoDir = process.env.MONGOMS_DOWNLOAD_DIR;
  process.env.JWT_SECRET = "test-court-management-secret-longer-than-thirty-two";
  process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(mongo.getUri());
    await Promise.all([User.init(), Court.init(), migrateBookingIndexes(), BookingNotification.init()]);
    const passwordHash = await bcrypt.hash("password123", 10);
    const [adminUser, ownerA, ownerB, customer, deletedOwner] = await User.create([
      { name: "Quản trị", email: "assignment-admin@example.test", role: "admin", passwordHash },
      { name: "Quản lý A", email: "assignment-a@example.test", role: "owner", passwordHash },
      { name: "Quản lý B", email: "assignment-b@example.test", role: "owner", passwordHash },
      { name: "Khách", email: "assignment-customer@example.test", role: "customer", passwordHash },
      { name: "Quản lý đã xóa", email: "assignment-deleted@example.test", role: "owner", passwordHash, deletedAt: new Date() },
    ]);
    const input = { sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy", address: "Đường kiểm thử", pricePerHour: 120000, openMinute: 360, closeMinute: 1320 };
    const [courtA, courtB, adminCourt, archivedCourt] = await Court.create([
      { ...input, name: "Sân A", owner: ownerA._id },
      { ...input, name: "Sân B", owner: ownerB._id },
      { ...input, name: "Sân admin", owner: adminUser._id },
      { ...input, name: "Sân đã ẩn", owner: ownerB._id, active: false },
    ]);
    const [bookingA] = await Booking.create([
      { user: customer._id, court: courtA._id, date: "2035-01-01", startMinute: 360, price: 80000, paymentStatus: "paid", bookingCode: "MD-A00001" },
      { user: customer._id, court: courtB._id, date: "2035-01-01", startMinute: 360, price: 60000, paymentStatus: "paid", bookingCode: "MD-B00001" },
      { user: customer._id, court: adminCourt._id, date: "2035-01-01", startMinute: 360, price: 30000, paymentStatus: "paid", bookingCode: "MD-C00001" },
    ]);
    await BookingNotification.create({ type: "booking_created", court: courtA._id, customer: customer._id, booking: bookingA._id, bookingCode: bookingA.bookingCode });
    const app = createApp();
    const agent = () => request.agent(app);
    const [admin, managerA, managerB, guest] = [agent(), agent(), agent(), agent()];
    const header = { "X-SanNha-Portal": "management" };
    const login = (client, user, portal = "management") => client.post("/api/auth/login")
      .set("X-SanNha-Portal", portal).send({ email: user.email, password: "password123", portal });
    for (const [client, user, portal] of [[admin, adminUser, "management"], [managerA, ownerA, "management"], [managerB, ownerB, "management"], [guest, customer, "customer"]]) {
      assert.equal((await login(client, user, portal)).status, 200);
    }

    const target = `/api/admin/courts/${courtA._id}/manager`;
    const assign = (client, managerId) => client.patch(target).set(header).send({ managerId: String(managerId) });
    assert.equal((await request(app).patch(target).send({ managerId: String(ownerB._id) })).status, 401);
    assert.equal((await assign(managerA, ownerB._id)).status, 403);
    assert.equal((await guest.patch(target).set("X-SanNha-Portal", "customer").send({ managerId: String(ownerB._id) })).status, 403);
    assert.equal((await assign(admin, customer._id)).status, 400);
    assert.equal((await assign(admin, deletedOwner._id)).status, 400);
    assert.equal((await admin.patch(target).set(header).send({ managerId: "invalid" })).status, 400);
    assert.equal((await admin.patch(`/api/admin/courts/${new mongoose.Types.ObjectId()}/manager`).set(header).send({ managerId: String(ownerB._id) })).status, 404);
    assert.equal(String((await Court.findById(courtA._id)).owner), String(ownerA._id));

    assert.equal((await managerA.get("/api/owner/stats").set(header)).body.paidRevenue, 80000);
    assert.equal((await managerB.get("/api/owner/stats").set(header)).body.paidRevenue, 60000);
    assert.equal((await admin.get("/api/admin/overview").set(header)).body.paidRevenue, 170000);
    assert.equal((await managerB.get(`/api/owner/stats?courtId=${courtA._id}`).set(header)).status, 404);
    assert.equal((await managerB.get(`/api/owner/schedule?courtId=${courtA._id}&date=2035-01-01`).set(header)).status, 404);
    assert.equal((await managerB.patch(`/api/owner/bookings/${bookingA._id}/approve`).set(header)).status, 404);
    assert.equal((await admin.get("/api/admin/courts?all=1").set(header)).body.courts.some((c) => c._id === String(archivedCourt._id)), false);
    assert.equal((await admin.get("/api/admin/courts?all=1&includeArchived=1").set(header)).body.courts.some((c) => c._id === String(archivedCourt._id) && !c.active), true);

    assert.equal((await assign(admin, ownerB._id)).status, 200);
    assert.equal(String((await Court.findById(courtA._id)).owner), String(ownerB._id));
    assert.equal((await managerA.get(`/api/owner/stats?courtId=${courtA._id}`).set(header)).status, 404);
    assert.equal((await managerA.get("/api/owner/stats").set(header)).body.paidRevenue, 0);
    assert.equal((await managerB.get("/api/owner/stats").set(header)).body.paidRevenue, 140000);
    assert.equal((await admin.get("/api/admin/overview").set(header)).body.paidRevenue, 170000);
    assert.equal((await managerA.get("/api/owner/bookings").set(header)).body.bookings.some((b) => b._id === String(bookingA._id)), false);
    assert.equal((await managerB.get("/api/owner/bookings").set(header)).body.bookings.some((b) => b._id === String(bookingA._id)), true);
    assert.equal((await managerA.get("/api/management/notifications")).body.notifications.some((n) => n.bookingCode === bookingA.bookingCode), false);
    assert.equal((await managerB.get("/api/management/notifications")).body.notifications.some((n) => n.bookingCode === bookingA.bookingCode), true);
    assert.equal((await managerA.put(`/api/courts/${courtA._id}`).set(header).send(input)).status, 404);

    assert.equal((await assign(admin, adminUser._id)).status, 200);
    assert.equal((await managerB.get(`/api/owner/stats?courtId=${courtA._id}`).set(header)).status, 404);
    assert.equal((await admin.get(`/api/admin/overview?courtId=${courtA._id}`).set(header)).body.paidRevenue, 80000);

    const raceOwner = await User.create({ name: "Quản lý đồng thời", email: "assignment-race@example.test", role: "owner", passwordHash });
    const [assignment, deletion] = await Promise.all([
      assign(admin, raceOwner._id),
      admin.delete(`/api/admin/users/${raceOwner._id}`).set(header),
    ]);
    assert.equal(deletion.status, 200);
    assert.ok([200, 400].includes(assignment.status), `Mã giao sân không mong đợi: ${assignment.status}`);
    assert.notEqual(String((await Court.findById(courtA._id)).owner), String(raceOwner._id));
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
    if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret;
    if (previousMongoDir === undefined) delete process.env.MONGOMS_DOWNLOAD_DIR; else process.env.MONGOMS_DOWNLOAD_DIR = previousMongoDir;
  }
});
