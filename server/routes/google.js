import crypto from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { User } from "../models/User.js";
import { signIn } from "./auth.js";
import { httpError } from "../lib/http.js";

export const googleRouter = Router();
const cookieName = "google_login_state";
const cookieOptions = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 10 * 60 * 1000 };
const configured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI);
const client = (req) => req.app.locals.googleAuthClient || new OAuth2Client(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.GOOGLE_REDIRECT_URI);

googleRouter.get("/config", (req, res) => res.json({
  googleEnabled: configured(),
  emailEnabled: Boolean(req.app.locals.sendVerificationEmail || (process.env.SMTP_USER && process.env.SMTP_PASSWORD)),
  smsEnabled: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID),
}));

googleRouter.get("/google/start", (req, res) => {
  if (req.query.portal === "management")
    throw httpError(403, "Khu quản lý chỉ hỗ trợ đăng nhập bằng mật khẩu.");
  if (!configured()) throw httpError(503, "Đăng nhập Google chưa được cấu hình.");
  const portal = req.query.portal === "management" ? "management" : "customer";
  const next = typeof req.query.next === "string" && req.query.next.length <= 1000 ? req.query.next : "";
  const state = crypto.randomBytes(32).toString("base64url");
  const codeVerifier = crypto.randomBytes(48).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  res.cookie(cookieName, jwt.sign({ state, portal, next, codeVerifier }, process.env.JWT_SECRET, { expiresIn: "10m", algorithm: "HS256" }), cookieOptions);
  res.redirect(client(req).generateAuthUrl({ scope: ["openid", "email", "profile"], state, code_challenge: codeChallenge, code_challenge_method: "S256", prompt: "select_account" }));
});

googleRouter.get("/google/callback", async (req, res) => {
  let portal = "customer";
  const fail = (reason) => res.redirect(`${portal === "management" ? "/owner/login" : "/login"}?google_error=${reason}`);
  try {
    if (!configured()) return fail("unavailable");
    const stateData = jwt.verify(req.cookies[cookieName] || "", process.env.JWT_SECRET, { algorithms: ["HS256"] });
    portal = stateData.portal === "management" ? "management" : "customer";
    res.clearCookie(cookieName, { ...cookieOptions, maxAge: undefined });
    if (portal === "management") return fail("management");
    if (typeof req.query.state !== "string" || typeof stateData.state !== "string") return fail("state");
    const expected = Buffer.from(stateData.state);
    const actual = Buffer.from(req.query.state);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return fail("state");
    if (typeof req.query.code !== "string") return fail("cancelled");
    const oauth = client(req);
    const { tokens } = await oauth.getToken({ code: req.query.code, codeVerifier: stateData.codeVerifier, redirect_uri: process.env.GOOGLE_REDIRECT_URI });
    const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID });
    const identity = ticket.getPayload();
    if (!identity?.sub || !identity.email || !identity.email_verified) return fail("identity");
    const email = identity.email.toLowerCase();
    const authoritative = email.endsWith("@gmail.com") || Boolean(identity.hd);
    let user = await User.findOne({ googleId: identity.sub, deletedAt: null });
    if (!user) {
      user = await User.findOne({ email, deletedAt: null });
      if (user) {
        if (!authoritative || !user.emailVerified || user.googleId) return fail("existing");
        user.googleId = identity.sub;
        await user.save();
      } else {
        if (portal === "management") return fail("management");
        const name = typeof identity.name === "string" && identity.name.trim().length >= 2 ? identity.name.trim().slice(0, 80) : "Người chơi";
        user = await User.create({ name, email, googleId: identity.sub, emailVerified: authoritative, role: "customer" });
      }
    }
    if (portal === "management" && !["owner", "admin"].includes(user.role)) return fail("management");
    signIn(res, user, portal);
    const fallback = portal === "management" ? (user.role === "admin" ? "/admin" : "/owner/stats") : "/";
    let destination = fallback;
    if (typeof stateData.next === "string" && stateData.next.startsWith("/") && !stateData.next.startsWith("//") && !stateData.next.includes("\\")) {
      const url = new URL(stateData.next, "http://san-nha.local");
      const permitted = portal === "management" ? (user.role === "admin" ? /^\/admin(?:\/|$)/.test(url.pathname) : /^\/owner(?:\/|$)/.test(url.pathname)) : !/^\/(owner|admin)(?:\/|$)/.test(url.pathname);
      if (url.origin === "http://san-nha.local" && permitted) destination = `${url.pathname}${url.search}${url.hash}`;
    }
    return res.redirect(destination);
  } catch {
    res.clearCookie(cookieName, { ...cookieOptions, maxAge: undefined });
    return fail("unavailable");
  }
});
