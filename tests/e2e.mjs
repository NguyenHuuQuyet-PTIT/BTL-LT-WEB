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
let server, vite, managementVite, browser;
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
  await User.create({ name: "Khách khôi phục", email: "reset-ui@example.test", passwordHash: await bcrypt.hash("password123", 10), role: "customer" });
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
  const base = "http://127.0.0.1:5174";
  const managementBase = "http://localhost:5176";
  process.env.VITE_CUSTOMER_ORIGIN = base;
  process.env.VITE_MANAGEMENT_ORIGIN = managementBase;
  vite = await createViteServer({
    mode: "customer",
    server: {
      port: 5174,
      strictPort: true,
      host: "127.0.0.1",
      proxy: { "/api": { target: `http://127.0.0.1:${server.address().port}`, changeOrigin: false } },
    },
  });
  await vite.listen();
  managementVite = await createViteServer({
    mode: "management",
    server: { port: 5176, strictPort: true, host: "localhost", proxy: { "/api": { target: `http://127.0.0.1:${server.address().port}`, changeOrigin: false } } },
  });
  await managementVite.listen();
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
  assert.equal(await page.getByRole("navigation", { name: "Điều hướng chính" }).getByText("Khu quản lý").count(), 0);
  assert.equal(await page.locator("footer").getByText("Khu quản lý sân").count(), 0);
  assert.equal(await page.getByRole("link", { name: "Vào khu quản lý" }).getAttribute("href"), `${managementBase}/owner/login`);
  await page.getByRole("link", { name: "Vào khu quản lý" }).click();
  assert.equal(new URL(page.url()).origin, managementBase);
  await page.getByRole("heading", { name: "Đăng nhập quản lý" }).waitFor();
  assert.equal(await page.locator(".management-auth-brand").innerText(), "Mân Đàn.FC");
  assert.equal(await page.getByText("Tiếp tục với Google").count(), 0);
  assert.equal(await page.getByRole("link", { name: /Đăng ký/ }).count(), 0);
  await page.getByRole("link", { name: "Quên mật khẩu?" }).click();
  await page.waitForURL(`${managementBase}/owner/forgot-password`);
  await page.getByRole("heading", { name: "Đặt lại mật khẩu quản lý" }).waitFor();
  await page.goto(`${base}/forgot-password?email=old%40example.test&keep=1`);
  await page.waitForURL(`${base}/forgot-password?keep=1`);
  assert.equal(await page.getByLabel("Email đã đăng ký").inputValue(), "");
  await page.goto(`${base}/forgot-password`);
  await page.getByLabel("Email đã đăng ký").fill("owner@example.test");
  await page.getByRole("button", { name: "Gửi mã xác nhận" }).click();
  await page.getByText("Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu.").waitFor();
  await page.waitForTimeout(3200);
  assert.equal(page.url(), `${base}/forgot-password`);
  const managementReset = page.getByRole("link", { name: "Quên mật khẩu quản lý" });
  assert.equal(await managementReset.getAttribute("href"), `${managementBase}/owner/forgot-password`);
  await managementReset.click();
  await page.getByRole("heading", { name: "Đặt lại mật khẩu quản lý" }).waitFor();
  assert.equal(await page.getByLabel("Email tài khoản quản lý").inputValue(), "");
  await page.getByLabel("Email tài khoản quản lý").fill("reset-ui@example.test");
  await page.getByRole("button", { name: "Gửi mã xác nhận" }).click();
  await page.getByText("Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu.").waitFor();
  assert.equal(page.url(), `${managementBase}/owner/forgot-password`);
  assert.equal(await page.getByRole("link", { name: "Quên mật khẩu khách hàng" }).getAttribute("href"), `${base}/forgot-password`);
  await page.goto(`${base}/forgot-password`);
  await page.getByLabel("Email đã đăng ký").fill("reset-ui@example.test");
  await page.getByRole("button", { name: "Gửi mã xác nhận" }).click();
  await page.getByText("Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu.").waitFor();
  for (let attempt = 0; attempt < 250 && !sentCodes.has("reset-ui@example.test"); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const resetUiCode = sentCodes.get("reset-ui@example.test");
  assert.match(resetUiCode, /^\d{6}$/);
  await page.getByRole("group", { name: "Mã xác nhận 6 chữ số" }).locator("input").first().fill(resetUiCode);
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill("recoveredpass123");
  await page.getByLabel("Nhập lại mật khẩu mới").fill("recoveredpass123");
  await page.getByRole("button", { name: "Đặt lại mật khẩu", exact: true }).click();
  await page.getByRole("heading", { name: "Khôi phục thành công" }).waitFor();
  const resetUiUser = await User.findOne({ email: "reset-ui@example.test" }).select("+passwordHash").lean();
  assert.equal(await bcrypt.compare("recoveredpass123", resetUiUser.passwordHash), true);
  await page.goto(`${managementBase}/owner/forgot-password`);
  await page.getByRole("link", { name: "Quay lại đăng nhập quản lý" }).click();
  await page.goto(`${managementBase}/owner/register`);
  await page.getByRole("heading", { name: "Không tìm thấy trang" }).waitFor();
  await page.goto(`${base}/owner/login`);
  await page.getByRole("heading", { name: "Không tìm thấy trang" }).waitFor();
  await page.goto(`${managementBase}/owner/login`);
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
  const cardImage = page.locator(".court-card img").first();
  await page.waitForFunction(() => {
    const image = document.querySelector(".court-card img");
    return image?.complete && image.naturalWidth > 0;
  });
  assert.equal(await cardImage.getAttribute("src"), "/images/court-badminton.webp");
  const imageFallbackPage = await context.newPage();
  await imageFallbackPage.route("**/images/court-badminton.webp", (route) => route.fulfill({ status: 404 }));
  await imageFallbackPage.goto(base, { waitUntil: "domcontentloaded" });
  await imageFallbackPage.locator(".court-card").first().scrollIntoViewIfNeeded();
  await imageFallbackPage.waitForFunction(() => {
    const image = document.querySelector(".court-card img");
    return image?.getAttribute("src") === "/images/court-badminton.jpg" && image.complete && image.naturalWidth > 0;
  });
  await imageFallbackPage.close();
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
  // Today may already be past closing time; the future date is still selectable.
  await page.locator("input[type=date]").waitFor();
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
  const registrationResponse = page.waitForResponse((response) => response.url().endsWith("/api/auth/register") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  const registrationResult = await registrationResponse;
  assert.equal(registrationResult.status(), 201, `Đăng ký khách thất bại: ${await registrationResult.text()}`);
  await page.getByRole("button", { name: "Gửi mã xác thực" }).click();
  await page.getByLabel("Mã xác thực 6 số").waitFor();
  await page.getByLabel("Mã xác thực 6 số").fill(sentCodes.get("customer@example.test"));
  await page.getByRole("button", { name: "Xác thực", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
  await page.getByText("Đặt sân thành công", { exact: false }).waitFor();
  const originalBooking = await Booking.findOne().lean();
  assert.equal(originalBooking.date, future);
  await page.getByText("Đặt lúc:", { exact: false }).first().waitFor();
  assert.equal(await page.getByRole("button", { name: /Đổi giờ/ }).count(), 0);
  await page.getByRole("button", { name: "Hủy lịch", exact: true }).click();
  await page
    .locator("dialog")
    .getByRole("button", { name: "Gửi yêu cầu" })
    .click();
  await page.getByText("Chờ xác nhận hủy", { exact: true }).first().waitFor();
  assert.equal((await Booking.findById(originalBooking._id).lean()).status, "confirmed");
  await page.goto(`${managementBase}/owner/login`);
  await page.getByLabel("Email hoặc số điện thoại").fill("owner@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([
    page.waitForURL(`${managementBase}/owner/stats`),
    page.getByRole("button", { name: "Đăng nhập", exact: true }).click(),
  ]);
  await page.getByRole("navigation", { name: "Điều hướng quản lý" }).waitFor();
  await page.getByRole("heading", { name: "Thống kê sân" }).waitFor();
  await page.getByRole("link", { name: "Tài khoản của tôi" }).click();
  await page.waitForURL(`${managementBase}/owner/account`);
  await page.getByLabel("Họ và tên").fill("Chủ sân thử cập nhật");
  await page.getByLabel("Số điện thoại").fill("0912345678");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await page.getByText("Đã cập nhật thông tin tài khoản.").waitFor();
  await page.goto(`${managementBase}/owner/stats`);
  assert.match(await page.locator(".management-brand").innerText(), /Mân Đàn\.FC/);
  await page.waitForFunction(() => {
    const image = document.querySelector(".management-feature img");
    return image?.complete && image.naturalWidth > 0;
  });
  await screenshot(page, "management-dashboard-desktop");
  await page.getByRole("button", { name: /Thông báo/ }).click();
  const initialNotices = page.getByRole("region", { name: "Thông báo quản lý" });
  await screenshot(page, "notifications-desktop");
  const initialCancellation = initialNotices.locator(".management-notification-item")
    .filter({ hasText: "Yêu cầu hủy lịch" }).filter({ hasText: originalBooking.bookingCode });
  await initialCancellation.click();
  await page.waitForURL(new RegExp(`/owner/bookings\\?booking=${originalBooking._id}`));
  const originalOrder = page.locator(".managed-order").filter({ hasText: originalBooking.bookingCode });
  assert.equal(await originalOrder.getByRole("button", { name: /Đổi giờ/ }).count(), 0);
  await originalOrder.getByRole("button", { name: "Xác nhận hủy" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận hủy" }).click();
  await originalOrder.getByText("Đã hủy", { exact: true }).first().waitFor();
  assert.ok((await Booking.findById(originalBooking._id).lean()).cancelledAt);
  await page.goto(`${managementBase}/owner/stats`);
  await page.getByRole("link", { name: "Quản lý sân của tôi" }).click();
  await page.waitForURL(`${managementBase}/owner/courts`);

  // Customer cancellation updates the owner's report in another tab.
  const testCustomer = await User.findOne({ email: "customer@example.test" }).lean();
  const testCourt = await Court.findOne({ name: "Sân cầu lông thử" }).lean();
  const [paidForReport, unpaidForReport] = await Booking.create([
    { user: testCustomer._id, court: testCourt._id, date: "2035-07-06", startMinute: 360, price: 60000, paymentStatus: "paid", paidAt: new Date("2030-01-01T10:00:00Z"), bookingCode: "MD-ABC001" },
    { user: testCustomer._id, court: testCourt._id, date: "2035-07-06", startMinute: 390, price: 60000, paymentStatus: "unpaid", bookingCode: "MD-ABC002" },
  ]);
  await page.goto(`${base}/bookings`);
  await page.getByText("Đã hủy", { exact: true }).first().waitFor();
  assert.equal(await page.evaluate(async () => (await fetch("/api/owner/courts", { headers: { "X-SanNha-Portal": "management" } })).status), 401);
  const ownerReport = await context.newPage();
  ownerReport.on("pageerror", (error) => errors.push(error.message));
  await ownerReport.goto(`${managementBase}/owner/revenue`);
  const ownerPaid = ownerReport.locator(".rev-kpi-card").nth(0).locator(".rev-kpi-val");
  const ownerEstimated = ownerReport.locator(".rev-kpi-card").nth(1).locator(".rev-kpi-val");
  await ownerEstimated.getByText("120.000 đ", { exact: true }).waitFor();
  assert.equal(await ownerPaid.innerText(), "60.000 đ");
  const ownerActions = await context.newPage();
  ownerActions.on("pageerror", (error) => errors.push(error.message));
  const streamReady = ownerActions.waitForResponse((response) => response.url().includes("/api/management/notifications/stream") && response.status() === 200);
  const noticesLoaded = ownerActions.waitForResponse((response) => response.url().includes("/api/management/notifications?limit=") && response.status() === 200);
  await ownerActions.goto(`${managementBase}/owner/bookings`);
  await Promise.all([streamReady, noticesLoaded]);
  await ownerActions.locator(".management-notification-count").waitFor();
  const unreadBeforeRequest = Number(await ownerActions.locator(".management-notification-count").innerText());
  await page.bringToFront();
  const paidOrder = page.locator(".booking-group-card").filter({ hasText: paidForReport.bookingCode });
  await paidOrder.getByText("Xác nhận thanh toán lúc:", { exact: false }).waitFor();
  await paidOrder.getByRole("button", { name: "Hủy lịch" }).click();
  assert.match(await page.getByRole("dialog").innerText(), /không tự động hoàn tiền/);
  await page.getByRole("dialog").getByRole("button", { name: "Gửi yêu cầu" }).click();
  await paidOrder.getByText("Chờ xác nhận hủy", { exact: true }).waitFor();
  await ownerActions.waitForFunction((expected) => Number(document.querySelector(".management-notification-count")?.textContent) === expected,
    unreadBeforeRequest + 1, { timeout: 3000 });
  await ownerReport.bringToFront();
  assert.equal(await ownerEstimated.innerText(), "120.000 đ");
  await ownerActions.getByRole("button", { name: /Thông báo/ }).click();
  const liveNotice = ownerActions.getByRole("region", { name: "Thông báo quản lý" }).locator(".management-notification-item")
    .filter({ hasText: "Yêu cầu hủy lịch" }).filter({ hasText: paidForReport.bookingCode });
  await liveNotice.click();
  await ownerActions.waitForURL(new RegExp(`/owner/bookings\\?booking=${paidForReport._id}`));
  const paidManagedOrder = ownerActions.locator(".managed-order").filter({ hasText: paidForReport.bookingCode });
  await paidManagedOrder.getByRole("button", { name: "Xác nhận hủy" }).click();
  await ownerActions.getByRole("dialog").getByRole("button", { name: "Xác nhận hủy" }).click();
  await paidManagedOrder.getByText("Đã hủy", { exact: true }).first().waitFor();
  await ownerReport.bringToFront();
  await ownerEstimated.getByText("60.000 đ", { exact: true }).waitFor({ timeout: 3000 });
  assert.equal(await ownerPaid.innerText(), "0 đ");
  await page.bringToFront();
  await paidOrder.getByText("Hủy lúc:", { exact: true }).waitFor({ timeout: 8000 });

  // A new booking on another client must reach the owner without waiting for the polling interval.
  const unreadBeforeBooking = Number(await ownerActions.locator(".management-notification-count").innerText());
  const liveBooking = await page.evaluate(async (courtId) => {
    const response = await fetch("/api/bookings", {
      method: "POST", headers: { "Content-Type": "application/json", "X-SanNha-Portal": "customer" },
      body: JSON.stringify({ courtId, date: "2035-07-09", starts: [600] }),
    });
    return { status: response.status, body: await response.json() };
  }, String(testCourt._id));
  assert.equal(liveBooking.status, 201);
  await ownerActions.waitForFunction((expected) => Number(document.querySelector(".management-notification-count")?.textContent) === expected,
    unreadBeforeBooking + 1, { timeout: 3000 });
  await ownerActions.locator(".management-notification-toast").getByText("Lịch đặt mới", { exact: true }).waitFor({ timeout: 3000 });
  await ownerActions.getByRole("button", { name: /Thông báo/ }).click();
  await ownerActions.getByRole("region", { name: "Thông báo quản lý" }).locator(".management-notification-item")
    .filter({ hasText: "Lịch đặt mới" }).filter({ hasText: liveBooking.body.bookingCode }).click();
  const liveManagedOrder = ownerActions.locator(".managed-order").filter({ hasText: liveBooking.body.bookingCode });
  await liveManagedOrder.waitFor();
  const cancellationStatus = await page.evaluate(async (id) => (await fetch(`/api/bookings/${id}/cancel`, {
    method: "PATCH", headers: { "X-SanNha-Portal": "customer" },
  })).status, liveBooking.body.bookings[0]._id);
  assert.equal(cancellationStatus, 200);
  await liveManagedOrder.getByRole("button", { name: "Xác nhận hủy" }).click({ timeout: 3000 });
  await ownerActions.getByRole("dialog").getByRole("button", { name: "Xác nhận hủy" }).click();
  await liveManagedOrder.getByText("Đã hủy", { exact: true }).first().waitFor();
  await ownerActions.close();
  await ownerReport.bringToFront();

  // A change from another device has no browser event, so the open report must poll.
  await Booking.updateOne({ _id: unpaidForReport._id }, { $set: { status: "cancelled", cancellationRequestedAt: new Date(), cancelledAt: new Date() } });
  await ownerEstimated.getByText("0 đ", { exact: true }).waitFor({ timeout: 8000 });
  await ownerReport.close();

  // Requesting cancellation from a pending checkout keeps the hold until approval.
  const holdUntil = new Date(Date.now() + 30 * 60 * 1000);
  const heldOrder = await Booking.create({
    user: testCustomer._id, court: testCourt._id, date: "2035-07-08", startMinute: 420,
    price: 60000, status: "pending_payment", holdExpiresAt: holdUntil, bookingCode: "MD-ABC004",
  });
  const heldCart = {
    court: { _id: String(testCourt._id), name: testCourt.name, sport: testCourt.sport, address: testCourt.address },
    date: heldOrder.date,
    items: [{ subCourt: "Sân 1", startMinute: 420, price: 60000 }],
  };
  const savedHoldCart = await page.evaluate(async ({ cart, userId }) => {
    const response = await fetch("/api/cart", {
      method: "PUT", headers: { "Content-Type": "application/json", "X-SanNha-Portal": "customer", "X-Cart-User": userId },
      body: JSON.stringify({ courtId: cart.court._id, date: cart.date, items: cart.items }),
    });
    return response.status;
  }, { cart: heldCart, userId: String(testCustomer._id) });
  assert.equal(savedHoldCart, 200);
  await page.goto(`${base}/cart`);
  await page.getByRole("button", { name: "Yêu cầu hủy giữ chỗ" }).click();
  await page.waitForURL(/cancelRequested=1/);
  await page.getByText("Đã gửi yêu cầu hủy", { exact: false }).waitFor();
  const pendingHeldOrder = await Booking.findById(heldOrder._id).lean();
  assert.equal(pendingHeldOrder.status, "pending_payment");
  assert.ok(pendingHeldOrder.cancellationRequestedAt);
  const holdActions = await context.newPage();
  holdActions.on("pageerror", (error) => errors.push(error.message));
  await holdActions.goto(`${managementBase}/owner/bookings`);
  const managedHold = holdActions.locator(".managed-order").filter({ hasText: heldOrder.bookingCode });
  await managedHold.getByRole("button", { name: "Xác nhận hủy" }).click();
  await holdActions.getByRole("dialog").getByRole("button", { name: "Xác nhận hủy" }).click();
  await managedHold.getByText("Đã hủy", { exact: true }).first().waitFor();
  assert.ok((await Booking.findById(heldOrder._id).lean()).cancelledAt);
  await holdActions.close();
  await context.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "vi-VN",
  });
  const ownerPage = await mobile.newPage();
  ownerPage.on("pageerror", (error) => errors.push(error.message));
  await ownerPage.goto(`${managementBase}/owner/login`, { waitUntil: "domcontentloaded" });
  await ownerPage.getByRole("heading", { name: "Đăng nhập quản lý" }).waitFor();
  await screenshot(ownerPage, "management-login-mobile");
  await ownerPage.getByLabel("Email hoặc số điện thoại").fill("owner@example.test");
  await ownerPage.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([
    ownerPage.waitForURL(`${managementBase}/owner/stats`),
    ownerPage.getByRole("button", { name: "Đăng nhập", exact: true }).click(),
  ]);
  await ownerPage.locator(".management-feature img").waitFor();
  await screenshot(ownerPage, "management-dashboard-mobile");
  assert.equal(await ownerPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await ownerPage.getByRole("button", { name: /Thông báo/ }).click();
  await ownerPage.getByRole("region", { name: "Thông báo quản lý" }).waitFor();
  await screenshot(ownerPage, "notifications-mobile");
  assert.equal(await ownerPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await ownerPage.getByRole("button", { name: /Thông báo/ }).click();
  await ownerPage.goto(`${managementBase}/owner/courts`, {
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
    await ownerPage.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link", { name: "Lịch đặt", exact: true }).isVisible(),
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
  await adminPage.goto(`${managementBase}/owner/login`);
  await adminPage.getByLabel("Email hoặc số điện thoại").fill("admin@example.test");
  await adminPage.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([adminPage.waitForURL(`${managementBase}/admin`), adminPage.getByRole("button", { name: "Đăng nhập", exact: true }).click()]);
  await adminPage.getByRole("heading", { name: "Tổng quan" }).waitFor();
  assert.match(await adminPage.locator(".management-brand").innerText(), /Mân Đàn\.FC/);
  await adminPage.waitForFunction(() => {
    const image = document.querySelector(".management-feature img");
    return image?.complete && image.naturalWidth > 0;
  });
  await screenshot(adminPage, "admin-dashboard-desktop");
  await adminPage.getByRole("button", { name: /Thông báo/ }).click();
  const adminNotice = adminPage.getByRole("region", { name: "Thông báo quản lý" }).locator(".management-notification-item")
    .filter({ hasText: "Yêu cầu hủy lịch" }).filter({ hasText: paidForReport.bookingCode });
  await adminNotice.waitFor();
  assert.equal(await adminNotice.locator(".management-notification-dot").count(), 1);
  await adminNotice.click();
  await adminPage.waitForURL(new RegExp(`/admin/bookings\\?booking=${paidForReport._id}`));
  await adminPage.locator(".managed-order").filter({ hasText: paidForReport.bookingCode }).waitFor();

  // A customer request appears in the admin list and its approval refreshes revenue.
  const adminReportBooking = await Booking.create({
    user: testCustomer._id, court: testCourt._id, date: "2035-07-07", startMinute: 360,
    price: 80000, paymentStatus: "paid", bookingCode: "MD-ABC003",
  });
  await adminPage.goto(`${managementBase}/admin/revenue`);
  const adminPaid = adminPage.locator(".rev-kpi-card").nth(0).locator(".rev-kpi-val");
  await adminPaid.getByText("80.000 đ", { exact: true }).waitFor();
  const adminActions = await adminContext.newPage();
  adminActions.on("pageerror", (error) => errors.push(error.message));
  await adminActions.goto(`${managementBase}/admin/bookings`);
  const adminOrder = adminActions.locator(".managed-order").filter({ hasText: adminReportBooking.bookingCode });
  await adminOrder.waitFor();
  assert.equal(await adminOrder.getByRole("button", { name: "Xác nhận hủy" }).count(), 0);
  await adminActions.bringToFront();
  await adminOrder.getByRole("button", { name: /Đổi giờ/ }).click();
  const editDialog = adminActions.getByRole("dialog");
  await editDialog.getByRole("heading", { name: "Đổi khung giờ" }).waitFor();
  await adminActions.setViewportSize({ width: 390, height: 844 });
  const mobileDialog = await editDialog.boundingBox();
  assert.ok(mobileDialog.x >= 0 && mobileDialog.x + mobileDialog.width <= 390, "Hộp đổi giờ phải nằm gọn trên điện thoại");
  await screenshot(adminActions, "admin-change-time-mobile", { fullPage: false });
  await editDialog.locator('select option[value="390"]').waitFor({ state: "attached" });
  await editDialog.locator("select").selectOption("390");
  await editDialog.getByRole("button", { name: "Lưu thay đổi" }).click();
  await editDialog.waitFor({ state: "hidden" });
  await adminOrder.getByText("06:30 – 07:00", { exact: false }).waitFor();
  const editedByAdmin = await Booking.findById(adminReportBooking._id).lean();
  assert.equal(editedByAdmin.startMinute, 390);
  assert.equal(editedByAdmin.price, 80000);
  assert.equal(editedByAdmin.paymentStatus, "paid");
  await adminActions.setViewportSize({ width: 1440, height: 1000 });

  const customerAfterEdit = await browser.newContext({ locale: "vi-VN" });
  const customerPage = await customerAfterEdit.newPage();
  await customerPage.goto(`${base}/login?next=%2Fbookings`);
  await customerPage.getByLabel("Email hoặc số điện thoại").fill("customer@example.test");
  await customerPage.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([customerPage.waitForURL(`${base}/bookings`), customerPage.getByRole("button", { name: "Đăng nhập", exact: true }).click()]);
  const customerEditedOrder = customerPage.locator(".order-card").filter({ hasText: adminReportBooking.bookingCode });
  await customerEditedOrder.getByText("06:30 – 07:00", { exact: false }).waitFor();
  assert.equal(await customerEditedOrder.getByRole("button", { name: /Đổi giờ/ }).count(), 0);
  await customerAfterEdit.close();
  await adminActions.bringToFront();
  await Booking.updateOne({ _id: adminReportBooking._id }, { $set: { cancellationRequestedAt: new Date() } });
  await adminOrder.getByRole("button", { name: "Xác nhận hủy" }).click({ timeout: 12000 });
  await adminActions.getByRole("dialog").getByRole("button", { name: "Xác nhận hủy" }).click();
  await adminOrder.getByText("Đã hủy", { exact: true }).first().waitFor();
  await adminPage.bringToFront();
  await adminPaid.getByText("0 đ", { exact: true }).waitFor({ timeout: 3000 });
  await adminActions.close();
  await adminPage.goto(`${managementBase}/admin`);
  await adminPage.getByRole("heading", { name: "Tổng quan" }).waitFor();
  await adminPage.getByRole("link", { name: "Xem danh sách sân" }).click();
  await adminPage.getByRole("heading", { name: "Danh sách sân" }).waitFor();
  const courtRow = adminPage.getByRole("row").filter({ hasText: "Sân cầu lông thử" });
  await courtRow.getByRole("button", { name: "Ẩn sân" }).click();
  await adminPage.getByRole("dialog").getByRole("button", { name: "Ẩn sân" }).click();
  await courtRow.getByText("Đã ẩn").waitFor();
  await adminPage.goto(`${managementBase}/admin/revenue`);
  const hiddenCourtOption = adminPage.getByLabel("Lọc theo sân").locator(`option[value="${testCourt._id}"]`);
  await hiddenCourtOption.waitFor({ state: "attached" });
  assert.match(await hiddenCourtOption.textContent(), /đã ẩn/);
  await adminPage.goto(`${managementBase}/admin/courts`);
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

  // Admin assigns an existing court to the new manager through the management portal.
  const newManager = await User.findOne({ email: "created-owner@example.test" }).lean();
  const adminAccount = await User.findOne({ email: "admin@example.test" }).lean();
  const assignedCourt = await Court.create({
    owner: adminAccount._id, name: "Sân được giao", sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy",
    address: "Đường phân quyền", pricePerHour: 120000, openMinute: 360, closeMinute: 1320,
  });
  await adminPage.setViewportSize({ width: 1440, height: 1000 });
  await adminPage.goto(`${managementBase}/admin/courts`);
  const assignedCourtRow = adminPage.getByRole("row").filter({ hasText: "Sân được giao" });
  await assignedCourtRow.getByRole("button", { name: "Giao quản lý" }).click();
  const assignmentDialog = adminPage.getByRole("dialog", { name: "Giao quyền quản lý sân" });
  await assignmentDialog.getByLabel("Tài khoản quản lý").selectOption(String(newManager._id));
  await adminPage.setViewportSize({ width: 390, height: 844 });
  assert.equal(await adminPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await assignmentDialog.getByRole("button", { name: "Giao sân" }).click();
  await assignedCourtRow.getByText("Chủ sân mới").waitFor();
  assert.equal(String((await Court.findById(assignedCourt._id).lean()).owner), String(newManager._id));
  await adminPage.goto(`${managementBase}/admin/users`);

  // Admin can remove a manager and choose who receives the courts.
  await adminPage.getByRole("button", { name: "Thêm chủ sân" }).click();
  await adminPage.getByLabel("Họ và tên").fill("Chủ sân cần xóa");
  await adminPage.getByLabel("Email hoặc số điện thoại").fill("remove-owner@example.test");
  await adminPage.getByLabel("Mật khẩu ban đầu").fill("password123");
  await adminPage.getByLabel("Nhập lại mật khẩu").fill("password123");
  await adminPage.getByRole("button", { name: "Tạo tài khoản chủ sân" }).click();
  await adminPage.getByText("remove-owner@example.test").waitFor();
  const removedOwner = await User.findOne({ email: "remove-owner@example.test" }).lean();
  const transferredCourt = await Court.create({
    owner: removedOwner._id, name: "Sân cần bàn giao", sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy",
    address: "Đường kiểm thử", pricePerHour: 120000, openMinute: 360, closeMinute: 1320,
  });
  await adminPage.setViewportSize({ width: 1440, height: 1000 });
  await adminPage.reload();
  const removableRow = adminPage.getByRole("row").filter({ hasText: "remove-owner@example.test" });
  await removableRow.getByRole("button", { name: "Xóa tài khoản" }).click();
  const deleteDialog = adminPage.getByRole("dialog", { name: "Xóa tài khoản chủ sân?" });
  await deleteDialog.getByText("1 sân", { exact: true }).waitFor();
  await deleteDialog.getByLabel("Chuyển sân cho").locator(`option[value="${owner._id}"]`).waitFor({ state: "attached" });
  await deleteDialog.getByLabel("Chuyển sân cho").selectOption(String(owner._id));
  await screenshot(adminPage, "admin-delete-owner-desktop");
  await adminPage.setViewportSize({ width: 390, height: 844 });
  await screenshot(adminPage, "admin-delete-owner-mobile");
  assert.equal(await adminPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await deleteDialog.getByRole("button", { name: "Xóa tài khoản" }).click();
  await adminPage.getByRole("status").getByText(/Đã xóa tài khoản Chủ sân cần xóa/).waitFor();
  assert.equal(String((await Court.findById(transferredCourt._id).lean()).owner), String(owner._id));
  assert.equal((await User.findById(removedOwner._id).lean()).name, "Tài khoản đã xóa");
  assert.equal(await adminPage.getByRole("row").filter({ hasText: "admin@example.test" }).getByRole("button", { name: "Xóa tài khoản" }).count(), 0);
  assert.equal(await adminPage.getByRole("row").filter({ hasText: "customer@example.test" }).getByRole("button", { name: "Xóa tài khoản" }).count(), 0);
  await adminContext.close();

  const createdOwnerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "vi-VN" });
  const createdOwnerPage = await createdOwnerContext.newPage();
  createdOwnerPage.on("pageerror", (error) => errors.push(error.message));
  await createdOwnerPage.goto(`${managementBase}/owner/login`);
  await createdOwnerPage.getByLabel("Email hoặc số điện thoại").fill("created-owner@example.test");
  await createdOwnerPage.getByLabel("Mật khẩu", { exact: true }).fill("password123");
  await Promise.all([createdOwnerPage.waitForURL(`${managementBase}/owner/stats`), createdOwnerPage.getByRole("button", { name: "Đăng nhập", exact: true }).click()]);
  assert.equal(await createdOwnerPage.evaluate(async () => (await fetch("/api/admin/users", { headers: { "X-SanNha-Portal": "management" } })).status), 403);
  await createdOwnerPage.goto(`${managementBase}/owner/courts`);
  await createdOwnerPage.getByText("Sân được giao").waitFor();
  assert.equal(await createdOwnerPage.getByText("Sân cầu lông thử").count(), 0);
  await createdOwnerContext.close();
  assert.deepEqual(errors, []);
  console.log(
    "Đã kiểm tra: đăng ký, xác thực, đặt/đổi/hủy lịch, chủ sân, admin và giao diện điện thoại.",
  );
} finally {
  if (browser) await browser.close();
  if (vite) await vite.close();
  if (managementVite) await managementVite.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
}
