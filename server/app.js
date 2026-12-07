import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import path from "node:path";
import { existsSync } from "node:fs";
import { authRouter } from "./routes/auth.js";
import { courtsRouter } from "./routes/courts.js";
import { bookingsRouter } from "./routes/bookings.js";
import { ownerRouter } from "./routes/owner.js";
import { adminRouter } from "./routes/admin.js";
import { googleRouter } from "./routes/google.js";
import { paymentsRouter } from "./routes/payments.js";
import { notificationsRouter } from "./routes/notifications.js";
import { cartRouter } from "./routes/cart.js";
import { createAssistantRouter } from "./routes/assistant.js";
import { managementAssistantRouter } from "./routes/management-assistant.js";
import { createWeatherRouter } from "./routes/weather.js";
import { tournamentsRouter } from "./routes/tournaments.js";
import { communityRouter } from "./routes/community.js";

export function createApp({ sendVerificationEmail, sendPasswordResetEmail, sendGoogleConfirmationEmail, sendVerificationSms, checkVerificationSms, googleAuthClient } = {}) {
  const app = express();
  if (sendVerificationEmail) app.locals.sendVerificationEmail = sendVerificationEmail;
  if (sendPasswordResetEmail) app.locals.sendPasswordResetEmail = sendPasswordResetEmail;
  if (sendGoogleConfirmationEmail) app.locals.sendGoogleConfirmationEmail = sendGoogleConfirmationEmail;
  if (sendVerificationSms) app.locals.sendVerificationSms = sendVerificationSms;
  if (checkVerificationSms) app.locals.checkVerificationSms = checkVerificationSms;
  if (googleAuthClient) app.locals.googleAuthClient = googleAuthClient;
  app.disable("x-powered-by");
  if (process.env.VERCEL) app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    const isProd = process.env.NODE_ENV === "production";
    const headers = {
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(self)",
      "Content-Security-Policy": [
        "default-src 'self'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        "form-action 'self'",
        "object-src 'none'",
        "img-src 'self' data: https:",
        "font-src 'self' https://fonts.gstatic.com",
        `style-src 'self' https://fonts.googleapis.com${isProd ? "" : " 'unsafe-inline'"}`,
        `script-src 'self'${isProd ? "" : " 'unsafe-inline'"}`,
        `connect-src 'self' https://api.bigdatacloud.net${isProd ? "" : " ws: wss:"}`,
      ].join("; "),
    };
    if (isProd) {
      headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
    }
    res.set(headers);
    next();
  });
  app.use((req, res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.path !== "/api/payments/webhook") {
      const origin = req.get("Origin");
      if (req.get("Sec-Fetch-Site") === "cross-site" ||
        (origin && origin !== `${req.protocol}://${req.get("Host")}`))
        return res.status(403).json({ message: "Yêu cầu không hợp lệ." });
    }
    next();
  });
  const smallJson = express.json({ limit: "20kb" });
  // Chat accepts up to nine 1,200-character messages, including JSON escapes.
  const chatJson = express.json({ limit: "70kb" });
  const uploadJson = express.json({ limit: "3mb" });
  app.use((req, res, next) => {
    if (req.path === "/api/courts/upload") return uploadJson(req, res, next);
    if (/^\/api\/(?:management\/)?assistant\/chat\/?$/i.test(req.path)) return chatJson(req, res, next);
    return smallJson(req, res, next);
  });
  app.use(cookieParser());
  // Account, booking and management responses may contain private user data.
  app.use(["/api/auth", "/api/bookings", "/api/owner", "/api/admin", "/api/management"], (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/api/health", async (_req, res) => {
    let ok = false;
    try {
      // A suspended serverless instance can have an outdated heartbeat.
      const reply = await mongoose.connection.db?.command({ ping: 1 }, { timeoutMS: 3000 });
      ok = reply?.ok === 1;
    } catch { /* Report unavailable if MongoDB does not answer. */ }
    res.set("Cache-Control", "no-store").json({ ok });
  });
  app.use("/api/auth", authRouter);
  app.use("/api/auth", googleRouter);
  app.use("/api/courts", courtsRouter);
  app.use("/api/weather", createWeatherRouter());
  app.use("/api/tournaments", tournamentsRouter);
  app.use("/api/community", communityRouter);
  app.use("/api/bookings", bookingsRouter);
  app.use("/api/cart", cartRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/management/notifications", notificationsRouter);
  app.use("/api/management/assistant", managementAssistantRouter);
  app.use("/api/assistant", createAssistantRouter());
  app.use("/api/owner", ownerRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api", (_req, res) =>
    res.status(404).json({ message: "Không tìm thấy API." }),
  );

  const dist = path.resolve("dist");
  if (existsSync(path.join(dist, "index.html"))) {
    app.use(express.static(dist));
    app.get(/.*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
  }

  app.use((error, _req, res, _next) => {
    if (error.code === 11000) {
      const message = error.keyPattern?.email
        ? "Email này đã được đăng ký."
        : error.keyPattern?.phoneLogin ? "Số điện thoại này đã được đăng ký."
        : error.keyPattern?.court && error.keyPattern?.user ? "Bạn đã đánh giá sân này rồi."
        : "Một hoặc nhiều khung giờ vừa được đặt. Vui lòng chọn lại.";
      return res.status(409).json({ message });
    }
    if (error.name === "ValidationError" || error.name === "CastError")
      return res.status(400).json({ message: "Dữ liệu nhập không hợp lệ." });
    if (error.name === "DocumentNotFoundError")
      return res.status(401).json({ message: "Tài khoản không còn hoạt động. Vui lòng đăng nhập lại." });
    if (error.type === "entity.parse.failed")
      return res.status(400).json({ message: "Dữ liệu gửi lên không hợp lệ." });
    const status =
      error.status && error.status >= 400 && error.status < 600
        ? error.status
        : 500;
    if (status === 500) console.error("Lỗi máy chủ:", error.message);
    res
      .status(status)
      .json({
        message:
          status === 500
            ? "Đã có lỗi xảy ra. Vui lòng thử lại."
            : error.message,
        ...(error.code && typeof error.code === "string" ? { code: error.code } : {}),
      });
  });
  return app;
}
