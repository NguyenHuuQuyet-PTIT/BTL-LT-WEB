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
import { Booking } from "../server/models/Booking.js";

process.env.JWT_SECRET = "e2e-only-secret-never-used-for-a-real-deployment";
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
let server, vite, browser;
try {
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Booking.init()]);
  const owner = await User.create({
    name: "Chủ sân thử",
    email: "owner@example.test",
    passwordHash: await bcrypt.hash("password123", 10),
    role: "owner",
  });
  await Court.create({
    owner: owner._id,
    name: "Sân cầu lông thử",
    sport: "Cầu lông",
    city: "Hà Nội",
    district: "Cầu Giấy",
    address: "1 Đường thử",
    imageUrl: "/images/court-badminton.jpg",
    pricePerHour: 120000,
    openMinute: 360,
    closeMinute: 1320,
  });
  server = await new Promise((resolve) => {
    const running = createApp().listen(0, "127.0.0.1", () => resolve(running));
  });
  vite = await createViteServer({
    server: {
      port: 5174,
      strictPort: true,
      host: "127.0.0.1",
      proxy: { "/api": `http://127.0.0.1:${server.address().port}` },
    },
  });
  await vite.listen();
  const base = "http://127.0.0.1:5174";
  const executablePath = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find((candidate) => candidate && existsSync(candidate));
  browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
  const errors = [];
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: "vi-VN",
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.locator(".court-card").first().waitFor();
  await page
    .locator(".court-card")
    .first()
    .getByRole("link", { name: /Xem lịch/ })
    .click();
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  await page.locator("input[type=date]").fill(future);
  await page.locator(".slot:not([disabled])").first().waitFor();
  await page.locator(".slot:not([disabled])").first().click();
  await page.getByRole("button", { name: "Tiếp tục đặt sân" }).click();
  await page.getByRole("button", { name: "Đăng nhập để đặt sân" }).click();
  await page.getByRole("link", { name: "Đăng ký ngay" }).click();
  await page.getByLabel("Họ và tên").fill("Khách kiểm thử");
  await page.getByLabel("Email").fill("customer@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
  await page.getByText("Đặt sân thành công", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Đổi giờ" }).click();
  await page
    .locator("dialog select option")
    .nth(2)
    .waitFor({ state: "attached" });
  await page.locator("dialog select").selectOption({ index: 2 });
  await page
    .locator("dialog")
    .getByRole("button", { name: "Lưu thay đổi" })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Hủy lịch", exact: true }).click();
  await page
    .locator("dialog")
    .getByRole("button", { name: "Hủy lịch" })
    .click();
  await page.getByText("Đã hủy", { exact: true }).first().waitFor();
  await context.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "vi-VN",
  });
  const ownerPage = await mobile.newPage();
  ownerPage.on("pageerror", (error) => errors.push(error.message));
  await ownerPage.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await ownerPage.getByLabel("Email").fill("owner@example.test");
  await ownerPage.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([
    ownerPage.waitForURL(`${base}/`),
    ownerPage.getByRole("button", { name: "Đăng nhập", exact: true }).click(),
  ]);
  await ownerPage.goto(`${base}/owner/courts`, {
    waitUntil: "domcontentloaded",
  });
  await ownerPage.getByRole("heading", { name: "Quản lý sân" }).waitFor();
  await ownerPage
    .getByRole("link", { name: /Thêm sân/ })
    .first()
    .click();
  await ownerPage.getByLabel("Tên sân").fill("Sân kiểm thử giao diện");
  await ownerPage.getByLabel("Tỉnh / thành phố").fill("Hà Nội");
  await ownerPage.getByLabel("Quận / huyện").fill("Cầu Giấy");
  await ownerPage.getByLabel("Địa chỉ", { exact: true }).fill("1 Phố thử");
  await ownerPage.getByLabel("Giá / giờ").fill("100000");
  await ownerPage.getByRole("button", { name: "Tạo sân" }).click();
  await ownerPage.getByText("Sân kiểm thử giao diện").waitFor();
  await ownerPage
    .locator(".owner-court")
    .filter({ hasText: "Sân cầu lông thử" })
    .getByRole("link", { name: "Chỉnh sửa" })
    .click();
  await ownerPage.getByRole("button", { name: "Lưu thay đổi" }).click();
  await ownerPage.getByText("Sân cầu lông thử").waitFor();
  await ownerPage
    .locator(".owner-court")
    .filter({ hasText: "Sân kiểm thử giao diện" })
    .getByRole("button", { name: "Ẩn sân" })
    .click();
  await ownerPage
    .locator("dialog")
    .getByRole("button", { name: "Ẩn sân" })
    .click();
  await ownerPage
    .getByText("Sân kiểm thử giao diện")
    .waitFor({ state: "detached" });
  await ownerPage.goto(base, { waitUntil: "domcontentloaded" });
  await ownerPage.locator(".court-card").first().waitFor();
  assert.equal(
    await ownerPage.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await ownerPage.getByRole("button", { name: "Mở menu" }).click();
  assert.equal(
    await ownerPage.getByRole("link", { name: /Lịch đặt/ }).isVisible(),
    true,
  );
  await mobile.close();
  assert.deepEqual(errors, []);
  console.log(
    "Đã kiểm tra: tìm sân, đăng ký, đặt/đổi/hủy lịch, thêm/sửa/ẩn sân và giao diện điện thoại.",
  );
} finally {
  if (browser) await browser.close();
  if (vite) await vite.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
}
