import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../app.js";
import { createPasswordUser } from "../routes/auth.js";

test("3-step forgot password validates format, checks email existence, verifies OTP before reset", async () => {
  process.env.JWT_SECRET = "test-secret-for-forgot-password-flow-123456";
  process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
  const replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  try {
    const sentCodes = new Map();
    const app = createApp({
      sendPasswordResetEmail: async (email, code) => {
        sentCodes.set(email, code);
      },
    });

    await createPasswordUser({
      name: "Người dùng test",
      email: "player@example.test",
      password: "password123",
      role: "customer",
    });

    // 1. Invalid email format -> 400 immediately
    const badFormat = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "khong-hop-le" });
    assert.equal(badFormat.status, 400);

    const badTld = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "abc@gmail.c" });
    assert.equal(badTld.status, 400);

    // 2. Non-existent email -> 404
    const notFound = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "missing@example.test" });
    assert.equal(notFound.status, 404);
    assert.equal(sentCodes.has("missing@example.test"), false);

    // 3. Existing email -> 200 and sends 6-digit OTP
    const sent = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "  PLAYER@example.test " });
    assert.equal(sent.status, 200);
    assert.equal(sent.body.email, "player@example.test");
    const otp = sentCodes.get("player@example.test");
    assert.match(otp, /^\d{6}$/);

    // 4. Cannot bypass Step 2 by calling reset-password directly before verifying OTP
    const bypass = await request(app)
      .post("/api/auth/reset-password")
      .send({ email: "player@example.test", code: otp, newPassword: "newpassword123" });
    assert.equal(bypass.status, 400);

    // 5. Wrong OTP -> 400 on /forgot-password/verify
    const wrongOtp = otp === "000000" ? "111111" : "000000";
    const badVerify = await request(app)
      .post("/api/auth/forgot-password/verify")
      .send({ email: "player@example.test", code: wrongOtp });
    assert.equal(badVerify.status, 400);

    // 6. Correct OTP -> 200 on /forgot-password/verify
    const goodVerify = await request(app)
      .post("/api/auth/forgot-password/verify")
      .send({ email: "player@example.test", code: otp });
    assert.equal(goodVerify.status, 200);
    assert.equal(goodVerify.body.verified, true);

    // 7. Reset password succeeds once, cannot be replayed, and new password works for login
    const resetRes = await request(app)
      .post("/api/auth/reset-password")
      .send({ email: "player@example.test", code: otp, newPassword: "newpassword123" });
    assert.equal(resetRes.status, 200);

    const replay = await request(app)
      .post("/api/auth/reset-password")
      .send({ email: "player@example.test", code: otp, newPassword: "anotherpassword123" });
    assert.equal(replay.status, 400);

    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ identifier: "player@example.test", password: "newpassword123", portal: "customer" });
    assert.equal(loginRes.status, 200);
  } finally {
    await mongoose.disconnect();
    await replset.stop();
  }
});
