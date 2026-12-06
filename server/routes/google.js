import crypto from "node:crypto";
import mongoose from "mongoose";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { User } from "../models/User.js";
import { GoogleAuthChallenge } from "../models/GoogleAuthChallenge.js";
import { resolveAuthUser } from "../middleware/auth.js";
import { signIn } from "./auth.js";
import { httpError } from "../lib/http.js";
import { sendGoogleConfirmationEmail } from "../lib/verification.js";

export const googleRouter = Router();
const cookieName = "google_login_state";
const attemptPrefix = `${cookieName}_`;
const flowCookieName = "google_confirmation_flow";
const cookieOptions = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 10 * 60 * 1000 };
const attemptCookieOptions = { ...cookieOptions, path: "/api/auth/google" };
const flowCookieOptions = { ...cookieOptions, path: "/api/auth/google", maxAge: 15 * 60 * 1000 };
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const invalidLink = "Liên kết xác nhận không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại bằng Google.";
const conflictMessage = "Không thể tự động liên kết tài khoản này. Vui lòng liên hệ hỗ trợ.";
const configured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI);
let cachedOAuth;
function client(req) {
  if (req.app.locals.googleAuthClient) return req.app.locals.googleAuthClient;
  const settings = [process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.GOOGLE_REDIRECT_URI];
  if (!cachedOAuth || settings.some((value, index) => value !== cachedOAuth.settings[index])) {
    cachedOAuth = { settings, oauth: new OAuth2Client(...settings) };
  }
  return cachedOAuth.oauth;
}
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const clearFlow = (res) => res.clearCookie(flowCookieName, { ...flowCookieOptions, maxAge: undefined });
const flowHash = (req) => tokenPattern.test(req.cookies?.[flowCookieName] || "") ? hash(req.cookies[flowCookieName]) : "";
const callbackLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 25, standardHeaders: "draft-8", legacyHeaders: false,
  message: { message: "Bạn thử quá nhiều lần, vui lòng chờ và thử lại." } });
const confirmationLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: "draft-8", legacyHeaders: false,
  message: { message: "Bạn thử quá nhiều lần, vui lòng chờ và thử lại." } });

function confirmationLink(token) {
  const url = new URL(process.env.GOOGLE_REDIRECT_URI);
  const localHttp = process.env.NODE_ENV !== "production" && url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
  if ((!localHttp && url.protocol !== "https:") || url.username || url.password) throw new Error("Invalid Google redirect origin");
  url.pathname = "/google/verify";
  url.search = "";
  url.hash = `token=${token}`;
  return url.href;
}

function destinationFor(user, portal, next) {
  const fallback = portal === "management" ? (user.role === "admin" ? "/admin" : "/owner/stats") : "/";
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.includes("\\") || /[\u0000-\u001f\u007f]/.test(next)) return fallback;
  const url = new URL(next, "http://san-nha.local");
  const permitted = portal === "management" ? (user.role === "admin" ? /^\/admin(?:\/|$)/.test(url.pathname) : /^\/owner(?:\/|$)/.test(url.pathname)) : !/^\/(owner|admin)(?:\/|$)/.test(url.pathname);
  return url.origin === "http://san-nha.local" && permitted ? `${url.pathname}${url.search}${url.hash}` : fallback;
}

googleRouter.get("/config", (req, res) => res.json({
  googleEnabled: configured(),
  emailEnabled: Boolean(req.app.locals.sendVerificationEmail || (process.env.SMTP_USER && process.env.SMTP_PASSWORD)),
  smsEnabled: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID),
}));

googleRouter.get("/google/start", (req, res) => {
  if (req.query.portal === "management") throw httpError(403, "Khu quản lý chỉ hỗ trợ đăng nhập bằng mật khẩu.");
  if (!configured() || !process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
    throw httpError(503, "Đăng nhập Google chưa được cấu hình.");
  const next = typeof req.query.next === "string" && req.query.next.length <= 1000 ? req.query.next : "";
  if (process.env.NODE_ENV === "production") {
    const canonical = new URL("/api/auth/google/start", process.env.GOOGLE_REDIRECT_URI);
    if (canonical.protocol !== "https:" || canonical.username || canonical.password)
      throw httpError(503, "Đăng nhập Google chưa được cấu hình.");
    if (req.get("host")?.toLowerCase() !== canonical.host) {
      canonical.searchParams.set("portal", "customer");
      if (next) canonical.searchParams.set("next", next);
      return res.redirect(canonical.href);
    }
  }
  const state = crypto.randomBytes(32).toString("base64url");
  const codeVerifier = crypto.randomBytes(48).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  const existingAttempts = Object.keys(req.cookies || {}).filter((name) => name.startsWith(attemptPrefix) && tokenPattern.test(name.slice(attemptPrefix.length)));
  for (const name of existingAttempts.slice(3)) res.clearCookie(name, { ...attemptCookieOptions, maxAge: undefined });
  res.cookie(`${attemptPrefix}${state}`, jwt.sign({ state, portal: "customer", next, codeVerifier }, process.env.JWT_SECRET,
    { expiresIn: "10m", algorithm: "HS256" }), attemptCookieOptions);
  res.redirect(client(req).generateAuthUrl({ scope: ["openid", "email", "profile"], state, code_challenge: codeChallenge, code_challenge_method: "S256", prompt: "select_account" }));
});

googleRouter.get("/google/callback", callbackLimit, async (req, res) => {
  const fail = (reason) => res.redirect(`/login?google_error=${reason}`);
  try {
    if (!configured()) return fail("unavailable");
    const { state, code } = req.query;
    if (typeof state !== "string" || !tokenPattern.test(state)) return fail("state");
    const attemptName = `${attemptPrefix}${state}`;
    const legacy = !req.cookies?.[attemptName];
    let stateData;
    try {
      stateData = jwt.verify(req.cookies?.[legacy ? cookieName : attemptName] || "", process.env.JWT_SECRET, { algorithms: ["HS256"] });
    } catch { return fail("state"); }
    if (stateData.portal === "management") return fail("management");
    if (stateData.portal !== "customer" || typeof stateData.state !== "string") return fail("state");
    const expected = Buffer.from(stateData.state);
    const actual = Buffer.from(state);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return fail("state");
    res.clearCookie(legacy ? cookieName : attemptName, { ...(legacy ? cookieOptions : attemptCookieOptions), maxAge: undefined });
    if (typeof code !== "string" || !code) return fail("cancelled");
    const oauth = client(req);
    const [{ tokens }] = await Promise.all([
      oauth.getToken({ code, codeVerifier: stateData.codeVerifier, redirect_uri: process.env.GOOGLE_REDIRECT_URI }),
      // The public signing keys can be fetched during the authorization-code exchange.
      oauth.getFederatedSignonCerts?.().catch(() => undefined),
    ]);
    const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID });
    const identity = ticket.getPayload();
    const email = typeof identity?.email === "string" ? identity.email.trim().toLowerCase() : "";
    if (typeof identity?.sub !== "string" || !identity.sub || identity.sub.length > 255 || !email ||
        email.length > 254 || !emailPattern.test(email) || identity.email_verified !== true) return fail("identity");

    const googleUser = await User.findOne({ googleId: identity.sub, deletedAt: null }).select("email emailVerified role sessionVersion");
    if (googleUser?.emailVerified) {
      clearFlow(res);
      signIn(res, googleUser, "customer");
      return res.redirect(destinationFor(googleUser, "customer", stateData.next));
    }
    if (googleUser && googleUser.email !== email) return fail("identity");
    const emailUser = googleUser || await User.findOne({ email, deletedAt: null }).select("googleId").lean();
    if (emailUser?.googleId && emailUser.googleId !== identity.sub) return fail("existing");

    const now = new Date();
    const recentCutoff = new Date(now.getTime() - 60_000);
    const token = crypto.randomBytes(32).toString("base64url");
    const browserToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hash(token);
    const name = typeof identity.name === "string" && identity.name.trim().length >= 2 ? identity.name.trim().slice(0, 80) : "Người chơi";
    try {
      await GoogleAuthChallenge.updateOne({ googleId: identity.sub,
        $or: [{ expiresAt: { $lte: now } }, { updatedAt: { $lte: recentCutoff } }],
      }, { $set: { googleId: identity.sub, email, name, tokenHash, browserHash: hash(browserToken),
        expiresAt: new Date(now.getTime() + flowCookieOptions.maxAge), confirmedAt: null, finishedAt: null, user: null },
      }, { upsert: true, runValidators: true });
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.googleId) throw error;
      const recent = await GoogleAuthChallenge.findOne({ googleId: identity.sub, email, confirmedAt: null,
        expiresAt: { $gt: now } }).select("browserHash").lean();
      return recent && recent.browserHash === flowHash(req) ? res.redirect("/google/pending") : fail("email_rate");
    }
    try {
      await (req.app.locals.sendGoogleConfirmationEmail || sendGoogleConfirmationEmail)(email, confirmationLink(token));
    } catch {
      await GoogleAuthChallenge.deleteOne({ googleId: identity.sub, tokenHash });
      return fail("email_unavailable");
    }
    res.cookie(flowCookieName, browserToken, flowCookieOptions);
    return res.redirect("/google/pending");
  } catch {
    return fail("unavailable");
  }
});

async function linkChallenge(tokenHash, sameBrowser, authenticatedUser) {
  const session = await mongoose.startSession();
  let linkedUser;
  try {
    await session.withTransaction(async () => {
      const challenge = await GoogleAuthChallenge.findOne({ tokenHash, confirmedAt: null, expiresAt: { $gt: new Date() } }).session(session);
      if (!challenge) throw httpError(400, invalidLink);
      let user = await User.findOne({ googleId: challenge.googleId, deletedAt: null }).session(session);
      if (user) {
        if (!user.emailVerified && user.email !== challenge.email) throw httpError(409, conflictMessage);
        user.emailVerified = true;
        await user.save({ session });
      } else {
        user = await User.findOne({ email: challenge.email, deletedAt: null }).session(session);
        if (user?.googleId && user.googleId !== challenge.googleId) throw httpError(409, conflictMessage);
        if (user) {
          const sameAccount = sameBrowser && String(authenticatedUser?._id || "") === String(user._id) &&
            (authenticatedUser?.sessionVersion ?? 0) === (user.sessionVersion ?? 0);
          if (!user.emailVerified && !sameAccount && (user.phoneVerified || user.role !== "customer")) throw httpError(409, conflictMessage);
          const update = { $set: { googleId: challenge.googleId, emailVerified: true } };
          if (!user.emailVerified && !sameAccount) {
            update.$set.phone = "";
            update.$set.phoneVerified = false;
            update.$unset = { passwordHash: 1, phoneLogin: 1, verification: 1, passwordReset: 1, cartDraft: 1, cartDrafts: 1 };
            update.$inc = { sessionVersion: 1 };
          }
          user = await User.findOneAndUpdate({ _id: user._id, deletedAt: null }, update, { new: true, session });
          if (!user) throw httpError(400, invalidLink);
        } else {
          [user] = await User.create([{ name: challenge.name, email: challenge.email, googleId: challenge.googleId, emailVerified: true, role: "customer" }], { session });
        }
      }
      challenge.confirmedAt = new Date();
      challenge.finishedAt = sameBrowser ? challenge.confirmedAt : null;
      challenge.user = user._id;
      await challenge.save({ session });
      linkedUser = user;
    });
    return linkedUser;
  } finally {
    await session.endSession();
  }
}

googleRouter.post("/google/confirm", confirmationLimit, async (req, res) => {
  const { token, confirmOtherBrowser } = req.body || {};
  if (typeof token !== "string" || !tokenPattern.test(token) || (confirmOtherBrowser !== undefined && typeof confirmOtherBrowser !== "boolean")) throw httpError(400, invalidLink);
  const tokenHash = hash(token);
  const challenge = await GoogleAuthChallenge.findOne({ tokenHash, confirmedAt: null, expiresAt: { $gt: new Date() } }).lean();
  if (!challenge) throw httpError(400, invalidLink);
  const browser = flowHash(req);
  const sameBrowser = Boolean(browser && browser === challenge.browserHash);
  res.set("Cache-Control", "no-store");
  if (!sameBrowser && confirmOtherBrowser !== true) return res.json({ status: "confirmation_required" });
  const current = sameBrowser ? await resolveAuthUser(req) : {};
  const user = await linkChallenge(tokenHash, sameBrowser, current.portal === "customer" ? current.user : null);
  if (!sameBrowser) return res.json({ status: "confirmed" });
  signIn(res, user, "customer");
  return res.json({ status: "signed_in", userId: String(user._id) });
});

googleRouter.get("/google/pending", async (req, res) => {
  const browserHash = flowHash(req);
  const challenge = browserHash && await GoogleAuthChallenge.findOne({ browserHash, expiresAt: { $gt: new Date() } }).lean();
  res.set("Cache-Control", "no-store");
  const status = !challenge ? "expired" : challenge.finishedAt ? "finished" : challenge.confirmedAt ? "confirmed" : "pending";
  return res.json({ status, ...(challenge?.user && status !== "pending" ? { userId: String(challenge.user) } : {}) });
});

googleRouter.post("/google/finish", confirmationLimit, async (req, res) => {
  const browserHash = flowHash(req);
  if (!browserHash) throw httpError(400, invalidLink);
  const eligible = {
    browserHash, confirmedAt: { $ne: null }, finishedAt: null, expiresAt: { $gt: new Date() },
  };
  const challenge = await GoogleAuthChallenge.findOne(eligible).select("user googleId").lean();
  if (!challenge?.user) throw httpError(400, invalidLink);
  const user = await User.findOne({ _id: challenge.user, googleId: challenge.googleId, emailVerified: true, deletedAt: null }).select("sessionVersion");
  if (!user) throw httpError(400, invalidLink);
  const claimed = await GoogleAuthChallenge.updateOne({ ...eligible, _id: challenge._id, expiresAt: { $gt: new Date() } },
    { $set: { finishedAt: new Date() } });
  if (!claimed.modifiedCount) throw httpError(400, invalidLink);
  signIn(res, user, "customer");
  res.set("Cache-Control", "no-store").json({ status: "signed_in", userId: String(user._id) });
});
