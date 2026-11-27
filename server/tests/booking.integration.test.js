import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import bcrypt from "bcryptjs";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../app.js";
import { Booking } from "../models/Booking.js";
import { migrateUserIndexes, User } from "../models/User.js";
import { Court } from "../models/Court.js";
import { savePublishedCourts } from "../lib/alobo-database.js";

test(
  "owner permissions, atomic booking, cancellation and statistics",
  { timeout: 180000 },
  async () => {
    process.env.JWT_SECRET =
      "test-only-secret-that-is-longer-than-32-characters";
    process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
    const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    try {
      await mongoose.connect(mongo.getUri());
      await Promise.all([User.init(), Booking.init()]);
      await User.collection.createIndex({ email: 1 }, { unique: true, name: "email_1" });
      await migrateUserIndexes();
      assert.equal((await User.collection.indexes()).some((index) => index.name === "email_1"), false);
      const sentCodes = new Map();
      let googleIdentity = { sub: "google-new", email: "new-google@gmail.com", email_verified: true, name: "Người dùng Google" };
      const googleAuthClient = {
        generateAuthUrl: ({ state }) => `https://accounts.example.test/?state=${state}`,
        getToken: async () => ({ tokens: { id_token: "test-token" } }),
        verifyIdToken: async () => ({ getPayload: () => googleIdentity }),
      };
      const app = createApp({
        sendVerificationEmail: async (email, code) => sentCodes.set(email, code),
        sendVerificationSms: async (phone) => sentCodes.set(phone, "123456"),
        checkVerificationSms: async (phone, code) => sentCodes.get(phone) === code,
        googleAuthClient,
      });
      assert.equal((await request(app).get("/api/auth/config")).body.googleEnabled, false);
      assert.equal((await request(app).get("/api/auth/google/start")).status, 503);
      const owner = request.agent(app);
      const otherOwner = request.agent(app);
      const first = request.agent(app);
      const second = request.agent(app);
      const register = async (agent, email, role) =>
        agent
          .post("/api/auth/register")
          .send({
            name: "Người kiểm thử",
            email,
            password: "password123",
            role,
          });
      assert.equal(
        (await register(owner, "owner@example.test", "owner")).status,
        201,
      );
      assert.equal(
        (await register(otherOwner, "other@example.test", "owner")).status,
        201,
      );
      assert.equal(
        (await register(first, "first@example.test", "customer")).status,
        201,
      );
      assert.equal(
        (await register(second, "second@example.test", "customer")).status,
        201,
      );

      const both = request.agent(app);
      assert.equal((await both.post("/api/auth/login").set("X-SanNha-Portal", "customer").send({ email: "first@example.test", password: "password123", portal: "customer" })).status, 200);
      assert.equal((await both.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ email: "owner@example.test", password: "password123", portal: "management" })).status, 200);
      assert.equal((await both.get("/api/auth/me").set("X-SanNha-Portal", "customer")).body.user.role, "customer");
      assert.equal((await both.get("/api/auth/me").set("X-SanNha-Portal", "management")).body.user.role, "owner");
      assert.equal((await both.post("/api/auth/logout").set("X-SanNha-Portal", "customer")).status, 204);
      assert.equal((await both.get("/api/auth/me").set("X-SanNha-Portal", "customer")).status, 401);
      assert.equal((await both.get("/api/auth/me").set("X-SanNha-Portal", "management")).status, 200);
      assert.equal((await both.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ email: "first@example.test", password: "password123", portal: "management" })).status, 403);
      assert.equal((await register(request.agent(app), "new-admin@example.test", "admin")).status, 400);
      assert.equal((await first.get("/api/admin/overview")).status, 403);
      assert.equal((await owner.get("/api/admin/overview")).status, 403);
      await User.create({ name: "Quản trị viên", email: "admin@example.test", passwordHash: await bcrypt.hash("password123", 10), role: "admin" });
      const admin = request.agent(app);
      assert.equal((await admin.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ email: "admin@example.test", password: "password123", portal: "management" })).status, 200);
      assert.equal((await admin.get("/api/admin/overview").set("X-SanNha-Portal", "management")).status, 200);

      const newOwnerData = { name: "Chủ sân mới", identity: "new-owner@example.test", password: "password123", role: "owner", emailVerified: true };
      assert.equal((await request(app).post("/api/admin/users").send(newOwnerData)).status, 401);
      assert.equal((await owner.post("/api/admin/users").send(newOwnerData)).status, 403);
      assert.equal((await first.post("/api/admin/users").send(newOwnerData)).status, 403);
      assert.equal((await admin.post("/api/admin/users").set("X-SanNha-Portal", "management").send({ ...newOwnerData, role: "admin" })).status, 400);
      assert.equal((await admin.post("/api/admin/users").set("X-SanNha-Portal", "management").send({ ...newOwnerData, password: "short" })).status, 400);
      const addedOwner = await admin.post("/api/admin/users").set("X-SanNha-Portal", "management").send(newOwnerData);
      assert.equal(addedOwner.status, 201);
      assert.equal(addedOwner.body.user.role, "owner");
      assert.equal(addedOwner.body.user.emailVerified, false);
      assert.equal("passwordHash" in addedOwner.body.user, false);
      assert.equal((await admin.post("/api/admin/users").set("X-SanNha-Portal", "management").send(newOwnerData)).status, 409);
      assert.equal((await admin.get("/api/auth/me").set("X-SanNha-Portal", "management")).body.user.role, "admin");
      const ownerByPhone = { name: "Chủ sân qua số điện thoại", identity: "0931112233", password: "password123" };
      assert.equal((await admin.post("/api/admin/users").set("X-SanNha-Portal", "management").send(ownerByPhone)).status, 201);
      assert.equal((await request.agent(app).post("/api/auth/login").set("X-SanNha-Portal", "management").send({ identifier: ownerByPhone.identity, password: ownerByPhone.password, portal: "management" })).status, 200);
      const addedOwnerSession = request.agent(app);
      assert.equal((await addedOwnerSession.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ identifier: newOwnerData.identity, password: newOwnerData.password, portal: "management" })).status, 200);
      assert.equal((await addedOwnerSession.get("/api/admin/users").set("X-SanNha-Portal", "management")).status, 403);
      assert.equal((await addedOwnerSession.patch(`/api/admin/users/${addedOwner.body.user.id}`).set("X-SanNha-Portal", "management").send({ role: "admin" })).status, 403);
      const attemptedRoleChange = await addedOwnerSession.patch("/api/auth/me").set("X-SanNha-Portal", "management").send({ name: "Chủ sân mới", phone: "", role: "admin" });
      assert.equal(attemptedRoleChange.body.user.role, "owner");

      const input = {
        name: "Sân kiểm thử",
        sport: "Cầu lông",
        city: "Hà Nội",
        district: "Cầu Giấy",
        address: "1 Đường thử",
        pricePerHour: 120000,
        openMinute: 360,
        closeMinute: 1320,
      };
      assert.equal((await first.post("/api/courts").send(input)).status, 403);
      const created = await owner.post("/api/courts").send(input);
      assert.equal(created.status, 201);
      const courtId = created.body.court._id;
      assert.equal((await addedOwnerSession.put(`/api/courts/${courtId}`).set("X-SanNha-Portal", "management").send(input)).status, 404);
      assert.equal((await addedOwnerSession.get("/api/owner/courts").set("X-SanNha-Portal", "management")).body.courts.length, 0);
      const unverified = await first.post("/api/bookings").send({ courtId, date: "2035-06-02", starts: [360] });
      assert.equal(unverified.status, 403);
      assert.equal(unverified.body.code, "VERIFICATION_REQUIRED");
      assert.equal((await first.post("/api/auth/verification/send").send({ channel: "email" })).status, 200);
      const wrongCode = sentCodes.get("first@example.test") === "000000" ? "000001" : "000000";
      assert.equal((await first.post("/api/auth/verification/check").send({ channel: "email", code: wrongCode })).status, 400);
      assert.equal((await first.post("/api/auth/verification/check").send({ channel: "email", code: sentCodes.get("first@example.test") })).status, 200);
      assert.equal((await first.post("/api/auth/verification/check").send({ channel: "email", code: sentCodes.get("first@example.test") })).status, 400);
      assert.equal((await second.post("/api/auth/verification/send").send({ channel: "email" })).status, 200);
      assert.equal((await second.post("/api/auth/verification/check").send({ channel: "email", code: sentCodes.get("second@example.test") })).status, 200);
      process.env.GOOGLE_CLIENT_ID = "test-client-id";
      process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
      process.env.GOOGLE_REDIRECT_URI = "http://127.0.0.1:5173/api/auth/google/callback";
      const google = request.agent(app);
      let start = await google.get("/api/auth/google/start").query({ portal: "customer" });
      let state = new URL(start.headers.location).searchParams.get("state");
      assert.equal((await google.get("/api/auth/google/callback").query({ state: "wrong", code: "test" })).headers.location, "/login?google_error=state");
      assert.equal(await User.countDocuments({ email: googleIdentity.email }), 0);
      start = await google.get("/api/auth/google/start").query({ portal: "customer" });
      state = new URL(start.headers.location).searchParams.get("state");
      assert.equal((await google.get("/api/auth/google/callback").query({ state, code: "test" })).headers.location, "/");
      assert.equal((await google.get("/api/auth/me").set("X-SanNha-Portal", "customer")).body.user.emailVerified, true);
      const googleManagement = request.agent(app);
      start = await googleManagement.get("/api/auth/google/start").query({ portal: "management" });
      state = new URL(start.headers.location).searchParams.get("state");
      assert.equal((await googleManagement.get("/api/auth/google/callback").query({ state, code: "test" })).headers.location, "/owner/login?google_error=management");
      await User.create({ name: "Admin Google", email: "admin-test@gmail.com", role: "admin", emailVerified: true });
      googleIdentity = { sub: "google-admin", email: "admin-test@gmail.com", email_verified: true, name: "Admin Google" };
      const adminGoogle = request.agent(app);
      start = await adminGoogle.get("/api/auth/google/start").query({ portal: "management" });
      state = new URL(start.headers.location).searchParams.get("state");
      const adminCallback = await adminGoogle.get("/api/auth/google/callback").query({ state, code: "test" });
      assert.equal(adminCallback.status, 302);
      assert.equal(adminCallback.headers.location, "/admin");
      const adminProfile = await adminGoogle.get("/api/auth/me").set("X-SanNha-Portal", "management");
      assert.equal(adminProfile.body.user.role, "admin");
      assert.equal(await User.countDocuments({ email: "admin-test@gmail.com" }), 1);

      // A verified password account and Google sign-in must share the same user and history.
      const gmailPassword = request.agent(app);
      const gmailRegistration = await register(gmailPassword, "same-account@gmail.com", "customer");
      assert.equal(gmailRegistration.status, 201);
      const gmailUserId = gmailRegistration.body.user.id;
      googleIdentity = { sub: "google-same-account", email: "same-account@gmail.com", email_verified: true, name: "Google Name" };
      const gmailGoogle = request.agent(app);
      start = await gmailGoogle.get("/api/auth/google/start").query({ portal: "customer" });
      state = new URL(start.headers.location).searchParams.get("state");
      assert.equal((await gmailGoogle.get("/api/auth/google/callback").query({ state, code: "test" })).headers.location, "/login?google_error=existing");
      assert.equal(await User.countDocuments({ email: "same-account@gmail.com" }), 1);
      assert.equal((await gmailPassword.post("/api/auth/verification/send").send({ channel: "email" })).status, 200);
      assert.equal((await gmailPassword.post("/api/auth/verification/check").send({ channel: "email", code: sentCodes.get("same-account@gmail.com") })).status, 200);
      const previousBooking = await Booking.create({ user: gmailUserId, court: courtId, date: "2035-06-03", startMinute: 600, price: 60000, status: "cancelled" });
      start = await gmailGoogle.get("/api/auth/google/start").query({ portal: "customer" });
      state = new URL(start.headers.location).searchParams.get("state");
      assert.equal((await gmailGoogle.get("/api/auth/google/callback").query({ state, code: "test" })).headers.location, "/");
      const googleProfile = (await gmailGoogle.get("/api/auth/me").set("X-SanNha-Portal", "customer")).body.user;
      assert.equal(googleProfile.id, gmailUserId);
      assert.equal(googleProfile.name, gmailRegistration.body.user.name);
      assert.equal(googleProfile.role, "customer");
      const googleHistory = await gmailGoogle.get("/api/bookings/mine").set("X-SanNha-Portal", "customer");
      assert.ok(googleHistory.body.bookings.some((booking) => booking._id === previousBooking.id));
      const passwordAgain = await request.agent(app).post("/api/auth/login").send({ identifier: "same-account@gmail.com", password: "password123", portal: "customer" });
      assert.equal(passwordAgain.status, 200);
      assert.equal(passwordAgain.body.user.id, gmailUserId);
      start = await gmailGoogle.get("/api/auth/google/start").query({ portal: "customer" });
      state = new URL(start.headers.location).searchParams.get("state");
      assert.equal((await gmailGoogle.get("/api/auth/google/callback").query({ state, code: "test" })).headers.location, "/");
      assert.equal((await gmailGoogle.get("/api/auth/me").set("X-SanNha-Portal", "customer")).body.user.id, gmailUserId);
      assert.equal(await User.countDocuments({ email: "same-account@gmail.com" }), 1);

      googleIdentity = { sub: "google-existing", email: "first@example.test", email_verified: true, name: "Google User" };
      const thirdParty = request.agent(app);
      start = await thirdParty.get("/api/auth/google/start");
      state = new URL(start.headers.location).searchParams.get("state");
      assert.equal((await thirdParty.get("/api/auth/google/callback").query({ state, code: "test" })).headers.location, "/login?google_error=existing");
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
      delete process.env.GOOGLE_REDIRECT_URI;
      const phoneAccount = request.agent(app);
      assert.equal((await phoneAccount.post("/api/auth/register").send({ name: "Người dùng số điện thoại", identity: "0912345678", password: "password123", role: "customer" })).status, 201);
      assert.equal((await request.agent(app).post("/api/auth/register").send({ name: "Người dùng khác", identity: "+84912345678", password: "password123", role: "customer" })).status, 409);
      assert.equal((await request.agent(app).post("/api/auth/login").send({ identifier: "0912345678", password: "password123", portal: "customer" })).status, 200);
      assert.equal((await request.agent(app).post("/api/auth/register").send({ name: "Người dùng khác", identity: "0987654321", password: "password123", role: "customer" })).status, 201);
      const adminUsers = await admin.get("/api/admin/users").set("X-SanNha-Portal", "management");
      assert.equal(adminUsers.status, 200);
      assert.equal(adminUsers.body.users.some((user) => "passwordHash" in user), false);
      assert.equal((await admin.get("/api/admin/courts").set("X-SanNha-Portal", "management")).body.courts.some((court) => court._id === courtId), true);
      assert.equal((await owner.patch(`/api/admin/courts/${courtId}/status`).send({ active: false })).status, 403);
      assert.equal((await admin.patch(`/api/admin/courts/${courtId}/status`).set("X-SanNha-Portal", "management").send({ active: "false" })).status, 400);
      assert.equal((await admin.patch(`/api/admin/courts/${courtId}/status`).set("X-SanNha-Portal", "management").send({ active: false })).status, 200);
      assert.equal((await request(app).get(`/api/courts/${courtId}`)).status, 404);
      assert.equal((await admin.patch(`/api/admin/courts/${courtId}/status`).set("X-SanNha-Portal", "management").send({ active: true })).status, 200);
      process.env.MONGODB_URI = mongo.getUri();
      const { default: serverless } = await import("../../api/index.js");
      const routed = await request(serverless)
        .get("/api/index")
        .query({ route: "courts", q: "kiểm thử" });
      assert.equal(routed.status, 200);
      assert.equal(routed.body.total, 1);
      assert.equal(
        (await otherOwner.put(`/api/courts/${courtId}`).send(input)).status,
        404,
      );

      const externalCourt = await Court.create({
        name: "Sân công khai từ nguồn ngoài",
        sport: "Cầu lông",
        city: "Hà Nội",
        address: "Địa chỉ được công bố",
        imageUrl: "https://www.alobo.vn/test.png",
        source: {
          provider: "alobo",
          referenceUrl: "https://www.alobo.vn/",
          bookingUrl: "https://datlich.alobo.vn/",
          key: "test-external",
        },
      });
      const detail = await request(app).get(`/api/courts/${externalCourt._id}`);
      assert.equal(detail.status, 200);
      assert.equal(detail.body.court.bookingEnabled, false);
      assert.equal(detail.body.court.source, undefined);
      assert.equal(detail.body.court.imageUrl, "");
      assert.equal(JSON.stringify(detail.body).toLowerCase().includes("alobo"), false);
      const externalList = await request(app).get("/api/courts").query({ q: "Sân công khai từ nguồn ngoài" });
      assert.equal(externalList.body.courts[0].source, undefined);
      assert.equal(JSON.stringify(externalList.body).toLowerCase().includes("alobo"), false);
      assert.equal(detail.body.court.pricePerHour, null);
      assert.equal(
        (await request(app).get(`/api/courts/${externalCourt._id}/availability`).query({ date: "2035-06-02" })).status,
        409,
      );
      assert.equal(
        (await first.post("/api/bookings").send({ courtId: externalCourt._id, date: "2035-06-02", starts: [360] })).status,
        409,
      );
      assert.equal(await Booking.countDocuments({ court: externalCourt._id }), 0);
      const imported = [{
        name: "Sân nhập để kiểm tra",
        sport: "Cầu lông",
        city: "Hà Nội",
        address: "Địa chỉ đã công bố",
        source: { provider: "alobo", key: "idempotency-test", referenceUrl: "https://www.alobo.vn/", bookingUrl: "https://datlich.alobo.vn/" },
      }];
      assert.deepEqual(await savePublishedCourts(imported), { added: 1, updated: 0 });
      assert.deepEqual(await savePublishedCourts(imported), { added: 0, updated: 1 });
      assert.equal(await Court.countDocuments({ "source.key": "idempotency-test" }), 1);
      assert.equal(await Court.countDocuments({ _id: courtId, owner: created.body.court.owner }), 1);
      assert.equal(
        (
          await owner
            .put(`/api/courts/${courtId}`)
            .send({ ...input, imageUrl: "/images/court-badminton.png" })
        ).status,
        200,
      );

      const date = "2035-06-02";
      assert.equal(
        (
          await second
            .post("/api/bookings")
            .send({ courtId, date, starts: [390] })
        ).status,
        201,
      );
      assert.equal(
        (
          await first
            .post("/api/bookings")
            .send({ courtId, date, starts: [360, 390] })
        ).status,
        409,
      );
      const availability = await request(app)
        .get(`/api/courts/${courtId}/availability`)
        .query({ date });
      assert.equal(
        availability.body.slots.find((slot) => slot.startMinute === 360)
          .available,
        true,
      );
      assert.equal(
        availability.body.slots.find((slot) => slot.startMinute === 390)
          .available,
        false,
      );

      const concurrent = await Promise.all([
        first.post("/api/bookings").send({ courtId, date, starts: [420] }),
        second.post("/api/bookings").send({ courtId, date, starts: [420] }),
      ]);
      assert.deepEqual(
        concurrent.map((response) => response.status).sort(),
        [201, 409],
      );
      const winner = concurrent[0].status === 201 ? first : second;
      const loser = concurrent[0].status === 201 ? second : first;
      const winnerId = concurrent.find((response) => response.status === 201)
        .body.bookings[0]._id;
      assert.equal(
        (await loser.patch(`/api/bookings/${winnerId}/cancel`)).status,
        404,
      );
      assert.equal(
        (await winner.patch(`/api/bookings/${winnerId}/cancel`)).status,
        200,
      );
      assert.equal(
        (
          await loser
            .post("/api/bookings")
            .send({ courtId, date, starts: [420] })
        ).status,
        201,
      );

      const stats = await owner.get("/api/owner/stats");
      assert.equal(stats.body.totalBookings, 2);
      assert.equal(stats.body.estimatedRevenue, 120000);
      const otherStats = await otherOwner.get("/api/owner/stats");
      assert.equal(otherStats.body.totalBookings, 0);
      assert.equal((await first.get("/api/owner/stats")).status, 403);
      assert.equal((await phoneAccount.post("/api/bookings").send({ courtId, date, starts: [480] })).status, 403);
      assert.equal((await phoneAccount.post("/api/auth/verification/send").send({ channel: "sms" })).status, 200);
      assert.equal((await phoneAccount.post("/api/auth/verification/check").send({ channel: "sms", code: "000000" })).status, 400);
      assert.equal((await phoneAccount.post("/api/auth/verification/check").send({ channel: "sms", code: "123456" })).status, 200);
      assert.equal((await phoneAccount.post("/api/bookings").send({ courtId, date, starts: [480] })).status, 201);
    } finally {
      await mongoose.disconnect();
      await mongo.stop();
    }
  },
);
