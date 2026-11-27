import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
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
  await User.create({ name: "Quản trị kiểm thử", email: "admin@example.test", passwordHash: await bcrypt.hash("password123", 10), role: "admin", emailVerified: true });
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
  const sentCodes = new Map();
  server = await new Promise((resolve) => {
    const running = createApp({ sendVerificationEmail: async (email, code) => sentCodes.set(email, code) }).listen(0, "127.0.0.1", () => resolve(running));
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
  const screenshot = async (target, name) => {
    if (!process.env.QA_SCREENSHOTS) return;
    const directory = path.join(process.env.TEMP || process.env.TMP || ".qa", "san-nha-qa");
    mkdirSync(directory, { recursive: true });
    await target.screenshot({ path: path.join(directory, `${name}.png`), fullPage: true, animations: "disabled" });
  };
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Chào mừng trở lại" }).waitFor();
  await screenshot(page, "customer-login-desktop");
  await page.goto(`${base}/owner/login`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Đăng nhập quản lý" }).waitFor();
  await screenshot(page, "management-login-desktop");
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.locator(".court-card").first().waitFor();
  await page
    .locator(".court-card")
    .first()
    .getByRole("link", { name: /Xem chi tiết/ })
    .click();
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  await page.locator(".slot").first().waitFor();
  const availability = page.waitForResponse((response) => response.url().includes(`/availability?date=${future}`) && response.ok());
  await page.locator("input[type=date]").fill(future);
  await availability;
  await page.locator(".skeleton-slots").waitFor({ state: "hidden" });
  await page.locator(".slot:not([disabled])").first().waitFor();
  await page.locator(".slot:not([disabled])").first().click();
  await page.getByRole("button", { name: "Tiếp tục đặt sân" }).click();
  await page.getByRole("button", { name: "Đăng nhập để đặt sân" }).click();
  await page.getByRole("link", { name: "Đăng ký ngay" }).click();
  await page.getByLabel("Họ và tên").fill("Khách kiểm thử");
  await page.getByLabel("Email hoặc số điện thoại").fill("customer@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await page.getByRole("button", { name: "Gửi mã xác thực" }).click();
  await page.getByLabel("Mã xác thực 6 số").waitFor();
  await page.getByLabel("Mã xác thực 6 số").fill(sentCodes.get("customer@example.test"));
  await page.getByRole("button", { name: "Xác thực", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
  await page.getByText("Đặt sân thành công", { exact: false }).waitFor();
  assert.equal((await Booking.findOne().lean()).date, future);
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
  await page.goto(`${base}/owner/login`);
  await page.getByLabel("Email hoặc số điện thoại").fill("owner@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([
    page.waitForURL(`${base}/owner/stats`),
    page.getByRole("button", { name: "Đăng nhập", exact: true }).click(),
  ]);
  await page.getByRole("navigation", { name: "Điều hướng quản lý" }).waitFor();
  await page.getByRole("heading", { name: "Thống kê sân" }).waitFor();
  await screenshot(page, "management-dashboard-desktop");
  await page.goto(`${base}/bookings`);
  await page.getByText("Đã hủy", { exact: true }).first().waitFor();
  await context.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "vi-VN",
  });
  const ownerPage = await mobile.newPage();
  ownerPage.on("pageerror", (error) => errors.push(error.message));
  await ownerPage.goto(`${base}/owner/login`, { waitUntil: "domcontentloaded" });
  await ownerPage.getByRole("heading", { name: "Đăng nhập quản lý" }).waitFor();
  await screenshot(ownerPage, "management-login-mobile");
  await ownerPage.getByLabel("Email hoặc số điện thoại").fill("owner@example.test");
  await ownerPage.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([
    ownerPage.waitForURL(`${base}/owner/stats`),
    ownerPage.getByRole("button", { name: "Đăng nhập", exact: true }).click(),
  ]);
  await ownerPage.goto(`${base}/owner/courts`, {
    waitUntil: "domcontentloaded",
  });
  await ownerPage.getByRole("heading", { name: "Quản lý sân" }).waitFor();
  await screenshot(ownerPage, "management-courts-mobile");
  assert.equal(await ownerPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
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

  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "vi-VN" });
  const adminPage = await adminContext.newPage();
  adminPage.on("pageerror", (error) => errors.push(error.message));
  await adminPage.goto(`${base}/owner/login`);
  await adminPage.getByLabel("Email hoặc số điện thoại").fill("admin@example.test");
  await adminPage.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([adminPage.waitForURL(`${base}/admin`), adminPage.getByRole("button", { name: "Đăng nhập", exact: true }).click()]);
  await adminPage.getByRole("heading", { name: "Tổng quan" }).waitFor();
  await screenshot(adminPage, "admin-dashboard-desktop");
  await adminPage.getByRole("link", { name: "Danh sách sân", exact: true }).click();
  await adminPage.getByRole("heading", { name: "Danh sách sân" }).waitFor();
  const courtRow = adminPage.getByRole("row").filter({ hasText: "Sân cầu lông thử" });
  await courtRow.getByRole("button", { name: "Ẩn sân" }).click();
  await adminPage.getByRole("dialog").getByRole("button", { name: "Ẩn sân" }).click();
  await courtRow.getByText("Đã ẩn").waitFor();
  await courtRow.getByRole("button", { name: "Hiện sân" }).click();
  await adminPage.getByRole("dialog").getByRole("button", { name: "Hiện sân" }).click();
  await courtRow.getByText("Đang hiển thị").waitFor();
  await adminPage.getByRole("link", { name: "Tài khoản", exact: true }).click();
  await adminPage.getByText("customer@example.test").waitFor();
  await adminPage.getByRole("button", { name: "Thêm chủ sân" }).click({ timeout: 5000 });
  await screenshot(adminPage, "admin-add-owner-desktop");
  await adminPage.setViewportSize({ width: 390, height: 844 });
  await screenshot(adminPage, "admin-add-owner-mobile");
  assert.equal(await adminPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await adminPage.getByLabel("Họ và tên").fill("Chủ sân mới");
  await adminPage.getByLabel("Email hoặc số điện thoại").fill("created-owner@example.test");
  await adminPage.getByLabel("Mật khẩu ban đầu").fill("password123");
  await adminPage.getByLabel("Nhập lại mật khẩu").fill("khongkhop");
  await adminPage.getByRole("button", { name: "Tạo tài khoản chủ sân" }).click();
  await adminPage.getByRole("alert").getByText("Mật khẩu nhập lại chưa khớp.").waitFor();
  await adminPage.getByLabel("Nhập lại mật khẩu").fill("password123");
  await adminPage.getByRole("button", { name: "Tạo tài khoản chủ sân" }).click();
  await adminPage.getByText("created-owner@example.test").waitFor();
  await adminContext.close();

  const createdOwnerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "vi-VN" });
  const createdOwnerPage = await createdOwnerContext.newPage();
  createdOwnerPage.on("pageerror", (error) => errors.push(error.message));
  await createdOwnerPage.goto(`${base}/owner/login`);
  await createdOwnerPage.getByLabel("Email hoặc số điện thoại").fill("created-owner@example.test");
  await createdOwnerPage.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([createdOwnerPage.waitForURL(`${base}/owner/stats`), createdOwnerPage.getByRole("button", { name: "Đăng nhập", exact: true }).click()]);
  assert.equal(await createdOwnerPage.evaluate(async () => (await fetch("/api/admin/users", { headers: { "X-SanNha-Portal": "management" } })).status), 403);
  await createdOwnerPage.goto(`${base}/owner/courts`);
  await createdOwnerPage.getByRole("heading", { name: "Bạn chưa có sân nào" }).waitFor();
  await createdOwnerContext.close();
  assert.deepEqual(errors, []);
  console.log(
    "Đã kiểm tra: đăng ký, xác thực, đặt/đổi/hủy lịch, chủ sân, admin và giao diện điện thoại.",
  );
} finally {
  if (browser) await browser.close();
  if (vite) await vite.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
}
