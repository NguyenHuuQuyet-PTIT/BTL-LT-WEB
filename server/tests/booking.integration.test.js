import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import path from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import bcrypt from "bcryptjs";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../app.js";
import { Booking, migrateBookingIndexes } from "../models/Booking.js";
import { migrateUserIndexes, User } from "../models/User.js";
import { Court } from "../models/Court.js";
import { Review } from "../models/Review.js";
import { seedCourts } from "../lib/seed-data.js";
import { listBookingGroups } from "../lib/booking-groups.js";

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
      await Promise.all([User.init(), migrateBookingIndexes(), Review.init()]);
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
      const resetTasks = [];
      app.locals.schedulePasswordReset = (task) => resetTasks.push(task);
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
      const ownerHash = await bcrypt.hash("password123", 10);
      await User.create([
        { name: "Chủ sân thử", email: "owner@example.test", role: "owner", passwordHash: ownerHash },
        { name: "Chủ sân khác", email: "other@example.test", role: "owner", passwordHash: ownerHash },
      ]);
      assert.equal((await owner.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ email: "owner@example.test", password: "password123", portal: "management" })).status, 200);
      assert.equal((await otherOwner.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ email: "other@example.test", password: "password123", portal: "management" })).status, 200);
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
      const guestSession = await both.get("/api/auth/session").set("X-SanNha-Portal", "customer");
      assert.equal(guestSession.status, 200);
      assert.equal(guestSession.body.user, null);
      const mgmtSession = await both.get("/api/auth/session").set("X-SanNha-Portal", "management");
      assert.equal(mgmtSession.status, 200);
      assert.equal(mgmtSession.body.user.role, "owner");
      assert.equal((await both.get("/api/auth/me").set("X-SanNha-Portal", "management")).status, 200);
      assert.equal((await both.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ email: "first@example.test", password: "password123", portal: "management" })).status, 403);
      assert.equal((await register(request.agent(app), "new-admin@example.test", "admin")).status, 403);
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
      const cityOptions = await request(app).get("/api/courts/cities");
      assert.equal(cityOptions.status, 200);
      assert.ok(cityOptions.body.cities.includes(input.city));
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
      assert.equal(start.status, 403);
      await User.create({ name: "Admin Google", email: "admin-test@gmail.com", role: "admin", emailVerified: true });
      googleIdentity = { sub: "google-admin", email: "admin-test@gmail.com", email_verified: true, name: "Admin Google" };
      const adminGoogle = request.agent(app);
      start = await adminGoogle.get("/api/auth/google/start").query({ portal: "management" });
      assert.equal(start.status, 403);
      assert.equal((await adminGoogle.get("/api/auth/me").set("X-SanNha-Portal", "management")).status, 401);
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

      // Upload image validation, verification gate, orphan cleanup, and admin edit
      const validPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
      assert.equal((await first.post("/api/courts/upload").send({ dataUrl: validPng })).status, 403);
      const unverifiedUpload = await owner.post("/api/courts/upload").send({ dataUrl: validPng });
      assert.equal(unverifiedUpload.status, 403);
      assert.equal(unverifiedUpload.body.code, "VERIFICATION_REQUIRED");
      assert.equal((await owner.post("/api/auth/verification/send").send({ channel: "email" })).status, 200);
      assert.equal((await owner.post("/api/auth/verification/check").send({ channel: "email", code: sentCodes.get("owner@example.test") })).status, 200);
      assert.equal((await owner.post("/api/courts/upload").send({ dataUrl: "data:image/png;base64,ZmFrZWRhdGE=" })).status, 400);
      const uploadRes = await owner.post("/api/courts/upload").send({ dataUrl: validPng });
      assert.equal(uploadRes.status, 201);
      assert.match(uploadRes.body.imageUrl, /^\/api\/courts\/uploads\/[a-f0-9]{24}$/);
      const uploadedImage = await request(app).get(uploadRes.body.imageUrl);
      assert.equal(uploadedImage.status, 200);
      assert.equal(uploadedImage.headers["content-type"], "image/png");
      assert.equal(
        (
          await owner
            .put(`/api/courts/${courtId}`)
            .send({ ...input, imageUrl: uploadRes.body.imageUrl })
        ).status,
        200,
      );
      assert.equal(
        (
          await admin
            .put(`/api/courts/${courtId}`)
            .set("X-SanNha-Portal", "management")
            .send({ ...input, imageUrl: "/images/courts/badminton-1.jpg" })
        ).status,
        200,
      );
      assert.equal((await request(app).get(uploadRes.body.imageUrl)).status, 404);

      // Court search filtering by price range, sort and availableOnly
      const expensiveCourt = (await owner.post("/api/courts").send({
        ...input,
        name: "Sân cao cấp chỉ 1 khung",
        pricePerHour: 300000,
        openMinute: 360,
        closeMinute: 390,
      })).body.court;
      const cheapList = await request(app).get("/api/courts").query({ minPrice: 100000, maxPrice: 150000, sort: "price_asc" });
      assert.equal(cheapList.status, 200);
      assert.equal(cheapList.body.courts.some((c) => c._id === courtId), true);
      assert.equal(cheapList.body.courts.some((c) => c._id === expensiveCourt._id), false);
      const sortedDesc = await request(app).get("/api/courts").query({ sort: "price_desc" });
      assert.equal(sortedDesc.body.courts[0]._id, expensiveCourt._id);
      const availBefore = await request(app).get("/api/courts").query({ availableOnly: "1", date: "2035-06-05" });
      assert.equal(availBefore.body.courts.some((c) => c._id === expensiveCourt._id), true);
      const availBooked = await first.post("/api/bookings").send({ courtId: expensiveCourt._id, date: "2035-06-05", starts: [360] });
      assert.equal(availBooked.status, 201);
      const availAfter = await request(app).get("/api/courts").query({ availableOnly: "1", date: "2035-06-05" });
      assert.equal(availAfter.body.courts.some((c) => c._id === expensiveCourt._id), false);
      assert.equal((await first.patch(`/api/bookings/${availBooked.body.bookings[0]._id}/cancel`)).status, 200);
      assert.equal((await owner.patch(`/api/owner/bookings/${availBooked.body.bookings[0]._id}/cancel`)).status, 200);
      await owner.delete(`/api/courts/${expensiveCourt._id}`);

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
      assert.equal((await loser.post("/api/bookings").send({ courtId, date, starts: [420] })).status, 409);
      assert.equal((await owner.patch(`/api/owner/bookings/${winnerId}/cancel`)).status, 200);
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

      // Adding phone/email in account settings enables logging in with either credential
      assert.equal((await first.patch("/api/auth/me").send({ name: "Khách thêm SĐT", phone: "0911223344" })).status, 200);
      assert.equal((await second.patch("/api/auth/me").send({ name: "Trùng SĐT", phone: "0911223344" })).status, 409);
      const loginByAddedPhone = await request(app).post("/api/auth/login").send({ identifier: "0911223344", password: "password123", portal: "customer" });
      assert.equal(loginByAddedPhone.status, 200);
      assert.equal(loginByAddedPhone.body.user.email, "first@example.test");
      assert.equal((await phoneAccount.patch("/api/auth/me").send({ name: "SĐT thêm email", phone: "0912345678", email: "phone-user@example.test" })).status, 200);
      const loginByAddedEmail = await request(app).post("/api/auth/login").send({ identifier: "phone-user@example.test", password: "password123", portal: "customer" });
      assert.equal(loginByAddedEmail.status, 200);
      assert.equal(loginByAddedEmail.body.user.phoneLogin, "+84912345678");

      // Multi-subcourt matrix booking, price rules, and admin-only rescheduling
      const multiCourtRes = await otherOwner.post("/api/courts").send({
        ...input,
        name: "Tổ hợp nhiều sân & bảng giá",
        pricePerHour: 100000,
        openMinute: 360,
        closeMinute: 1320,
        subCourts: ["Sân A", "Sân B"],
        amenities: ["Bãi đỗ xe", "Đèn LED"],
        priceRules: [
          { label: "Giờ vàng", dayType: "all", startMinute: 1020, endMinute: 1320, pricePerHour: 180000 },
        ],
      });
      assert.equal(multiCourtRes.status, 201);
      const multiCourtId = multiCourtRes.body.court._id;
      assert.deepEqual(multiCourtRes.body.court.subCourts, ["Sân A", "Sân B"]);
      assert.equal(multiCourtRes.body.court.minPricePerHour, 100000);
      assert.equal(multiCourtRes.body.court.maxPricePerHour, 180000);

      const multiDate = "2035-06-06";
      const multiAvail = await request(app).get(`/api/courts/${multiCourtId}/availability`).query({ date: multiDate });
      assert.equal(multiAvail.status, 200);
      assert.equal(multiAvail.body.matrix.length, 2);
      assert.equal(multiAvail.body.matrix[0].slots.find((s) => s.startMinute === 1020).price, 90000);
      assert.equal(multiAvail.body.matrix[0].slots.find((s) => s.startMinute === 360).price, 50000);

      const sameTimeTwoSub = await first.post("/api/bookings").send({
        courtId: multiCourtId,
        date: multiDate,
        items: [
          { subCourt: "Sân A", startMinute: 1020 },
          { subCourt: "Sân B", startMinute: 1020 },
        ],
      });
      assert.equal(sameTimeTwoSub.status, 201);
      assert.equal(sameTimeTwoSub.body.bookings.length, 2);
      assert.equal(sameTimeTwoSub.body.bookings[0].price, 90000);
      const ownerNotifications = await otherOwner.get("/api/management/notifications");
      assert.equal(ownerNotifications.status, 200);
      const createdNotice = ownerNotifications.body.notifications.find((item) =>
        item.bookingCode === sameTimeTwoSub.body.bookingCode && item.type === "booking_created");
      assert.ok(createdNotice);
      assert.equal(createdNotice.slotCount, 2);
      assert.equal(createdNotice.court._id, multiCourtId);
      assert.equal(createdNotice.isRead, false);
      assert.equal((await owner.get("/api/management/notifications")).body.notifications.some((item) => item._id === createdNotice._id), false);
      assert.equal((await owner.patch(`/api/management/notifications/${createdNotice._id}/read`)).status, 404);
      assert.equal((await first.get("/api/management/notifications")).status, 401);
      assert.equal((await first.patch(`/api/management/notifications/${createdNotice._id}/read`)).status, 401);
      const adminNotifications = await admin.get("/api/management/notifications");
      assert.ok(adminNotifications.body.notifications.some((item) => item._id === createdNotice._id && !item.isRead));
      assert.equal((await otherOwner.patch(`/api/management/notifications/${createdNotice._id}/read`)).status, 200);
      assert.equal((await otherOwner.get("/api/management/notifications")).body.notifications.find((item) => item._id === createdNotice._id).isRead, true);
      assert.equal((await admin.get("/api/management/notifications")).body.notifications.find((item) => item._id === createdNotice._id).isRead, false);
      assert.equal((await otherOwner.patch("/api/management/notifications/read-all")).status, 200);
      assert.equal((await otherOwner.get("/api/management/notifications")).body.unreadCount, 0);
      assert.ok((await admin.get("/api/management/notifications")).body.unreadCount > 0);
      const targetGroup = await otherOwner.get(`/api/owner/bookings?booking=${createdNotice.booking}`);
      assert.equal(targetGroup.body.bookings.length, 2);
      assert.equal((await owner.get(`/api/owner/bookings?booking=${createdNotice.booking}`)).body.bookings.length, 0);
      assert.equal(
        (await second.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân A", startMinute: 1020 }] })).status,
        409,
      );
      const bookedA = sameTimeTwoSub.body.bookings.find((b) => b.subCourt === "Sân A");
      assert.equal((await first.patch(`/api/bookings/${sameTimeTwoSub.body.bookings[1]._id}/cancel`)).status, 200);
      assert.ok((await otherOwner.get("/api/management/notifications")).body.notifications.some((item) =>
        item.type === "cancellation_requested" && item.booking === sameTimeTwoSub.body.bookings[1]._id));
      assert.equal((await otherOwner.patch(`/api/owner/bookings/${sameTimeTwoSub.body.bookings[1]._id}/cancel`).send({ applyToGroup: true })).status, 200);
      assert.equal((await first.put(`/api/bookings/${bookedA._id}`).send({ date: multiDate, startMinute: 360, subCourt: "Sân B" })).status, 403);
      const moved = await admin.put(`/api/admin/bookings/${bookedA._id}`).set("X-SanNha-Portal", "management").send({ date: multiDate, startMinute: 360, subCourt: "Sân B" });
      assert.equal(moved.status, 200);
      assert.equal(moved.body.booking.subCourt, "Sân B");
      assert.equal(moved.body.booking.price, 90000);

      // Grouped bookingCode + deposit-claim + owner approve/cancel + lock/unlock + restore + stats charts
      assert.match(sameTimeTwoSub.body.bookingCode, /^MD-[A-F0-9]{6}$/);
      assert.equal((await first.patch(`/api/bookings/group/${sameTimeTwoSub.body.bookingCode}/deposit-claim`)).status, 200);
      assert.equal((await first.patch(`/api/bookings/group/${sameTimeTwoSub.body.bookingCode}/deposit-claim`)).status, 200);
      assert.equal((await otherOwner.get("/api/management/notifications")).body.notifications.filter((item) =>
        item.type === "payment_claimed" && item.bookingCode === sameTimeTwoSub.body.bookingCode).length, 1);
      const afterClaim = await Booking.findById(bookedA._id).lean();
      assert.equal(afterClaim.paymentStatus, "pending_review");
      assert.equal((await otherOwner.patch(`/api/owner/bookings/${bookedA._id}/approve`).send({ applyToGroup: true })).status, 200);
      assert.equal((await Booking.findById(bookedA._id).lean()).paymentStatus, "paid");

      const lockRes = await otherOwner.post("/api/owner/locks").send({
        courtId: multiCourtId,
        date: multiDate,
        items: [{ subCourt: "Sân A", startMinute: 480 }],
        note: "Bảo trì",
      });
      assert.equal(lockRes.status, 201);
      const lockId = lockRes.body.locks[0]._id;
      const availWithLock = await request(app).get(`/api/courts/${multiCourtId}/availability`).query({ date: multiDate });
      const lockedCell = availWithLock.body.matrix[0].slots.find((s) => s.startMinute === 480);
      assert.equal(lockedCell.locked, true);
      assert.equal(lockedCell.available, false);
      assert.equal((await first.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân A", startMinute: 480 }] })).status, 409);
      assert.equal((await otherOwner.delete(`/api/owner/locks/${lockId}`)).status, 200);
      assert.equal((await otherOwner.get(`/api/owner/schedule?courtId=${multiCourtId}&date=${multiDate}`)).status, 200);

      const multiStats = await otherOwner.get(`/api/owner/stats?courtId=${multiCourtId}&range=all`);
      assert.equal(multiStats.status, 200);
      assert.ok(multiStats.body.dailySeries.length >= 1);
      assert.equal(multiStats.body.courtBreakdown[0].revenue, 90000);

      // Reviews (403 if never booked, 201 if booked, updates Court rating, DELETE /mine resets)
      assert.equal((await second.post(`/api/courts/${multiCourtId}/reviews`).send({ rating: 5, comment: "Chưa đặt" })).status, 403);
      const reviewRes = await first.post(`/api/courts/${multiCourtId}/reviews`).send({ rating: 5, comment: "Sân đẹp, đèn sáng" });
      assert.equal(reviewRes.status, 201);
      assert.equal(reviewRes.body.ratingAverage, 5);
      assert.equal(reviewRes.body.ratingCount, 1);
      assert.equal((await request(app).get(`/api/courts/${multiCourtId}`)).body.court.ratingAverage, 5);
      const delReview = await first.delete(`/api/courts/${multiCourtId}/reviews/mine`);
      assert.equal(delReview.status, 200);
      assert.equal(delReview.body.ratingCount, 0);

      // Owner archive & restore + cancel booking
      assert.equal((await otherOwner.patch(`/api/owner/bookings/${bookedA._id}/cancel`)).status, 409);
      assert.equal((await first.patch(`/api/bookings/${bookedA._id}/cancel`)).status, 200);
      assert.equal((await otherOwner.patch(`/api/owner/bookings/${bookedA._id}/cancel`).send({ applyToGroup: true })).status, 200);

      // Revenue must follow cancellations by customers and administrators, including grouped orders.
      const revenueCustomer = await User.findOne({ email: "first@example.test" }).lean();
      const revenueDate = "2035-07-06";
      const revenueFixtures = await Booking.create([
        { user: revenueCustomer._id, court: multiCourtId, date: revenueDate, startMinute: 360, price: 70000, paymentStatus: "paid", bookingCode: "MD-A00001" },
        { user: revenueCustomer._id, court: multiCourtId, date: revenueDate, startMinute: 390, price: 40000, paymentStatus: "unpaid", bookingCode: "MD-A00002" },
        { user: revenueCustomer._id, court: multiCourtId, date: revenueDate, startMinute: 420, price: 30000, paymentStatus: "paid", bookingCode: "MD-A00003" },
        { user: revenueCustomer._id, court: multiCourtId, date: revenueDate, startMinute: 450, price: 50000, paymentStatus: "paid", bookingCode: "MD-A00003" },
        { user: revenueCustomer._id, court: multiCourtId, date: revenueDate, startMinute: 480, price: 20000, paymentStatus: "unpaid", bookingCode: "MD-A00004" },
        { user: revenueCustomer._id, court: multiCourtId, date: revenueDate, startMinute: 510, price: 90000, status: "pending_payment", holdExpiresAt: new Date(Date.now() + 600000), bookingCode: "MD-A00005" },
      ].map((item) => ({ subCourt: "Sân A", ...item })));
      const checkRevenue = async (estimated, paid, count) => {
        const [ownerReport, adminReport] = await Promise.all([
          otherOwner.get(`/api/owner/stats?courtId=${multiCourtId}&range=all`),
          admin.get(`/api/admin/overview?courtId=${multiCourtId}&range=all`).set("X-SanNha-Portal", "management"),
        ]);
        for (const report of [ownerReport, adminReport]) {
          assert.equal(report.status, 200);
          assert.equal(report.body.estimatedRevenue, estimated);
          assert.equal(report.body.paidRevenue, paid);
          assert.equal(report.body.totalBookings, count);
          assert.equal(report.body.dailySeries.reduce((sum, item) => sum + item.revenue, 0), estimated);
          assert.equal(report.body.courtBreakdown.reduce((sum, item) => sum + item.revenue, 0), estimated);
          assert.equal(report.body.sportBreakdown.reduce((sum, item) => sum + item.revenue, 0), estimated);
          assert.equal(report.body.shiftBreakdown.reduce((sum, item) => sum + item.revenue, 0), estimated);
          assert.equal(report.body.recent.length, count);
        }
      };
      await checkRevenue(210000, 150000, 5);
      assert.equal((await admin.patch(`/api/admin/bookings/${revenueFixtures[0]._id}/cancel`).set("X-SanNha-Portal", "management")).status, 409);
      assert.equal((await first.patch(`/api/bookings/${revenueFixtures[0]._id}/cancel`)).status, 200);
      const awaitingCancellation = await Booking.findById(revenueFixtures[0]._id).lean();
      assert.equal(awaitingCancellation.status, "confirmed");
      assert.ok(awaitingCancellation.createdAt && awaitingCancellation.cancellationRequestedAt);
      assert.equal(awaitingCancellation.cancelledAt, null);
      const prioritizedRequests = await otherOwner.get("/api/owner/bookings?page=1");
      assert.equal(prioritizedRequests.body.bookings[0]._id, String(revenueFixtures[0]._id));
      const requestedSchedule = await otherOwner.get(`/api/owner/schedule?courtId=${multiCourtId}&date=${revenueDate}`);
      const requestedCell = requestedSchedule.body.matrix.flatMap((row) => row.slots).find((slot) => String(slot.bookingId) === String(revenueFixtures[0]._id));
      assert.ok(requestedCell.cancellationRequestedAt && requestedCell.createdAt);
      assert.equal((await first.patch(`/api/bookings/${revenueFixtures[0]._id}/cancel`)).status, 409);
      assert.equal((await first.put(`/api/bookings/${revenueFixtures[0]._id}`).send({ date: revenueDate, startMinute: 540, subCourt: "Sân A" })).status, 403);
      assert.equal((await admin.put(`/api/admin/bookings/${revenueFixtures[0]._id}`).set("X-SanNha-Portal", "management").send({ date: revenueDate, startMinute: 540, subCourt: "Sân A" })).status, 409);
      assert.equal((await owner.patch(`/api/owner/bookings/${revenueFixtures[0]._id}/cancel`)).status, 404);
      await checkRevenue(210000, 150000, 5);
      assert.equal((await otherOwner.patch(`/api/owner/bookings/${revenueFixtures[0]._id}/cancel`)).status, 200);
      const cancelledPaid = await Booking.findById(revenueFixtures[0]._id).lean();
      assert.equal(cancelledPaid.paymentStatus, "paid");
      assert.ok(cancelledPaid.cancelledAt && cancelledPaid.cancellationApprovedBy);
      await checkRevenue(140000, 80000, 4);
      assert.equal((await first.patch(`/api/bookings/${revenueFixtures[1]._id}/cancel`)).status, 200);
      await checkRevenue(140000, 80000, 4);
      assert.equal((await admin.patch(`/api/admin/bookings/${revenueFixtures[1]._id}/cancel`).set("X-SanNha-Portal", "management")).status, 200);
      await checkRevenue(100000, 80000, 3);
      assert.equal((await first.patch(`/api/bookings/${revenueFixtures[2]._id}/cancel`)).status, 200);
      assert.equal((await admin.patch(`/api/admin/bookings/${revenueFixtures[2]._id}/cancel`).set("X-SanNha-Portal", "management").send({ applyToGroup: true })).status, 200);
      await checkRevenue(70000, 50000, 2);
      assert.equal((await Booking.findById(revenueFixtures[3]._id).lean()).status, "confirmed");
      assert.equal((await first.patch(`/api/bookings/${revenueFixtures[3]._id}/cancel`)).status, 200);
      assert.equal((await admin.patch(`/api/admin/bookings/${revenueFixtures[3]._id}/cancel`).set("X-SanNha-Portal", "management").send({ applyToGroup: true })).status, 200);
      await checkRevenue(20000, 0, 1);
      assert.equal((await first.patch(`/api/bookings/${revenueFixtures[4]._id}/cancel`)).status, 200);
      assert.equal((await admin.patch(`/api/admin/bookings/${revenueFixtures[4]._id}/cancel`).set("X-SanNha-Portal", "management")).status, 200);
      await checkRevenue(0, 0, 0);
      assert.equal((await first.patch("/api/bookings/group/MD-A00005/cancel")).status, 200);
      const requestedHold = await Booking.findById(revenueFixtures[5]._id).lean();
      assert.equal(requestedHold.status, "pending_payment");
      assert.equal(requestedHold.holdExpiresAt, null);
      assert.ok((await first.get("/api/bookings/mine")).body.bookings.some((item) => item._id === String(requestedHold._id)));
      assert.equal((await first.get("/api/bookings/group/MD-A00005/payment")).status, 409);
      assert.equal((await otherOwner.patch(`/api/owner/bookings/${revenueFixtures[5]._id}/cancel`)).status, 200);
      assert.ok((await Booking.findById(revenueFixtures[5]._id).lean()).cancelledAt);
      await checkRevenue(0, 0, 0);

      assert.equal((await otherOwner.delete(`/api/courts/${multiCourtId}`)).status, 204);
      const ownerListArchived = await otherOwner.get("/api/owner/courts");
      assert.equal(ownerListArchived.body.archivedCourts.some((c) => c._id === multiCourtId), true);
      assert.equal((await otherOwner.patch(`/api/owner/courts/${multiCourtId}/restore`)).status, 200);

      // Change password & 3-step Forgot/Verify/Reset password OTP flow
      assert.equal((await first.post("/api/auth/change-password").send({ currentPassword: "wrongpass", newPassword: "newpassword123" })).status, 400);
      assert.equal((await first.post("/api/auth/change-password").send({ currentPassword: "password123", newPassword: "newpassword123" })).status, 200);
      assert.equal((await request(app).post("/api/auth/login").send({ identifier: "first@example.test", password: "newpassword123", portal: "customer" })).status, 200);
      assert.equal((await request(app).post("/api/auth/forgot-password").send({ email: "sai-dinh-dang" })).status, 400);
      assert.equal((await request(app).post("/api/auth/forgot-password").send({ email: "notfound@example.test" })).status, 200);
      assert.equal((await request(app).post("/api/auth/forgot-password").send({ email: "first@example.test" })).status, 200);
      await Promise.all(resetTasks.splice(0));
      const resetOtp = sentCodes.get("first@example.test");
      assert.match(resetOtp, /^\d{6}$/);
      // Cannot reset password before verifying OTP
      assert.equal((await request(app).post("/api/auth/reset-password").send({ email: "first@example.test", code: resetOtp, newPassword: "resetpassword123" })).status, 400);
      // Wrong OTP fails verify step
      const wrongOtp = resetOtp === "000000" ? "111111" : "000000";
      assert.equal((await request(app).post("/api/auth/forgot-password/verify").send({ email: "first@example.test", code: wrongOtp })).status, 400);
      // Correct OTP passes verify step, then reset succeeds and cannot be replayed
      assert.equal((await request(app).post("/api/auth/forgot-password/verify").send({ email: "first@example.test", code: resetOtp })).status, 200);
      assert.equal((await request(app).post("/api/auth/reset-password").send({ email: "first@example.test", code: resetOtp, newPassword: "resetpassword123" })).status, 200);
      assert.equal((await request(app).post("/api/auth/reset-password").send({ email: "first@example.test", code: resetOtp, newPassword: "anotherpassword123" })).status, 400);
      assert.equal((await first.post("/api/auth/login").send({ identifier: "first@example.test", password: "resetpassword123", portal: "customer" })).status, 200);

      // Dynamic VietQR (100% full payment in cart hold), Casso V2/V1 & SePay webhooks, sportBreakdown & Burp security checks
      const prevBank = process.env.PAYMENT_BANK_CODE;
      const prevAcc = process.env.PAYMENT_ACCOUNT_NO;
      const prevAccName = process.env.PAYMENT_ACCOUNT_NAME;
      const prevWebhook = process.env.PAYMENT_WEBHOOK_SECRET;
      const sortKeys = (v) =>
        v === null || typeof v !== "object"
          ? v
          : Array.isArray(v)
            ? v.map(sortKeys)
            : Object.keys(v)
                .sort()
                .reduce((acc, k) => {
                  acc[k] = sortKeys(v[k]);
                  return acc;
                }, {});
      const signCassoV2 = (data, secret, ts = Date.now()) => {
        const sig = crypto
          .createHmac("sha512", secret)
          .update(`${ts}.${JSON.stringify(sortKeys(data))}`)
          .digest("hex");
        return `t=${ts},v1=${sig}`;
      };
      try {
        process.env.PAYMENT_BANK_CODE = "MB";
        process.env.PAYMENT_ACCOUNT_NO = "112233445566";
        process.env.PAYMENT_ACCOUNT_NAME = "TEST SAN THE THAO";
        process.env.PAYMENT_WEBHOOK_SECRET = "test-webhook-secret-key";

        const statusRes = await request(app).get("/api/payments/status");
        assert.equal(statusRes.status, 200);
        assert.deepEqual(statusRes.body, { configured: true, webhookEnabled: true });

        const payBookingRes = await first.post("/api/bookings").send({
          courtId: multiCourtId,
          date: multiDate,
          items: [{ subCourt: "Sân A", startMinute: 480 }],
          price: 1,
          paymentStatus: "paid",
        });
        assert.equal(payBookingRes.status, 201);
        assert.equal(payBookingRes.body.requiresPayment, true);
        const payBooking = payBookingRes.body.bookings[0];
        // Burp price/paymentStatus tamper attempt ignored server-side; booking starts as pending_payment hold:
        assert.equal(payBooking.price, 50000);
        assert.equal(payBooking.status, "pending_payment");
        assert.equal(payBooking.paymentStatus, "unpaid");
        const payCode = payBookingRes.body.bookingCode;
        assert.match(payBookingRes.body.payment.qrDataUrl, /^data:image\/png;base64,/);

        // Idempotent reuse of pending hold when same cart items submitted again:
        const reuseRes = await first.post("/api/bookings").send({
          courtId: multiCourtId,
          date: multiDate,
          items: [{ subCourt: "Sân A", startMinute: 480 }],
        });
        assert.equal(reuseRes.status, 200);
        assert.equal(reuseRes.body.bookingCode, payCode);

        // Pending unpaid order must NOT appear in /api/bookings/mine yet, while slot is temporarily held:
        const mineBeforePay = await first.get("/api/bookings/mine");
        assert.equal(mineBeforePay.body.bookings.some((b) => b.bookingCode === payCode), false);
        const heldAvail = await request(app).get(`/api/courts/${multiCourtId}/availability`).query({ date: multiDate });
        const heldSlot = heldAvail.body.matrix[0].slots.find((s) => s.startMinute === 480);
        assert.equal(heldSlot.available, false);
        assert.equal(heldSlot.booked, true);
        assert.equal(
          (await second.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân A", startMinute: 480 }] })).status,
          409,
        );

        // Verify ~30-minute hold window and both confirmation paths:
        const holdMs = new Date(payBookingRes.body.holdExpiresAt).getTime() - Date.now();
        assert.ok(holdMs > 28 * 60 * 1000 && holdMs <= 31 * 60 * 1000);

        // Direction 2: Customer can click "Tôi đã chuyển khoản đủ" even when webhook is enabled -> pending_review
        const claimHoldRes = await first.patch(`/api/bookings/group/${payCode}/deposit-claim`);
        assert.equal(claimHoldRes.status, 200);
        assert.equal(claimHoldRes.body.bookings[0].paymentStatus, "pending_review");
        assert.equal(claimHoldRes.body.bookings[0].status, "pending_payment");

        // Owner & Admin both see the 30m hold order in their bookings list, while customer's /mine stays hidden until paid:
        const ownerPendingList = await otherOwner.get("/api/owner/bookings");
        assert.equal(ownerPendingList.body.bookings.some((b) => b.bookingCode === payCode && b.status === "pending_payment"), true);
        const adminPendingList = await admin.get("/api/admin/bookings").set("X-SanNha-Portal", "management");
        assert.equal(adminPendingList.body.bookings.some((b) => b.bookingCode === payCode && b.status === "pending_payment"), true);
        // Customer cannot self-approve via owner/admin endpoints:
        assert.equal((await first.patch(`/api/owner/bookings/${payBooking._id}/approve`).send({ applyToGroup: true })).status, 403);
        assert.equal((await first.patch(`/api/admin/bookings/${payBooking._id}/approve`).send({ applyToGroup: true })).status, 403);

        // IDOR check: another user cannot fetch QR/payment of first user's booking
        assert.equal((await second.get(`/api/bookings/group/${payCode}/payment`)).status, 404);
        const qrInfo = await first.get(`/api/bookings/group/${payCode}/payment`);
        assert.equal(qrInfo.status, 200);
        assert.equal(qrInfo.body.configured, true);
        assert.equal(qrInfo.body.amount, 50000);
        assert.equal(qrInfo.body.status, "pending_payment");
        assert.match(qrInfo.body.qrDataUrl, /^data:image\/png;base64,/);

        // Webhook security: reject invalid secret (401), invalid Casso V2 signature (401), and underpayment
        assert.equal(
          (await request(app).post("/api/payments/webhook").set("Authorization", "Apikey wrong").send({ transferType: "in", transferAmount: 50000, content: payCode })).status,
          401,
        );
        const underpaidData = { id: 901, reference: "REF01", description: `CK ${payCode}`, amount: 15000 };
        assert.equal(
          (await request(app).post("/api/payments/webhook").set("X-Casso-Signature", signCassoV2(underpaidData, "wrong-secret")).send({ error: 0, data: underpaidData })).status,
          401,
        );
        const underpaidRes = await request(app)
          .post("/api/payments/webhook")
          .set("X-Casso-Signature", signCassoV2(underpaidData, "test-webhook-secret-key"))
          .send({ error: 0, data: underpaidData });
        assert.equal(underpaidRes.status, 200);
        assert.equal(underpaidRes.body.error, 0);
        assert.equal(underpaidRes.body.processed[0].reason, "underpaid");
        assert.equal((await Booking.findById(payBooking._id).lean()).status, "pending_payment");

        // Full transfer via Casso V2 confirms hold -> confirmed + paid and reveals in /bookings/mine
        const paidData = { id: 902, reference: "CAS12345", description: `Thanh toan ${payCode}`, amount: 50000 };
        const paidRes = await request(app)
          .post("/api/payments/webhook")
          .set("X-Casso-Signature", signCassoV2(paidData, "test-webhook-secret-key"))
          .send({ error: 0, data: paidData });
        assert.equal(paidRes.status, 200);
        assert.equal(paidRes.body.error, 0);
        assert.equal(paidRes.body.processed[0].matched, true);
        const paidDoc = await Booking.findById(payBooking._id).lean();
        assert.equal(paidDoc.status, "confirmed");
        assert.equal(paidDoc.paymentStatus, "paid");
        assert.equal(paidDoc.paymentRef, "CAS12345");
        const mineAfterPay = await first.get("/api/bookings/mine");
        assert.equal(mineAfterPay.body.bookings.some((b) => b.bookingCode === payCode), true);

        // Also test Casso V1 array format + Pay2S + Android Notification Forwarder + releasing cancelled/expired pending hold
        const holdV1Res = await second.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân B", startMinute: 480 }] });
        assert.equal(holdV1Res.status, 201);
        const holdV1Code = holdV1Res.body.bookingCode;
        const cassoV1Paid = await request(app)
          .post("/api/payments/webhook")
          .set("secure-token", "test-webhook-secret-key")
          .send({ error: 0, data: [{ id: 903, tid: "V1-903", description: holdV1Code, amount: 50000 }] });
        assert.equal(cassoV1Paid.status, 200);
        assert.equal(cassoV1Paid.body.processed[0].matched, true);
        assert.equal((await Booking.findById(holdV1Res.body.bookings[0]._id).lean()).status, "confirmed");

        const holdPay2sRes = await second.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân B", startMinute: 510 }] });
        assert.equal(holdPay2sRes.status, 201);
        const pay2sPaid = await request(app)
          .post("/api/payments/webhook")
          .set("Authorization", "Bearer test-webhook-secret-key")
          .send({ id: 904, type: "IN", amount: 50000, description: `CK ${holdPay2sRes.body.bookingCode}`, referenceNumber: "P2S-904" });
        assert.equal(pay2sPaid.status, 200);
        assert.equal(pay2sPaid.body.processed[0].matched, true);
        assert.equal((await Booking.findById(holdPay2sRes.body.bookings[0]._id).lean()).paymentRef, "P2S-904");

        const holdAndroidRes = await second.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân B", startMinute: 540 }] });
        assert.equal(holdAndroidRes.status, 201);
        const androidPaid = await request(app)
          .post("/api/payments/webhook")
          .set("X-Webhook-Secret", "test-webhook-secret-key")
          .send({ text: `MBBank: TK 0123xxx +50,000 VND luc 12:55 ND: Thanh toan ${holdAndroidRes.body.bookingCode}` });
        assert.equal(androidPaid.status, 200);
        assert.equal(androidPaid.body.processed[0].matched, true);
        assert.equal((await Booking.findById(holdAndroidRes.body.bookings[0]._id).lean()).status, "confirmed");

        // Direction 2 completion: Owner or Admin manually approves a pending_payment 30m hold -> confirmed + paid
        const manualHoldRes = await first.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân B", startMinute: 600 }] });
        assert.equal(manualHoldRes.status, 201);
        const manualHoldId = manualHoldRes.body.bookings[0]._id;
        assert.equal((await first.patch(`/api/bookings/group/${manualHoldRes.body.bookingCode}/deposit-claim`)).status, 200);
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${manualHoldId}/approve`).send({ applyToGroup: true })).status, 200);
        const approvedHold = await Booking.findById(manualHoldId).lean();
        assert.equal(approvedHold.status, "confirmed");
        assert.equal(approvedHold.paymentStatus, "paid");
        assert.ok(approvedHold.paidAt);
        await Booking.updateOne({ _id: manualHoldId }, { $unset: { paidAt: 1 } });
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${manualHoldId}/approve`).send({ applyToGroup: false })).status, 200);
        assert.equal((await Booking.findById(manualHoldId).lean()).paidAt, undefined);

        // Admin can confirm payment for a pending hold.
        const adminHoldRes = await first.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân B", startMinute: 630 }] });
        assert.equal(adminHoldRes.status, 201);
        const adminHoldId = adminHoldRes.body.bookings[0]._id;
        assert.equal((await admin.patch(`/api/admin/bookings/${adminHoldId}/approve`).set("X-SanNha-Portal", "management").send({ applyToGroup: true })).status, 200);
        assert.equal((await Booking.findById(adminHoldId).lean()).status, "confirmed");

        const partialHold = await first.post("/api/bookings").send({
          courtId: multiCourtId, date: multiDate,
          items: [{ subCourt: "Sân B", startMinute: 720 }, { subCourt: "Sân B", startMinute: 750 }],
        });
        assert.equal(partialHold.status, 201);
        const secondCustomer = await User.findOne({ email: "second@example.test" });
        const collision = await Booking.create({
          user: secondCustomer._id, court: multiCourtId, date: multiDate, subCourt: "Sân B",
          startMinute: 780, price: 50000, bookingCode: partialHold.body.bookingCode,
          status: "confirmed", paymentStatus: "unpaid",
        });
        const ambiguousPayment = await request(app).post("/api/payments/webhook")
          .set("X-Webhook-Secret", "test-webhook-secret-key")
          .send({ transferType: "in", transferAmount: 150000, content: partialHold.body.bookingCode });
        assert.equal(ambiguousPayment.body.processed[0].matched, false);
        assert.equal(ambiguousPayment.body.processed[0].reason, "ambiguous_code");
        assert.equal((await Booking.findById(collision._id).lean()).paymentStatus, "unpaid");
        assert.equal((await Booking.findById(partialHold.body.bookings[0]._id).lean()).paymentStatus, "unpaid");
        const groupFilter = { _id: { $in: [
          ...partialHold.body.bookings.map((item) => new mongoose.Types.ObjectId(item._id)),
          collision._id,
        ] } };
        const groupPage1 = await listBookingGroups(groupFilter, 1, 1);
        const groupPage2 = await listBookingGroups(groupFilter, 2, 1);
        assert.equal(groupPage1.total, 2);
        assert.equal(groupPage2.total, 2);
        const lengths = [groupPage1.bookings.length, groupPage2.bookings.length].sort();
        assert.deepEqual(lengths, [1, 2]);
        const twoSlotOrder = [groupPage1, groupPage2].find((result) => result.bookings.length === 2);
        assert.equal(twoSlotOrder.bookings[0].orderGroupId, twoSlotOrder.bookings[1].orderGroupId);
        const ownerOrders = await otherOwner.get("/api/owner/bookings?page=1");
        const sameCode = ownerOrders.body.bookings.filter((item) => item.bookingCode === partialHold.body.bookingCode);
        assert.equal(sameCode.length, 3);
        assert.equal(new Set(sameCode.map((item) => item.orderGroupId)).size, 2);
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${partialHold.body.bookings[0]._id}/approve`)
          .send({ applyToGroup: false })).status, 200);
        const partialPayment = await first.get(`/api/bookings/group/${partialHold.body.bookingCode}/payment`);
        assert.equal(partialPayment.status, 200);
        assert.notEqual(partialPayment.body.paymentStatus, "paid");
        const originalPaidAt = new Date("2025-01-01T00:00:00.000Z");
        await Booking.updateOne({ _id: partialHold.body.bookings[0]._id }, { $set: { paidAt: originalPaidAt } });
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${partialHold.body.bookings[0]._id}/approve`)
          .send({ applyToGroup: true })).status, 200);
        assert.equal((await first.get(`/api/bookings/group/${partialHold.body.bookingCode}/payment`)).body.paymentStatus, "paid");
        assert.equal((await Booking.findById(partialHold.body.bookings[0]._id).lean()).paidAt.toISOString(), originalPaidAt.toISOString());
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${partialHold.body.bookings[0]._id}/approve`).send({ applyToGroup: false })).status, 200);
        assert.equal((await Booking.findById(partialHold.body.bookings[0]._id).lean()).paidAt.toISOString(), originalPaidAt.toISOString());
        assert.equal((await Booking.findById(collision._id).lean()).paymentStatus, "unpaid");
        assert.equal((await first.patch(`/api/bookings/group/${partialHold.body.bookingCode}/cancel`)).status, 200);
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${partialHold.body.bookings[0]._id}/cancel`)
          .send({ applyToGroup: true })).status, 200);
        assert.equal((await Booking.findById(collision._id).lean()).status, "confirmed");
        await Booking.deleteOne({ _id: collision._id });

        const adminCancelHoldRes = await first.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân B", startMinute: 660 }] });
        assert.equal(adminCancelHoldRes.status, 201);
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${adminCancelHoldRes.body.bookings[0]._id}/cancel`).send({ applyToGroup: true })).status, 409);
        assert.equal((await first.patch(`/api/bookings/group/${adminCancelHoldRes.body.bookingCode}/cancel`)).status, 200);
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${adminCancelHoldRes.body.bookings[0]._id}/cancel`).send({ applyToGroup: true })).status, 200);
        assert.equal((await Booking.findById(adminCancelHoldRes.body.bookings[0]._id).lean()).status, "cancelled");

        const holdCancelRes = await first.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân A", startMinute: 540 }] });
        assert.equal(holdCancelRes.status, 201);
        assert.equal((await first.patch(`/api/bookings/group/${holdCancelRes.body.bookingCode}/cancel`)).status, 200);
        assert.equal((await Booking.findById(holdCancelRes.body.bookings[0]._id).lean()).status, "pending_payment");
        const replacementHold = await first.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân A", startMinute: 570 }] });
        assert.equal(replacementHold.status, 201);
        assert.equal((await Booking.findById(holdCancelRes.body.bookings[0]._id).lean()).status, "pending_payment");
        assert.equal((await first.patch(`/api/bookings/group/${replacementHold.body.bookingCode}/cancel`)).status, 200);
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${replacementHold.body.bookings[0]._id}/cancel`)).status, 200);
        assert.equal((await otherOwner.patch(`/api/owner/bookings/${holdCancelRes.body.bookings[0]._id}/cancel`)).status, 200);
        assert.equal((await Booking.findById(holdCancelRes.body.bookings[0]._id).lean()).status, "cancelled");

        const expiredHoldRes = await first.post("/api/bookings").send({ courtId: multiCourtId, date: multiDate, items: [{ subCourt: "Sân A", startMinute: 540 }] });
        assert.equal(expiredHoldRes.status, 201);
        await Booking.updateOne({ _id: expiredHoldRes.body.bookings[0]._id }, { $set: { holdExpiresAt: new Date(Date.now() - 1000) } });
        const availAfterExpiry = await request(app).get(`/api/courts/${multiCourtId}/availability`).query({ date: multiDate });
        assert.equal(availAfterExpiry.body.matrix[0].slots.find((s) => s.startMinute === 540).available, true);

        // A customer cannot reschedule a paid booking.
        const upgradeAttempt = await first.put(`/api/bookings/${payBooking._id}`).send({ date: multiDate, startMinute: 1020, subCourt: "Sân A" });
        assert.equal(upgradeAttempt.status, 403);

        // Stats include sportBreakdown and shiftBreakdown
        const statsWithSport = await otherOwner.get(`/api/owner/stats?courtId=${multiCourtId}&range=all`);
        assert.equal(statsWithSport.status, 200);
        assert.ok(Array.isArray(statsWithSport.body.sportBreakdown) && statsWithSport.body.sportBreakdown.length >= 1);
        assert.equal(statsWithSport.body.shiftBreakdown?.length, 4);
        const adminOverview = await admin.get("/api/admin/overview").set("X-SanNha-Portal", "management");
        assert.equal(adminOverview.status, 200);
        assert.ok(Array.isArray(adminOverview.body.sportBreakdown));
        assert.equal(adminOverview.body.shiftBreakdown?.length, 4);

        // Burp suite checks: role escalation blocked, bad contactPhone / javascript: image rejected
        assert.equal((await request.agent(app).post("/api/auth/register").send({ name: "Hacker", identity: "hacker@example.test", password: "password123", role: "admin" })).status, 403);
        assert.equal((await first.patch("/api/auth/me").send({ name: "Khách", role: "admin" })).status, 200);
        assert.equal((await User.findOne({ email: "first@example.test" }).lean()).role, "customer");
        assert.equal((await otherOwner.post("/api/courts").send({ ...input, contactPhone: "<script>alert(1)</script>" })).status, 400);
        assert.equal((await otherOwner.post("/api/courts").send({ ...input, imageUrl: "javascript:alert(1)" })).status, 400);
        assert.equal((await first.get("/api/admin/overview")).status, 403);
      } finally {
        process.env.PAYMENT_BANK_CODE = prevBank;
        process.env.PAYMENT_ACCOUNT_NO = prevAcc;
        process.env.PAYMENT_ACCOUNT_NAME = prevAccName;
        process.env.PAYMENT_WEBHOOK_SECRET = prevWebhook;
      }

      // Seed migration & idempotency test (removes legacy demo owners, assigns to existing admin/owner)
      await User.create({ name: "Demo HN", email: "owner-hn@mandan.fc", role: "owner" });
      const legacyId = new mongoose.Types.ObjectId();
      await Court.collection.insertOne({
        _id: legacyId,
        name: "Sân cầu lông Tiểu Vương Quốc",
        sport: "Cầu lông",
        city: "Hà Nội",
        address: "Địa chỉ cũ",
        source: { provider: "legacy-feed", key: "legacy-1" },
        active: true,
      });
      const firstSeed = await seedCourts();
      assert.equal(firstSeed.removedDemoOwners, 1);
      assert.equal(firstSeed.ownerEmail, "admin@example.test");
      assert.equal(firstSeed.totalSeeded, 60);
      assert.equal(firstSeed.updated, 1);
      assert.equal(firstSeed.added, 59);
      assert.equal(await User.countDocuments({ email: "owner-hn@mandan.fc" }), 0);
      const migrated = await Court.collection.findOne({ _id: legacyId });
      assert.equal(migrated.source, undefined);
      assert.equal(migrated.seedKey, "venue-01");
      assert.ok(migrated.pricePerHour > 0);
      assert.ok(Array.isArray(migrated.subCourts) && migrated.subCourts.length >= 2);
      assert.ok(Array.isArray(migrated.priceRules) && migrated.priceRules.length >= 2);
      assert.ok(Array.isArray(migrated.amenities) && migrated.amenities.length >= 4);
      assert.ok(Array.isArray(migrated.gallery) && migrated.gallery.length >= 2);
      assert.equal(await Court.countDocuments({ _id: courtId }), 1);
      const secondSeed = await seedCourts();
      assert.deepEqual({ added: secondSeed.added, updated: secondSeed.updated }, { added: 0, updated: 60 });
    } finally {
      await mongoose.disconnect();
      await mongo.stop();
    }
  },
);
