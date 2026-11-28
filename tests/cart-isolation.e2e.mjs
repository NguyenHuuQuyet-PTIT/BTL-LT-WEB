import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { chromium } from "playwright";
import { createServer as createViteServer } from "vite";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../server/app.js";
import { User } from "../server/models/User.js";
import { Court } from "../server/models/Court.js";
import { Booking, migrateBookingIndexes } from "../server/models/Booking.js";

process.env.JWT_SECRET = "test-browser-cart-isolation-secret-over-thirty-two";
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
process.env.PAYMENT_BANK_CODE = "MB";
process.env.PAYMENT_ACCOUNT_NO = "123456789";
process.env.PAYMENT_ACCOUNT_NAME = "TAI KHOAN THU";
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";
process.env.GOOGLE_REDIRECT_URI = "http://127.0.0.1/test-callback";
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
let server, vite, browser;
try {
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Court.init(), migrateBookingIndexes()]);
  const passwordHash = await bcrypt.hash("password123", 10);
  const [first, second, owner, googleUser] = await User.create([
    { name: "Khách A", email: "browser-cart-a@example.test", role: "customer", passwordHash, emailVerified: true },
    { name: "Khách B", email: "browser-cart-b@example.test", role: "customer", passwordHash, emailVerified: true },
    { name: "Chủ sân", email: "browser-cart-owner@example.test", role: "owner", passwordHash },
    { name: "Khách Google", email: "browser-cart@gmail.com", role: "customer", passwordHash, emailVerified: true },
  ]);
  const input = { owner: owner._id, sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy", address: "Đường kiểm thử", pricePerHour: 120000, openMinute: 360, closeMinute: 1320, subCourts: ["Sân 1"] };
  const [courtA, courtB] = await Court.create([{ ...input, name: "Sân riêng A" }, { ...input, name: "Sân riêng B" }]);
  const app = createApp({ googleAuthClient: {
    generateAuthUrl: ({ state }) => `https://accounts.example.test/?state=${encodeURIComponent(state)}`,
    getToken: async () => ({ tokens: { id_token: "test-token" } }),
    verifyIdToken: async () => ({ getPayload: () => ({ sub: "cart-google-user", email: googleUser.email, email_verified: true, name: googleUser.name }) }),
  } });
  server = await new Promise((resolve) => { const running = app.listen(0, "127.0.0.1", () => resolve(running)); });
  vite = await createViteServer({ mode: "customer", server: { port: 0, host: "127.0.0.1", proxy: { "/api": { target: `http://127.0.0.1:${server.address().port}`, changeOrigin: false } } } });
  await vite.listen();
  const base = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const executablePath = ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"].find(existsSync);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "vi-VN" });
  const page = await context.newPage();
  const date = "2035-06-10";
  const login = async (target, email) => {
    await target.goto(`${base}/login?next=%2Fcart`);
    await target.getByLabel("Email hoặc số điện thoại").fill(email);
    await target.getByLabel("Mật khẩu", { exact: true }).fill("password123");
    await Promise.all([target.waitForURL(`${base}/cart`), target.getByRole("button", { name: "Đăng nhập", exact: true }).click()]);
  };
  const choose = async (target, court) => {
    await target.goto(`${base}/courts/${court._id}?date=${date}`);
    await target.locator(".slot:not([disabled])").first().click();
    await target.getByRole("button", { name: "Tiếp tục đặt sân" }).click();
    await target.waitForURL(`${base}/cart`);
    await target.getByRole("heading", { name: court.name }).waitFor();
  };
  const logout = async (target) => {
    await target.locator(".account-button").click();
    await target.getByRole("button", { name: "Đăng xuất" }).click();
    await target.getByRole("link", { name: "Đăng nhập", exact: true }).first().waitFor();
  };

  // An anonymous selection follows the same person through password login.
  await choose(page, courtA);
  await page.getByRole("button", { name: "Đăng nhập để đặt sân" }).click();
  await page.getByLabel("Email hoặc số điện thoại").fill(first.email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([page.waitForURL(`${base}/cart`), page.getByRole("button", { name: "Đăng nhập", exact: true }).click()]);
  await page.getByRole("heading", { name: courtA.name }).waitFor();
  const createdResponse = page.waitForResponse((response) => response.url().endsWith("/api/bookings") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Thanh toán đặt sân" }).click();
  const created = await (await createdResponse).json();
  assert.ok(created.bookingCode);
  await page.getByRole("dialog").getByRole("button", { name: "Thu gọn" }).click();
  await page.getByText(`Đang giữ chỗ · Mã ${created.bookingCode}`).waitFor();

  // Old shared browser keys must not reveal A's cart when B logs in.
  const legacyContext = await browser.newContext({ locale: "vi-VN" });
  const legacyPage = await legacyContext.newPage();
  await legacyPage.goto(`${base}/login`);
  await legacyPage.evaluate(({ cart, code, userId, expires }) => {
    localStorage.setItem("san-nha-cart-v1", JSON.stringify(cart));
    localStorage.setItem("san-nha-pending-checkout-v1", JSON.stringify({ fingerprint: `${cart.court._id}|${cart.date}|Sân 1:360`, userId, bookingCode: code, holdExpiresAt: expires }));
  }, { cart: { court: { _id: String(courtA._id), name: courtA.name }, date, items: [{ subCourt: "Sân 1", startMinute: 360, price: 60000 }] }, code: created.bookingCode, userId: String(first._id), expires: created.holdExpiresAt });
  await login(legacyPage, second.email);
  await legacyPage.getByRole("heading", { name: "Giỏ đặt sân đang trống" }).waitFor();
  assert.equal(await legacyPage.getByText(created.bookingCode, { exact: false }).count(), 0);
  assert.equal(await legacyPage.evaluate(() => localStorage.getItem("san-nha-pending-checkout-v1")), null);
  await legacyContext.close();

  // Switching accounts on one browser must not reveal the previous draft or hold.
  await logout(page);
  await login(page, second.email);
  await page.waitForTimeout(500);
  assert.equal(await page.getByText(created.bookingCode, { exact: false }).count(), 0);
  assert.equal(await page.getByText(courtA.name, { exact: false }).count(), 0);
  await page.getByRole("heading", { name: "Giỏ đặt sân đang trống" }).waitFor();
  await choose(page, courtB);
  await page.reload();
  await page.getByRole("heading", { name: courtB.name }).waitFor();

  await logout(page);
  await login(page, first.email);
  await page.getByText(`Đang giữ chỗ · Mã ${created.bookingCode}`).waitFor();
  assert.equal(await page.getByText(courtB.name, { exact: false }).count(), 0);
  await page.reload();
  await page.getByText(`Đang giữ chỗ · Mã ${created.bookingCode}`).waitFor();

  const separateContext = await browser.newContext({ locale: "vi-VN" });
  const separatePage = await separateContext.newPage();
  await login(separatePage, first.email);
  await separatePage.getByText(`Đang giữ chỗ · Mã ${created.bookingCode}`).waitFor();
  await separateContext.close();

  // Login in another tab refreshes the first tab's account and cart too.
  await page.getByRole("button", { name: "Mở mã QR" }).first().click();
  await page.getByRole("dialog").waitFor();
  const otherTab = await context.newPage();
  await login(otherTab, second.email);
  await page.getByRole("heading", { name: courtB.name }).waitFor({ timeout: 10000 });
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.equal(await page.getByText(created.bookingCode, { exact: false }).count(), 0);
  const stored = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
  assert.equal(stored.includes(created.bookingCode), false);
  assert.equal(stored.includes(courtA.name), false);

  // A delayed response from A must not clear B's cart after the account changes.
  await login(otherTab, first.email);
  await page.getByText(`Đang giữ chỗ · Mã ${created.bookingCode}`).waitFor();
  let continueCancel;
  let markCancelStarted;
  const cancelStarted = new Promise((resolve) => { markCancelStarted = resolve; });
  const cancelGate = new Promise((resolve) => { continueCancel = resolve; });
  await page.route("**/api/bookings/group/*/cancel", async (route) => {
    markCancelStarted();
    await cancelGate;
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.getByRole("button", { name: "Yêu cầu hủy giữ chỗ" }).click();
  await cancelStarted;
  await login(otherTab, second.email);
  await page.getByRole("heading", { name: courtB.name }).waitFor({ timeout: 10000 });
  continueCancel();
  await page.waitForTimeout(500);
  assert.equal(new URL(page.url()).pathname, "/cart");
  await page.getByRole("heading", { name: courtB.name }).waitFor();
  await page.unroute("**/api/bookings/group/*/cancel");

  // A's completed order disappears from A's cart without changing B's draft.
  await Booking.updateMany({ user: first._id, bookingCode: created.bookingCode }, { $set: { status: "confirmed", paymentStatus: "paid", paidAt: new Date() } });
  await login(otherTab, first.email);
  await otherTab.getByRole("heading", { name: "Giỏ đặt sân đang trống" }).waitFor();
  await login(otherTab, second.email);
  await otherTab.getByRole("heading", { name: courtB.name }).waitFor();
  await context.close();

  // Google login must retain the current guest's selection and link it to the same account.
  const googleContext = await browser.newContext({ locale: "vi-VN" });
  const googlePage = await googleContext.newPage();
  await googleContext.route("https://accounts.example.test/**", async (route) => {
    const state = new URL(route.request().url()).searchParams.get("state");
    await route.fulfill({ status: 302, headers: { location: `${base}/api/auth/google/callback?state=${encodeURIComponent(state)}&code=test` }, body: "" });
  });
  await choose(googlePage, courtB);
  await googlePage.getByRole("button", { name: "Đăng nhập để đặt sân" }).click();
  await googlePage.getByRole("link", { name: /Tiếp tục với Google/ }).click();
  await googlePage.waitForURL(`${base}/cart`);
  await googlePage.getByRole("heading", { name: courtB.name }).waitFor();
  await logout(googlePage);
  await login(googlePage, googleUser.email);
  await googlePage.getByRole("heading", { name: courtB.name }).waitFor();
  // An interrupted cart deletion can be retried without bringing back the old draft.
  let failDelete = true;
  await googlePage.route("**/api/cart", async (route) => {
    if (route.request().method() === "DELETE" && failDelete) {
      failDelete = false;
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Không thể lưu giỏ thử nghiệm" }) });
    } else await route.continue();
  });
  await googlePage.getByRole("button", { name: /Xóa khung/ }).click();
  await googlePage.getByRole("alert").getByText("Không thể lưu giỏ thử nghiệm").waitFor();
  await googlePage.getByRole("button", { name: "Thử lại" }).click();
  await googlePage.getByRole("alert").waitFor({ state: "hidden" });
  await googlePage.reload();
  await googlePage.getByRole("heading", { name: "Giỏ đặt sân đang trống" }).waitFor();
  await googlePage.unroute("**/api/cart");
  await googleContext.close();
  console.log("Đã kiểm tra giỏ khách, đổi tài khoản, giữ chỗ, tải lại và đồng bộ nhiều tab.");
} finally {
  if (browser) await browser.close();
  if (vite) await vite.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
}
