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

test("cart drafts and pending checkout stay bound to the authenticated account", { timeout: 180000 }, async () => {
  const keys = ["JWT_SECRET", "MONGOMS_DOWNLOAD_DIR", "PAYMENT_BANK_CODE", "PAYMENT_ACCOUNT_NO", "PAYMENT_ACCOUNT_NAME"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, {
    JWT_SECRET: "test-cart-isolation-secret-longer-than-thirty-two",
    MONGOMS_DOWNLOAD_DIR: path.resolve(".qa/mongodb-binaries"),
    PAYMENT_BANK_CODE: "MB",
    PAYMENT_ACCOUNT_NO: "123456789",
    PAYMENT_ACCOUNT_NAME: "TAI KHOAN THU",
  });
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(mongo.getUri());
    await Promise.all([User.init(), Court.init(), migrateBookingIndexes()]);
    const passwordHash = await bcrypt.hash("password123", 10);
    const [first, second, owner, legacy] = await User.create([
      { name: "Khách A", email: "cart-a@example.test", role: "customer", passwordHash, emailVerified: true },
      { name: "Khách B", email: "cart-b@example.test", role: "customer", passwordHash, emailVerified: true },
      { name: "Chủ sân", email: "cart-owner@example.test", role: "owner", passwordHash },
      { name: "Khách cũ", email: "cart-legacy@example.test", role: "customer", passwordHash, emailVerified: true },
    ]);
    const court = await Court.create({ owner: owner._id, name: "Sân giỏ hàng", sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy", address: "Đường kiểm thử", pricePerHour: 120000, openMinute: 360, closeMinute: 1320, subCourts: ["Sân 1"] });
    const app = createApp();
    app.set("trust proxy", 1);
    const agent = () => request.agent(app).set("X-Forwarded-For", "198.51.100.30");
    const a = agent();
    const b = agent();
    const login = (agent, email) => agent.post("/api/auth/login").send({ email, password: "password123", portal: "customer" });
    assert.equal((await login(a, first.email)).status, 200);
    assert.equal((await login(b, second.email)).status, 200);
    const header = (user) => ({ "X-SanNha-Portal": "customer", "X-Cart-User": String(user._id) });
    const draft = { courtId: String(court._id), date: "2035-06-10", items: [{ subCourt: "Sân 1", startMinute: 600, price: 1 }] };

    assert.equal((await request(app).get("/api/cart")).status, 401);
    assert.equal((await a.put("/api/cart").set(header(first)).send(draft)).status, 200);
    const mine = await a.get("/api/cart").set(header(first));
    assert.equal(mine.status, 200);
    assert.match(mine.headers["cache-control"], /no-store/);
    assert.equal(mine.body.cart.court._id, String(court._id));
    assert.equal(mine.body.cart.items[0].price, 60000);
    assert.equal((await b.get("/api/cart").set(header(second))).body.cart, null);
    assert.equal((await b.get("/api/cart").set(header(first))).status, 409);
    assert.equal((await b.put("/api/cart").set(header(first)).send(draft)).status, 409);
    assert.equal((await b.delete("/api/cart").set(header(first))).status, 409);
    assert.equal((await b.put("/api/cart").set(header(second)).send({ ...draft, items: [{ subCourt: "Không tồn tại", startMinute: 600 }] })).status, 400);

    const booking = await a.post("/api/bookings").send({ courtId: draft.courtId, date: draft.date, items: draft.items });
    assert.equal(booking.status, 201);
    assert.equal(booking.body.requiresPayment, true);
    assert.equal((await a.put("/api/cart").set(header(first)).send(draft)).status, 200);
    const pending = await a.get("/api/cart").set(header(first));
    assert.equal(pending.body.checkout.bookingCode, booking.body.bookingCode);
    assert.equal((await b.get("/api/cart").set(header(second))).body.checkout, null);
    assert.equal((await b.get(`/api/bookings/group/${booking.body.bookingCode}/payment`)).status, 404);
    assert.equal((await b.post("/api/bookings").set(header(first)).send({ courtId: draft.courtId, date: draft.date, items: draft.items })).status, 409);
    assert.equal((await b.post("/api/auth/logout").set("X-Auth-User", String(first._id))).status, 409);
    assert.equal((await b.get("/api/auth/me")).status, 200);
    await Booking.updateMany({ user: first._id, bookingCode: booking.body.bookingCode }, { $set: { status: "confirmed", paymentStatus: "paid", paidAt: new Date() } });
    assert.equal((await a.get("/api/cart").set(header(first))).body.cart, null);
    assert.equal((await a.get("/api/bookings/mine")).body.bookings.some((item) => item.bookingCode === booking.body.bookingCode), true);

    // A hold created before account-scoped carts remains recoverable from MongoDB.
    const oldHold = await Booking.create({ user: legacy._id, court: court._id, date: draft.date, subCourt: "Sân 1", startMinute: 630,
      price: 60000, status: "pending_payment", holdExpiresAt: new Date(Date.now() + 600000), bookingCode: "MD-AABBCC" });
    const oldClient = agent();
    assert.equal((await login(oldClient, legacy.email)).status, 200);
    const restored = await oldClient.get("/api/cart").set(header(legacy));
    assert.equal(restored.body.checkout.bookingCode, oldHold.bookingCode);
    assert.equal(restored.body.cart.items[0].startMinute, 630);
    await Booking.updateOne({ _id: oldHold._id }, { $set: { status: "confirmed", paymentStatus: "paid" } });
    assert.equal((await oldClient.get("/api/cart").set(header(legacy))).body.cart, null);
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
