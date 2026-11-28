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
import { Booking, migrateBookingIndexes } from "../server/models/Booking.js";
import { Review } from "../server/models/Review.js";

process.env.JWT_SECRET = "e2e-only-secret-never-used-for-a-real-deployment";
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
let server, vite, browser;
try {
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), migrateBookingIndexes(), Review.init()]);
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
  page.on("console", (message) => {
    if (message.type() === "error" && /webgl|shader/i.test(message.text())) errors.push(message.text());
  });
  const screenshot = async (target, name, { fullPage = true } = {}) => {
    if (!process.env.QA_SCREENSHOTS) return;
    const directory = path.join(process.env.TEMP || process.env.TMP || ".qa", "san-nha-qa");
    mkdirSync(directory, { recursive: true });
    await target.screenshot({ path: path.join(directory, `${name}.png`), fullPage, animations: "disabled" });
  };
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Chào mừng trở lại" }).waitFor();
  assert.equal(await page.title(), "Mân Đàn.FC — Đặt sân thể thao");
  assert.equal(await page.locator(".brand").innerText(), "Mân Đàn.FC");
  await page.getByText("Đăng nhập để tiếp tục đặt sân cùng Mân Đàn.FC.").waitFor();
  await screenshot(page, "customer-login-desktop");
  await page.goto(`${base}/owner/login`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Đăng nhập quản lý" }).waitFor();
  assert.equal(await page.locator(".management-auth-brand").innerText(), "Mân Đàn.FC");
  await screenshot(page, "management-login-desktop");
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.locator(".court-card").first().waitFor();
  assert.equal(await page.locator(".footer-brand").innerText(), "Mân Đàn.FC");
  const introLayout = await page.evaluate(() => ({
    hero: document.querySelector(".hero").getBoundingClientRect().bottom,
    search: document.querySelector(".search-container").getBoundingClientRect().top,
    catalog: document.querySelector("#danh-sach-san").getBoundingClientRect().top,
    viewport: window.innerHeight,
  }));
  assert.ok(introLayout.hero >= introLayout.viewport - 2, "Màn giới thiệu cần phủ hết vùng nhìn ban đầu");
  assert.ok(introLayout.search >= introLayout.viewport - 2, "Phần tìm sân phải nằm bên dưới màn giới thiệu");
  assert.ok(introLayout.catalog > introLayout.search, "Danh sách sân phải theo sau phần tìm kiếm");
  assert.equal(await page.locator(".hero-scene").getAttribute("aria-hidden"), "true");
  assert.equal(await page.locator(".hero").getByRole("link", { name: "Khám phá sân" }).count(), 0);
  await page.locator(".hero-scene canvas").waitFor({ state: "attached" });
  await page.waitForFunction(() => {
    const video = document.querySelector(".waterfall-video");
    const canvas = document.querySelector(".hero-scene canvas");
    return video && !video.paused && video.currentTime > 0.5 && canvas?.style.opacity === "1";
  });
  const sceneBounds = await page.locator(".hero-scene canvas").boundingBox();
  assert.ok(sceneBounds.width > 0 && sceneBounds.height > 0, "Cảnh 3D phải được vẽ với kích thước hợp lệ");
  await page.locator(".waterfall-video").evaluate((video) => { video.currentTime = video.duration - 0.7; });
  await page.waitForFunction(() => {
    const video = document.querySelector(".waterfall-video");
    return !video.paused && video.currentTime < 0.8;
  }, null, { timeout: 5000 });
  const loopStart = await page.locator(".waterfall-video").evaluate((video) => video.currentTime);
  await page.waitForTimeout(400);
  assert.ok(await page.locator(".waterfall-video").evaluate((video) => video.currentTime) > loopStart + 0.2, "Video phải tiếp tục chạy sau điểm nối");
  await screenshot(page, "home-desktop");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.evaluate(() => {
    const intro = document.querySelector(".hero-wrap");
    const distance = intro.offsetHeight - intro.firstElementChild.offsetHeight;
    window.scrollTo({ top: intro.offsetTop + distance / 2, behavior: "instant" });
  });
  await page.waitForFunction(() => Number.parseFloat(getComputedStyle(document.querySelector(".hero-wrap")).getPropertyValue("--intro-progress")) > 0.2);
  const stickyIntro = await page.evaluate(() => ({
    top: document.querySelector(".hero").getBoundingClientRect().top,
    scale: new DOMMatrixReadOnly(getComputedStyle(document.querySelector(".hero-scene")).transform).a,
  }));
  assert.ok(Math.abs(stickyIntro.top) < 3, "Cảnh thác cần giữ nguyên trên màn hình khi cuộn qua phần giới thiệu");
  assert.ok(stickyIntro.scale > 1.01, "Cảnh cần phóng nhẹ khi cuộn");
  await screenshot(page, "home-scroll-mid", { fullPage: false });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForFunction(() => Number.parseFloat(getComputedStyle(document.querySelector(".hero-wrap")).getPropertyValue("--intro-progress")) < 0.05);
  await page.getByRole("link", { name: /Bỏ qua/ }).click();
  assert.equal(new URL(page.url()).hash, "#tim-san");
  await page.waitForFunction(() => document.querySelector(".search-container").getBoundingClientRect().top < window.innerHeight);
  await page.locator(".court-card").first().scrollIntoViewIfNeeded();
  await page.locator(".court-card.is-revealed").first().waitFor();
  await screenshot(page, "home-discovery", { fullPage: false });
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.id = "test-scroll-spacer";
    spacer.style.height = "100vh";
    document.body.append(spacer);
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
  });
  await page.waitForFunction(() => document.querySelector(".waterfall-video").paused);
  await page.evaluate(() => document.getElementById("test-scroll-spacer").remove());
  await page.getByRole("button", { name: "Tennis", exact: true }).click();
  await page.getByText("Chưa tìm thấy sân phù hợp").waitFor();
  await page.getByRole("button", { name: "Tất cả", exact: true }).click();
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
  assert.match(await page.locator(".management-brand").innerText(), /Mân Đàn\.FC/);
  await page.waitForFunction(() => {
    const image = document.querySelector(".management-feature img");
    return image?.complete && image.naturalWidth > 0;
  });
  await screenshot(page, "management-dashboard-desktop");
  await page.getByRole("link", { name: "Quản lý sân của tôi" }).click();
  await page.waitForURL(`${base}/owner/courts`);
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
  await ownerPage.locator(".management-feature img").waitFor();
  await screenshot(ownerPage, "management-dashboard-mobile");
  assert.equal(await ownerPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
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
  await ownerPage.locator(".hero-scene canvas").waitFor({ state: "attached" });
  await ownerPage.waitForFunction(() => document.querySelector(".hero-scene canvas")?.style.opacity === "1");
  const mobileIntro = await ownerPage.evaluate(() => ({
    hero: document.querySelector(".hero").getBoundingClientRect().bottom,
    search: document.querySelector(".search-container").getBoundingClientRect().top,
    viewport: window.innerHeight,
  }));
  assert.ok(mobileIntro.hero >= mobileIntro.viewport - 2, "Màn giới thiệu trên điện thoại cần phủ hết vùng nhìn");
  assert.ok(mobileIntro.search >= mobileIntro.viewport - 2, "Phần tìm sân trên điện thoại nằm bên dưới màn giới thiệu");
  await screenshot(ownerPage, "home-mobile");
  await ownerPage.locator(".court-card").first().scrollIntoViewIfNeeded();
  await ownerPage.locator(".court-card.is-revealed").first().waitFor();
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

  const reducedMotion = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "vi-VN", reducedMotion: "reduce" });
  const reducedPage = await reducedMotion.newPage();
  reducedPage.on("pageerror", (error) => errors.push(error.message));
  await reducedPage.goto(base, { waitUntil: "domcontentloaded" });
  const reducedCanvas = reducedPage.locator(".hero-scene canvas");
  await reducedCanvas.waitFor({ state: "attached" });
  assert.equal(await reducedPage.locator(".waterfall-video").getAttribute("src"), null);
  assert.equal(await reducedPage.locator(".waterfall-video").evaluate((video) => video.paused), true);
  const firstFrame = await reducedCanvas.screenshot({ animations: "disabled" });
  await reducedPage.waitForTimeout(400);
  const secondFrame = await reducedCanvas.screenshot({ animations: "disabled" });
  assert.deepEqual(firstFrame, secondFrame, "Cảnh 3D cần đứng yên khi ưu tiên giảm chuyển động");
  await reducedPage.getByRole("link", { name: /Bỏ qua/ }).click();
  assert.equal(new URL(reducedPage.url()).hash, "#tim-san");
  await reducedPage.locator(".search-container input").first().waitFor();
  await reducedPage.locator(".court-card").first().scrollIntoViewIfNeeded();
  assert.equal(await reducedPage.locator(".court-card").first().isVisible(), true);
  await reducedMotion.close();

  const fallbackContext = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "vi-VN" });
  await fallbackContext.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith("webgl") ? null : original.call(this, type, ...args);
    };
  });
  const fallbackPage = await fallbackContext.newPage();
  fallbackPage.on("pageerror", (error) => errors.push(error.message));
  await fallbackPage.goto(base, { waitUntil: "domcontentloaded" });
  await fallbackPage.waitForFunction(() => {
    const video = document.querySelector(".waterfall-video");
    return video && !video.paused && video.currentTime > 0.5;
  });
  await fallbackPage.getByRole("link", { name: /Bỏ qua/ }).click();
  await fallbackPage.locator(".search-container input").first().waitFor();
  await fallbackContext.close();

  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "vi-VN" });
  const adminPage = await adminContext.newPage();
  adminPage.on("pageerror", (error) => errors.push(error.message));
  await adminPage.goto(`${base}/owner/login`);
  await adminPage.getByLabel("Email hoặc số điện thoại").fill("admin@example.test");
  await adminPage.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([adminPage.waitForURL(`${base}/admin`), adminPage.getByRole("button", { name: "Đăng nhập", exact: true }).click()]);
  await adminPage.getByRole("heading", { name: "Tổng quan" }).waitFor();
  assert.match(await adminPage.locator(".management-brand").innerText(), /Mân Đàn\.FC/);
  await adminPage.waitForFunction(() => {
    const image = document.querySelector(".management-feature img");
    return image?.complete && image.naturalWidth > 0;
  });
  await screenshot(adminPage, "admin-dashboard-desktop");
  await adminPage.getByRole("link", { name: "Xem danh sách sân" }).click();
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
