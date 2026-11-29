import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import request from "supertest";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../app.js";
import { createPasswordUser } from "../routes/auth.js";
import { User } from "../models/User.js";

test("3-step forgot password enforces portal roles, blocks cross-portal emails, and verifies OTP before reset", async () => {
  process.env.JWT_SECRET = "test-secret-for-forgot-password-flow-123456";
  process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
  const replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  try {
    const sentEmails = new Map();
    const app = createApp({
      sendPasswordResetEmail: async (email, code, options) => {
        sentEmails.set(email, { code, options });
      },
    });
    app.set("trust proxy", 1);
    const testRequest = () => request.agent(app).set("X-Forwarded-For", "198.51.100.32");

    await createPasswordUser({
      name: "Khách hàng test",
      email: "player@example.test",
      password: "password123",
      role: "customer",
    });

    await createPasswordUser({
      name: "Chủ sân test",
      email: "owner@example.test",
      password: "password123",
      role: "owner",
    });

    await User.create({
      name: "Quản trị viên test",
      email: "admin@example.test",
      role: "admin",
      passwordHash: await bcrypt.hash("password123", 12),
    });

    // 1. Invalid email format -> 400 immediately
    assert.equal(
      (await testRequest().post("/api/auth/forgot-password").set("X-SanNha-Portal", "customer").send({ email: "khong-hop-le" })).status,
      400,
    );
    assert.equal(
      (await testRequest().post("/api/auth/forgot-password").set("X-SanNha-Portal", "customer").send({ email: "abc@gmail.c" })).status,
      400,
    );

    // 2. Non-existent email -> 404
    const notFound = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "missing@example.test" });
    assert.equal(notFound.status, 404);
    assert.equal(sentEmails.has("missing@example.test"), false);

    // 3. Cross-portal checks:
    // Owner & Admin on customer portal -> 403 WRONG_PORTAL_MANAGEMENT, no email sent
    const ownerOnCustomer = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "owner@example.test", portal: "customer" });
    assert.equal(ownerOnCustomer.status, 403);
    assert.equal(ownerOnCustomer.body.code, "WRONG_PORTAL_MANAGEMENT");
    assert.equal(sentEmails.has("owner@example.test"), false);

    const adminOnCustomer = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "admin@example.test", portal: "customer" });
    assert.equal(adminOnCustomer.status, 403);
    assert.equal(adminOnCustomer.body.code, "WRONG_PORTAL_MANAGEMENT");
    assert.equal(sentEmails.has("admin@example.test"), false);

    // Customer on management portal -> 403 WRONG_PORTAL_CUSTOMER, no email sent
    const customerOnMgmt = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "management")
      .send({ email: "player@example.test", portal: "management" });
    assert.equal(customerOnMgmt.status, 403);
    assert.equal(customerOnMgmt.body.code, "WRONG_PORTAL_CUSTOMER");
    assert.equal(sentEmails.has("player@example.test"), false);

    // 4. Customer on customer portal -> 200 & sends CUSTOMER template
    const sentCustomer = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "  PLAYER@example.test ", portal: "customer" });
    assert.equal(sentCustomer.status, 200);
    assert.equal(sentCustomer.body.email, "player@example.test");
    const customerEntry = sentEmails.get("player@example.test");
    assert.match(customerEntry.code, /^\d{6}$/);
    assert.deepEqual(customerEntry.options, { management: false, role: "customer" });

    // Cannot verify customer OTP via management portal
    assert.equal(
      (await testRequest()
        .post("/api/auth/forgot-password/verify")
        .set("X-SanNha-Portal", "management")
        .send({ email: "player@example.test", code: customerEntry.code, portal: "management" })).status,
      403,
    );

    // Cannot bypass Step 2 before verifying OTP
    assert.equal(
      (await testRequest()
        .post("/api/auth/reset-password")
        .set("X-SanNha-Portal", "customer")
        .send({ email: "player@example.test", code: customerEntry.code, newPassword: "newpassword123", portal: "customer" })).status,
      400,
    );

    // Wrong OTP -> 400; correct OTP -> 200; reset -> 200; replay -> 400; login -> 200
    const wrongOtp = customerEntry.code === "000000" ? "111111" : "000000";
    assert.equal(
      (await testRequest()
        .post("/api/auth/forgot-password/verify")
        .set("X-SanNha-Portal", "customer")
        .send({ email: "player@example.test", code: wrongOtp, portal: "customer" })).status,
      400,
    );
    assert.equal(
      (await testRequest()
        .post("/api/auth/forgot-password/verify")
        .set("X-SanNha-Portal", "customer")
        .send({ email: "player@example.test", code: customerEntry.code, portal: "customer" })).status,
      200,
    );
    assert.equal(
      (await testRequest()
        .post("/api/auth/reset-password")
        .set("X-SanNha-Portal", "customer")
        .send({ email: "player@example.test", code: customerEntry.code, newPassword: "newpassword123", portal: "customer" })).status,
      200,
    );
    assert.equal(
      (await testRequest()
        .post("/api/auth/reset-password")
        .set("X-SanNha-Portal", "customer")
        .send({ email: "player@example.test", code: customerEntry.code, newPassword: "anotherpassword123", portal: "customer" })).status,
      400,
    );
    assert.equal(
      (await testRequest()
        .post("/api/auth/login")
        .set("X-SanNha-Portal", "customer")
        .send({ identifier: "player@example.test", password: "newpassword123", portal: "customer" })).status,
      200,
    );

    // 5. Owner & Admin on management portal -> 200 & sends MANAGEMENT template with exact role
    const sentOwner = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "management")
      .send({ email: "owner@example.test", portal: "management" });
    assert.equal(sentOwner.status, 200);
    assert.deepEqual(sentEmails.get("owner@example.test").options, { management: true, role: "owner" });

    const sentAdmin = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "management")
      .send({ email: "admin@example.test", portal: "management" });
    assert.equal(sentAdmin.status, 200);
    const adminEntry = sentEmails.get("admin@example.test");
    assert.deepEqual(adminEntry.options, { management: true, role: "admin" });

    assert.equal(
      (await testRequest()
        .post("/api/auth/forgot-password/verify")
        .set("X-SanNha-Portal", "management")
        .send({ email: "admin@example.test", code: adminEntry.code, portal: "management" })).status,
      200,
    );
    assert.equal(
      (await testRequest()
        .post("/api/auth/reset-password")
        .set("X-SanNha-Portal", "management")
        .send({ email: "admin@example.test", code: adminEntry.code, newPassword: "adminnewpass123", portal: "management" })).status,
      200,
    );
    assert.equal(
      (await testRequest()
        .post("/api/auth/login")
        .set("X-SanNha-Portal", "management")
        .send({ identifier: "admin@example.test", password: "adminnewpass123", portal: "management" })).status,
      200,
    );
  } finally {
    await mongoose.disconnect();
    await replset.stop();
  }
});
