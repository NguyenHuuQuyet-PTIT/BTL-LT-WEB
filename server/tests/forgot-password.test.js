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
    const sendCounts = new Map();
    let failNextEmail = true;
    let releaseDelayedEmail;
    const delayedEmailGate = new Promise((resolve) => { releaseDelayedEmail = resolve; });
    const app = createApp({
      sendPasswordResetEmail: async (email, code, options) => {
        sendCounts.set(email, (sendCounts.get(email) || 0) + 1);
        if (email === "failure@example.test" && failNextEmail) {
          failNextEmail = false;
          throw new Error("Simulated email delivery failure");
        }
        sentEmails.set(email, { code, options });
        if (email === "delayed@example.test") await delayedEmailGate;
      },
    });
    const backgroundTasks = [];
    app.locals.schedulePasswordReset = (task) => backgroundTasks.push(task);
    const settleBackground = async () => {
      while (backgroundTasks.length) await Promise.all(backgroundTasks.splice(0));
    };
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
    await createPasswordUser({
      name: "Khách nhận thư chậm",
      email: "delayed@example.test",
      password: "password123",
      role: "customer",
    });
    await createPasswordUser({
      name: "Khách thử gửi đồng thời",
      email: "race@example.test",
      password: "password123",
      role: "customer",
    });
    await createPasswordUser({
      name: "Khách thử gửi thất bại",
      email: "failure@example.test",
      password: "password123",
      role: "customer",
    });
    await createPasswordUser({
      name: "Khách thử môi trường Vercel",
      email: "runtime@example.test",
      password: "password123",
      role: "customer",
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

    // The same public response must cover absent accounts and both portal mismatches.
    const notFound = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "missing@example.test" });
    await settleBackground();
    assert.equal(notFound.status, 200);
    assert.deepEqual(notFound.body, { message: "Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu." });
    assert.equal(sentEmails.has("missing@example.test"), false);

    // No message is sent when the request uses the wrong portal.
    const ownerOnCustomer = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "owner@example.test", portal: "customer" });
    await settleBackground();
    assert.equal(ownerOnCustomer.status, notFound.status);
    assert.deepEqual(ownerOnCustomer.body, notFound.body);
    assert.equal(sentEmails.has("owner@example.test"), false);

    const adminOnCustomer = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "admin@example.test", portal: "customer" });
    await settleBackground();
    assert.equal(adminOnCustomer.status, notFound.status);
    assert.deepEqual(adminOnCustomer.body, notFound.body);
    assert.equal(sentEmails.has("admin@example.test"), false);

    // Customer on management portal gets the same answer too.
    const customerOnMgmt = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "management")
      .send({ email: "player@example.test", portal: "management" });
    await settleBackground();
    assert.equal(customerOnMgmt.status, notFound.status);
    assert.deepEqual(customerOnMgmt.body, notFound.body);
    assert.equal(sentEmails.has("player@example.test"), false);

    // 4. Customer on customer portal -> 200 & sends CUSTOMER template
    const sentCustomer = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "  PLAYER@example.test ", portal: "customer" });
    await settleBackground();
    assert.equal(sentCustomer.status, notFound.status);
    assert.deepEqual(sentCustomer.body, notFound.body);
    const customerEntry = sentEmails.get("player@example.test");
    assert.match(customerEntry.code, /^\d{6}$/);
    assert.deepEqual(customerEntry.options, { management: false, role: "customer" });
    const repeatedCustomer = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "player@example.test", portal: "customer" });
    await settleBackground();
    assert.equal(repeatedCustomer.status, notFound.status);
    assert.deepEqual(repeatedCustomer.body, notFound.body);
    assert.equal(sendCounts.get("player@example.test"), 1);
    assert.equal(sentEmails.get("player@example.test").code, customerEntry.code);

    // The verification and reset endpoints cannot disclose whether an account exists
    // or whether it belongs to this portal.
    const invalidVerification = await testRequest()
      .post("/api/auth/forgot-password/verify")
      .set("X-SanNha-Portal", "management")
      .send({ email: "missing@example.test", code: customerEntry.code, portal: "management" });
    const crossPortalVerification = await testRequest()
      .post("/api/auth/forgot-password/verify")
      .set("X-SanNha-Portal", "management")
      .send({ email: "player@example.test", code: customerEntry.code, portal: "management" });
    assert.equal(invalidVerification.status, 400);
    assert.equal(crossPortalVerification.status, invalidVerification.status);
    assert.deepEqual(crossPortalVerification.body, invalidVerification.body);
    const invalidReset = await testRequest()
      .post("/api/auth/reset-password")
      .set("X-SanNha-Portal", "management")
      .send({ email: "missing@example.test", code: customerEntry.code, newPassword: "newpassword123", portal: "management" });
    const crossPortalReset = await testRequest()
      .post("/api/auth/reset-password")
      .set("X-SanNha-Portal", "management")
      .send({ email: "player@example.test", code: customerEntry.code, newPassword: "newpassword123", portal: "management" });
    assert.equal(invalidReset.status, 400);
    assert.equal(crossPortalReset.status, invalidReset.status);
    assert.deepEqual(crossPortalReset.body, invalidReset.body);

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
    const wrongCode = await testRequest()
        .post("/api/auth/forgot-password/verify")
        .set("X-SanNha-Portal", "customer")
        .send({ email: "player@example.test", code: wrongOtp, portal: "customer" });
    assert.equal(wrongCode.status, invalidVerification.status);
    assert.deepEqual(wrongCode.body, invalidVerification.body);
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
    await settleBackground();
    assert.equal(sentOwner.status, 200);
    assert.deepEqual(sentOwner.body, notFound.body);
    assert.deepEqual(sentEmails.get("owner@example.test").options, { management: true, role: "owner" });

    const sentAdmin = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "management")
      .send({ email: "admin@example.test", portal: "management" });
    await settleBackground();
    assert.equal(sentAdmin.status, 200);
    assert.deepEqual(sentAdmin.body, notFound.body);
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

    // Slow email delivery must not delay the public response or reveal an account.
    const delayedRequest = testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "delayed@example.test", portal: "customer" });
    const delayedResponse = await Promise.race([
      delayedRequest.then((response) => response),
      new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    releaseDelayedEmail();
    await settleBackground();
    assert.ok(delayedResponse, "The response must not wait for the email provider");
    assert.equal(delayedResponse.status, notFound.status);
    assert.deepEqual(delayedResponse.body, notFound.body);
    assert.match(sentEmails.get("delayed@example.test").code, /^\d{6}$/);

    const simultaneous = await Promise.all([1, 2].map(() => testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "race@example.test", portal: "customer" })));
    await settleBackground();
    for (const response of simultaneous) {
      assert.equal(response.status, notFound.status);
      assert.deepEqual(response.body, notFound.body);
    }
    assert.equal(sendCounts.get("race@example.test"), 1);
    const raceCode = sentEmails.get("race@example.test").code;
    const wrongRaceCode = raceCode === "000000" ? "111111" : "000000";
    for (let attempt = 0; attempt < 5; attempt++) {
      const rejected = await testRequest()
        .post("/api/auth/forgot-password/verify")
        .set("X-SanNha-Portal", "customer")
        .send({ email: "race@example.test", code: wrongRaceCode, portal: "customer" });
      assert.equal(rejected.status, invalidVerification.status);
      assert.deepEqual(rejected.body, invalidVerification.body);
    }
    const locked = await testRequest()
      .post("/api/auth/forgot-password/verify")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "race@example.test", code: raceCode, portal: "customer" });
    assert.equal(locked.status, invalidVerification.status);
    assert.deepEqual(locked.body, invalidVerification.body);

    const failedDelivery = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "failure@example.test", portal: "customer" });
    await settleBackground();
    assert.equal(failedDelivery.status, notFound.status);
    assert.deepEqual(failedDelivery.body, notFound.body);
    const failedUser = await User.findOne({ email: "failure@example.test" }).select("+passwordReset").lean();
    assert.equal(failedUser.passwordReset, undefined);
    const retryDelivery = await testRequest()
      .post("/api/auth/forgot-password")
      .set("X-SanNha-Portal", "customer")
      .send({ email: "failure@example.test", portal: "customer" });
    await settleBackground();
    assert.equal(retryDelivery.status, notFound.status);
    assert.deepEqual(retryDelivery.body, notFound.body);
    assert.equal(sendCounts.get("failure@example.test"), 2);
    assert.match(sentEmails.get("failure@example.test").code, /^\d{6}$/);

    // Exercise the real Vercel waitUntil integration with a simulated request context.
    const contextKey = Symbol.for("@vercel/request-context");
    const previousContext = globalThis[contextKey];
    const previousScheduler = app.locals.schedulePasswordReset;
    let retainedTask;
    globalThis[contextKey] = { get: () => ({ waitUntil: (task) => { retainedTask = task; } }) };
    delete app.locals.schedulePasswordReset;
    try {
      const runtimeResponse = await testRequest()
        .post("/api/auth/forgot-password")
        .set("X-SanNha-Portal", "customer")
        .send({ email: "runtime@example.test", portal: "customer" });
      assert.equal(runtimeResponse.status, notFound.status);
      assert.deepEqual(runtimeResponse.body, notFound.body);
      assert.ok(retainedTask instanceof Promise);
      await retainedTask;
      assert.match(sentEmails.get("runtime@example.test").code, /^\d{6}$/);
    } finally {
      app.locals.schedulePasswordReset = previousScheduler;
      if (previousContext === undefined) delete globalThis[contextKey];
      else globalThis[contextKey] = previousContext;
    }
  } finally {
    await mongoose.disconnect();
    await replset.stop();
  }
});
