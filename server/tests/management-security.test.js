import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../app.js";
import { User } from "../models/User.js";
import { Court } from "../models/Court.js";

test("management accounts and sessions cannot be obtained through public registration or Google", { timeout: 180000 }, async () => {
  const previous = Object.fromEntries(["JWT_SECRET", "MONGOMS_DOWNLOAD_DIR", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"].map((key) => [key, process.env[key]]));
  process.env.JWT_SECRET = "test-portal-security-secret-longer-than-thirty-two";
  process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
  process.env.GOOGLE_CLIENT_ID = "test-client";
  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
  process.env.GOOGLE_REDIRECT_URI = "http://127.0.0.1:5173/api/auth/google/callback";
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(mongo.getUri());
    await User.init();
    const passwordHash = await bcrypt.hash("password123", 10);
    const admin = await User.create({ name: "Admin thử", email: "portal-admin@example.test", role: "admin", passwordHash, emailVerified: true });
    let googleCalls = 0;
    let resetCode = "";
    const app = createApp({ sendPasswordResetEmail: async (_email, code) => { resetCode = code; }, googleAuthClient: {
      generateAuthUrl: ({ state }) => `https://accounts.example.test/?state=${state}`,
      getToken: async () => { googleCalls++; return { tokens: { id_token: "dummy" } }; },
      verifyIdToken: async () => ({ getPayload: () => ({ sub: "google-admin-test", email: admin.email, email_verified: true }) }),
    } });
    const resetTasks = [];
    app.locals.schedulePasswordReset = (task) => resetTasks.push(task);
    app.set("trust proxy", 1);
    const testClient = () => request.agent(app).set("X-Forwarded-For", "198.51.100.29");
    const publicOwner = await testClient().post("/api/auth/register").send({ name: "Tự đăng ký", email: "unauthorized-owner@example.test", password: "password123", role: "owner" });
    assert.equal(publicOwner.status, 403);
    assert.equal(await User.countDocuments({ email: "unauthorized-owner@example.test" }), 0);
    const googleManagement = await testClient().get("/api/auth/google/start").query({ portal: "management" });
    assert.equal(googleManagement.status, 403);
    const stateToken = jwt.sign({ state: "dummy-state", portal: "management", codeVerifier: "dummy" }, process.env.JWT_SECRET, { expiresIn: "10m" });
    await testClient().get("/api/auth/google/callback").set("Cookie", [`google_login_state=${stateToken}`]).query({ state: "dummy-state", code: "dummy" });
    assert.equal(googleCalls, 0);

    const customerLogin = await testClient().post("/api/auth/login").set("X-SanNha-Portal", "customer")
      .send({ email: admin.email, password: "password123", portal: "customer" });
    assert.equal(customerLogin.status, 200);
    const customerCookie = customerLogin.headers["set-cookie"].find((item) => item.startsWith("session_customer="));
    assert.ok(customerCookie);
    const token = customerCookie.split(";")[0].split("=")[1];
    assert.equal((await testClient().get("/api/admin/overview").set("X-SanNha-Portal", "customer").set("Cookie", [`session_customer=${token}`])).status, 403);
    assert.equal((await testClient().get("/api/admin/overview").set("X-SanNha-Portal", "management").set("Cookie", [`session_management=${token}`])).status, 401);
    const legacy = jwt.sign({}, process.env.JWT_SECRET, { subject: String(admin._id), expiresIn: "1h" });
    assert.equal((await testClient().get("/api/admin/overview").set("X-SanNha-Portal", "management").set("Cookie", [`session_management=${legacy}`])).status, 401);

    const manager = testClient();
    assert.equal((await manager.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ email: admin.email, password: "password123", portal: "management" })).status, 200);
    assert.equal((await manager.post("/api/auth/change-password").set("X-SanNha-Portal", "management").send({ currentPassword: "password123", newPassword: "newpassword456" })).status, 200);
    assert.equal((await testClient().get("/api/auth/me").set("X-SanNha-Portal", "customer").set("Cookie", [`session_customer=${token}`])).status, 401);
    assert.equal((await manager.get("/api/admin/overview").set("X-SanNha-Portal", "management")).status, 200);
    const secondCustomerLogin = await testClient().post("/api/auth/login").set("X-SanNha-Portal", "customer")
      .send({ email: admin.email, password: "newpassword456", portal: "customer" });
    const secondToken = secondCustomerLogin.headers["set-cookie"].find((item) => item.startsWith("session_customer=")).split(";")[0].split("=")[1];
    assert.equal((await testClient().post("/api/auth/logout").set("X-SanNha-Portal", "customer").set("Cookie", [`session_customer=${secondToken}`])).status, 204);
    assert.equal((await testClient().get("/api/auth/me").set("X-SanNha-Portal", "customer").set("Cookie", [`session_customer=${secondToken}`])).status, 401);
    assert.equal((await manager.get("/api/admin/overview").set("X-SanNha-Portal", "management")).status, 200);
    assert.equal((await testClient().post("/api/auth/login").set("Origin", "https://attacker.example.test")
      .send({ email: admin.email, password: "newpassword456", portal: "management" })).status, 403);
    const created = await manager.post("/api/admin/users").set("X-SanNha-Portal", "management")
      .send({ name: "Chủ sân do admin cấp", identity: "managed-owner@example.test", password: "password123" });
    assert.equal(created.status, 201);
    assert.equal(created.body.user.role, "owner");
    const owner = testClient();
    assert.equal((await owner.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ email: "managed-owner@example.test", password: "password123", portal: "management" })).status, 200);
    assert.equal((await owner.post("/api/auth/register").set("X-SanNha-Portal", "management").send({ name: "Không có quyền", identity: "other-customer@example.test", password: "password123", role: "customer" })).status, 403);
    assert.equal((await owner.post("/api/admin/users").set("X-SanNha-Portal", "management").send({ name: "Không có quyền", identity: "other@example.test", password: "password123" })).status, 403);
    const updated = await owner.patch("/api/auth/me").set("X-SanNha-Portal", "management").send({ name: "Tên mới", phone: "", role: "admin" });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.user.role, "owner");
    const court = await Court.create({ owner: created.body.user.id, name: "Sân của quản lý", sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy", address: "Đường kiểm thử", pricePerHour: 120000, openMinute: 360, closeMinute: 1320 });
    assert.equal((await owner.get("/api/owner/courts").set("X-SanNha-Portal", "management")).body.courts[0]._id, String(court._id));
    const otherCourt = await Court.create({ owner: admin._id, name: "Sân của admin", sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy", address: "Đường kiểm thử", pricePerHour: 120000, openMinute: 360, closeMinute: 1320 });
    assert.equal((await owner.put(`/api/courts/${otherCourt._id}`).set("X-SanNha-Portal", "management").send({})).status, 404);
    assert.equal((await owner.delete(`/api/courts/${otherCourt._id}`).set("X-SanNha-Portal", "management")).status, 404);
    assert.equal((await owner.put(`/api/courts/${court._id}`).set("X-SanNha-Portal", "management").send({
      name: "Sân đã cập nhật", sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy", address: "Đường kiểm thử", pricePerHour: 120000, openMinute: 360, closeMinute: 1320,
    })).status, 200);
    assert.equal((await Court.findById(court._id).lean()).name, "Sân đã cập nhật");
    assert.equal((await testClient().post("/api/auth/forgot-password").set("X-SanNha-Portal", "management").send({ email: "managed-owner@example.test" })).status, 200);
    await Promise.all(resetTasks.splice(0));
    assert.match(resetCode, /^\d{6}$/);
    assert.equal((await testClient().post("/api/auth/forgot-password/verify").set("X-SanNha-Portal", "management").send({ email: "managed-owner@example.test", code: resetCode })).status, 200);
    assert.equal((await testClient().post("/api/auth/reset-password").set("X-SanNha-Portal", "management").send({ email: "managed-owner@example.test", code: resetCode, newPassword: "newownerpassword123" })).status, 200);
    assert.equal((await owner.get("/api/owner/courts").set("X-SanNha-Portal", "management")).status, 401);
    assert.equal((await owner.post("/api/auth/login").set("X-SanNha-Portal", "management").send({ email: "managed-owner@example.test", password: "newownerpassword123", portal: "management" })).status, 200);
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
