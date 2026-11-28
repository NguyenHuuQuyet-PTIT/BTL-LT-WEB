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
import { Review } from "../models/Review.js";
import { BookingNotification } from "../models/BookingNotification.js";

test("admin deletes only owners and transfers their courts without losing history", { timeout: 180000 }, async () => {
  const previousSecret = process.env.JWT_SECRET;
  const previousMongoDir = process.env.MONGOMS_DOWNLOAD_DIR;
  const googleKeys = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"];
  const previousGoogle = Object.fromEntries(googleKeys.map((key) => [key, process.env[key]]));
  process.env.JWT_SECRET = "test-owner-deletion-secret-longer-than-32-characters";
  process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
  process.env.GOOGLE_CLIENT_ID = "test-client";
  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
  process.env.GOOGLE_REDIRECT_URI = "http://127.0.0.1:5173/api/auth/google/callback";
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(mongo.getUri());
    await Promise.all([User.init(), Court.init(), migrateBookingIndexes(), Review.init(), BookingNotification.init()]);
    const hash = await bcrypt.hash("password123", 10);
    const [adminUser, ownerUser, successorUser, customerUser] = await User.create([
      { name: "Admin thử", email: "delete-admin@example.test", role: "admin", passwordHash: hash },
      { name: "Chủ sân cũ", email: "delete-owner@example.test", phone: "0912345678", phoneLogin: "+84912345678", googleId: "old-google-id", role: "owner", passwordHash: hash },
      { name: "Chủ sân tiếp nhận", email: "successor@example.test", role: "owner", passwordHash: hash },
      { name: "Khách thử", email: "delete-customer@example.test", role: "customer", passwordHash: hash },
    ]);
    const app = createApp({ googleAuthClient: {
      generateAuthUrl: ({ state }) => `https://accounts.example.test/?state=${state}`,
      getToken: async () => ({ tokens: { id_token: "test-token" } }),
      verifyIdToken: async () => ({ getPayload: () => ({ sub: "old-google-id", email: "delete-owner@example.test", email_verified: true, name: "Chủ sân cũ" }) }),
    } });
    app.set("trust proxy", 1);
    const agent = () => request.agent(app).set("X-Forwarded-For", "198.51.100.28");
    const admin = agent();
    const owner = agent();
    const successor = agent();
    const customer = agent();
    const login = (agent, email, portal) => agent.post("/api/auth/login").set("X-SanNha-Portal", portal).send({ email, password: "password123", portal });
    assert.equal((await login(admin, adminUser.email, "management")).status, 200);
    assert.equal((await login(owner, ownerUser.email, "management")).status, 200);
    assert.equal((await login(owner, ownerUser.email, "customer")).status, 200);
    assert.equal((await login(successor, successorUser.email, "management")).status, 200);
    assert.equal((await login(customer, customerUser.email, "customer")).status, 200);
    const input = { name: "Sân cần chuyển", sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy", address: "Đường kiểm thử", pricePerHour: 120000, openMinute: 360, closeMinute: 1320 };
    const [activeCourt, archivedCourt] = await Court.create([
      { ...input, owner: ownerUser._id },
      { ...input, name: "Sân đã ẩn", owner: ownerUser._id, active: false },
    ]);
    await User.updateOne({ _id: ownerUser._id }, { $set: { cartDraft: {
      court: activeCourt._id, date: "2035-07-20", items: [{ subCourt: "Sân 1", startMinute: 360 }], fingerprint: "test-draft",
    } } });
    const [customerBooking, ownerBooking] = await Booking.create([
      { user: customerUser._id, court: activeCourt._id, date: "2035-07-20", startMinute: 360, price: 60000, bookingCode: "MD-B00001" },
      { user: ownerUser._id, court: activeCourt._id, date: "2035-07-20", startMinute: 390, price: 60000, bookingCode: "MD-B00002" },
    ]);
    await Review.create({ user: ownerUser._id, court: activeCourt._id, rating: 5, comment: "Lịch sử đánh giá" });
    await BookingNotification.create({ type: "booking_created", court: activeCourt._id, customer: customerUser._id, booking: customerBooking._id, bookingCode: customerBooking.bookingCode });
    const staleUser = await User.findById(ownerUser._id);
    const staleCourt = await Court.findById(activeCourt._id);
    const adminHeader = { "X-SanNha-Portal": "management" };
    const beforeCount = (await admin.get("/api/admin/overview").set(adminHeader)).body.users;

    assert.equal((await request(app).delete(`/api/admin/users/${ownerUser._id}`)).status, 401);
    assert.equal((await owner.delete(`/api/admin/users/${ownerUser._id}`)).status, 403);
    assert.equal((await customer.delete(`/api/admin/users/${ownerUser._id}`)).status, 403);
    assert.ok((await admin.delete(`/api/admin/users/${adminUser._id}`).set(adminHeader)).status >= 400);
    assert.equal((await admin.delete(`/api/admin/users/${customerUser._id}`).set(adminHeader)).status, 404);
    assert.equal((await admin.delete(`/api/admin/users/${ownerUser._id}`).set(adminHeader).send({ transferTo: String(customerUser._id) })).status, 400);
    assert.equal((await Court.countDocuments({ owner: ownerUser._id })), 2);

    const removed = await admin.delete(`/api/admin/users/${ownerUser._id}`).set(adminHeader).send({ transferTo: String(successorUser._id) });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.transferredCourts, 2);
    assert.equal((await admin.delete(`/api/admin/users/${ownerUser._id}`).set(adminHeader)).status, 404);
    const anonymized = await User.findById(ownerUser._id).select("+passwordHash +verification +passwordReset +cartDraft").lean();
    assert.equal(anonymized.name, "Tài khoản đã xóa");
    assert.ok(anonymized.deletedAt);
    assert.equal(String(anonymized.deletedBy), String(adminUser._id));
    for (const key of ["email", "phoneLogin", "googleId", "passwordHash", "verification", "passwordReset", "cartDraft"]) assert.equal(anonymized[key], undefined);
    assert.equal(anonymized.phone, "");
    assert.equal((await admin.get("/api/admin/users").set(adminHeader)).body.users.some((item) => item._id === String(ownerUser._id)), false);
    assert.equal((await admin.get("/api/admin/overview").set(adminHeader)).body.users, beforeCount - 1);
    assert.equal((await owner.get("/api/owner/courts").set("X-SanNha-Portal", "management")).status, 401);
    assert.equal((await owner.get("/api/auth/me").set("X-SanNha-Portal", "customer")).status, 401);
    assert.equal((await login(agent(), "delete-owner@example.test", "management")).status, 401);
    assert.equal((await login(agent(), "0912345678", "management")).status, 401);
    const google = agent();
    const googleStart = await google.get("/api/auth/google/start").query({ portal: "management" });
    assert.equal(googleStart.status, 403);
    const newAccount = agent();
    assert.equal((await newAccount.post("/api/auth/register").send({ name: "Chủ sân mới", email: "delete-owner@example.test", password: "password123", role: "owner" })).status, 403);
    const reRegistered = await newAccount.post("/api/auth/register").send({ name: "Khách mới", email: "delete-owner@example.test", password: "password123", role: "customer" });
    assert.equal(reRegistered.status, 201);
    assert.notEqual(reRegistered.body.user.id, String(ownerUser._id));
    assert.equal((await newAccount.get("/api/owner/courts").set("X-SanNha-Portal", "customer")).status, 403);
    assert.equal((await owner.get("/api/owner/courts").set("X-SanNha-Portal", "management")).status, 401);
    staleUser.email = "resurrect@example.test";
    await assert.rejects(staleUser.save(), { name: "DocumentNotFoundError" });
    staleCourt.name = "Sửa sau khi bị xóa";
    staleCourt.$where = { owner: ownerUser._id, active: true };
    await assert.rejects(staleCourt.save(), { name: "DocumentNotFoundError" });

    const transferred = await successor.get("/api/owner/courts").set("X-SanNha-Portal", "management");
    assert.equal(transferred.body.courts.some((court) => court._id === String(activeCourt._id)), true);
    assert.equal(transferred.body.archivedCourts.some((court) => court._id === String(archivedCourt._id)), true);
    assert.equal((await Booking.findById(customerBooking._id).lean()).status, "confirmed");
    const retainedBooking = await Booking.findById(ownerBooking._id).populate("user", "name").lean();
    assert.equal(retainedBooking.user.name, "Tài khoản đã xóa");
    assert.equal(await Review.countDocuments({ user: ownerUser._id, court: activeCourt._id }), 1);
    assert.equal((await successor.get("/api/management/notifications")).body.notifications.some((notice) => notice.bookingCode === customerBooking.bookingCode), true);

    // A court creation racing account deletion must never leave a court owned by the deleted account.
    const raceUser = await User.create({ name: "Chủ sân đồng thời", email: "race-owner@example.test", role: "owner", passwordHash: hash });
    const race = agent();
    assert.equal((await login(race, raceUser.email, "management")).status, 200);
    const [creation, deletion] = await Promise.all([
      race.post("/api/courts").set(adminHeader).send({ ...input, name: "Sân đồng thời" }),
      admin.delete(`/api/admin/users/${raceUser._id}`).set(adminHeader),
    ]);
    assert.equal(deletion.status, 200);
    assert.ok([201, 401].includes(creation.status), `Không mong đợi mã ${creation.status} khi tạo sân đồng thời`);
    assert.equal(await Court.countDocuments({ owner: raceUser._id }), 0);
    if (creation.status === 201) assert.equal(String((await Court.findById(creation.body.court._id).lean()).owner), String(adminUser._id));
    assert.equal((await race.get("/api/owner/courts").set(adminHeader)).status, 401);
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
    if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret;
    if (previousMongoDir === undefined) delete process.env.MONGOMS_DOWNLOAD_DIR; else process.env.MONGOMS_DOWNLOAD_DIR = previousMongoDir;
    for (const key of googleKeys) {
      if (previousGoogle[key] === undefined) delete process.env[key]; else process.env[key] = previousGoogle[key];
    }
  }
});
