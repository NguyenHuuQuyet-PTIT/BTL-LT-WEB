import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { User } from "../models/User.js";
import { portalFromRequest, requireAuth, resolveAuthUser, sessionCookie } from "../middleware/auth.js";
import { httpError } from "../lib/http.js";
import { checkSmsCode, normalizePhone, sendPasswordResetEmail, sendSmsCode, sendVerificationEmail, verificationHash } from "../lib/verification.js";

export const authRouter = Router();
const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn thử quá nhiều lần, vui lòng chờ và thử lại." },
});
const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};
export const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  phoneLogin: user.phoneLogin,
  emailVerified: Boolean(user.emailVerified),
  phoneVerified: Boolean(user.phoneVerified),
  ...(user.passwordHash !== undefined ? { hasPassword: Boolean(user.passwordHash) } : {}),
  role: user.role,
});
export const signIn = (res, user, portal) => {
  res.clearCookie("session", { httpOnly: true, sameSite: "lax", secure: cookieOptions.secure, path: "/" });
  return res.cookie(
    sessionCookie(portal),
    jwt.sign({}, process.env.JWT_SECRET, {
      subject: user.id,
      expiresIn: "7d",
      algorithm: "HS256",
    }),
    cookieOptions,
  );
};

export async function createPasswordUser(data = {}) {
  const { name, email, identity, password, role, phone = "" } = data;
  const login = identity ?? email;
  const normalizedEmail = typeof login === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login.trim()) ? login.trim().toLowerCase() : null;
  const phoneLogin = typeof login === "string" && !normalizedEmail ? normalizePhone(login) : null;
  if (
    typeof name !== "string" ||
    name.trim().length < 2 ||
    name.trim().length > 80 ||
    typeof login !== "string" ||
    login.length > 254 ||
    (!normalizedEmail && !phoneLogin) ||
    typeof password !== "string" ||
    password.length < 8 ||
    Buffer.byteLength(password, "utf8") > 72 ||
    !["customer", "owner"].includes(role) ||
    typeof phone !== "string" ||
    phone.length > 20
  ) {
    throw httpError(
      400,
      "Hãy kiểm tra tên, email hoặc số điện thoại, mật khẩu (tối thiểu 8 ký tự) và vai trò.",
    );
  }
  const phoneFromField = typeof phone === "string" && phone.trim() ? normalizePhone(phone) : null;
  return User.create({
    name,
    ...(normalizedEmail ? { email: normalizedEmail } : { phoneLogin }),
    ...(normalizedEmail && phoneFromField ? { phoneLogin: phoneFromField } : {}),
    phone: phoneLogin || phone,
    role,
    passwordHash: await bcrypt.hash(password, 12),
  });
}

authRouter.post("/register", authLimit, async (req, res) => {
  const user = await createPasswordUser(req.body ?? {});
  signIn(res, user, user.role === "owner" ? "management" : "customer");
  res.status(201).json({ user: publicUser(user) });
});

authRouter.post("/login", authLimit, async (req, res) => {
  const { email, identifier, password, portal: requestedPortal } = req.body ?? {};
  const login = identifier ?? email;
  if (
    typeof login !== "string" ||
    typeof password !== "string" ||
    login.length > 254 ||
    Buffer.byteLength(password, "utf8") > 72 ||
    (requestedPortal !== undefined && !["customer", "management"].includes(requestedPortal))
  )
    throw httpError(400, "Thông tin đăng nhập không hợp lệ.");
  const phoneLogin = normalizePhone(login);
  const user = await User.findOne({ ...(phoneLogin ? { phoneLogin } : { email: login.trim().toLowerCase() }), deletedAt: null }).select(
    "+passwordHash",
  );
  if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash)))
    throw httpError(401, "Thông tin đăng nhập hoặc mật khẩu không đúng.");
  const portal = requestedPortal || portalFromRequest(req) || (user.role === "customer" ? "customer" : "management");
  if (portalFromRequest(req) && portalFromRequest(req) !== portal)
    throw httpError(400, "Khu vực đăng nhập không hợp lệ.");
  if (portal === "management" && !["owner", "admin"].includes(user.role))
    throw httpError(403, "Tài khoản này không có quyền vào khu vực quản lý.");
  signIn(res, user, portal);
  res.json({ user: publicUser(user) });
});

authRouter.get("/session", async (req, res) => {
  const { user } = await resolveAuthUser(req);
  res.json({ user: user ? publicUser(user) : null });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const fullUser = await User.findById(req.user._id).select("+passwordHash");
  res.json({ user: publicUser(fullUser || req.user) });
});
authRouter.patch("/me", requireAuth, async (req, res) => {
  const { name, phone = "", email } = req.body ?? {};
  if (
    typeof name !== "string" ||
    name.trim().length < 2 ||
    name.trim().length > 80 ||
    typeof phone !== "string" ||
    phone.length > 20 ||
    (email !== undefined && (typeof email !== "string" || email.length > 254))
  )
    throw httpError(400, "Thông tin tài khoản không hợp lệ.");

  let pendingEmail = null;
  if (typeof email === "string" && email.trim()) {
    const normalizedEmail = email.trim().toLowerCase();
    if (req.user.email) {
      if (normalizedEmail !== req.user.email)
        throw httpError(400, "Không thể thay đổi email đã đăng ký.");
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))
        throw httpError(400, "Địa chỉ email không hợp lệ.");
      pendingEmail = normalizedEmail;
    }
  }

  const trimmedPhone = phone.trim();
  if (trimmedPhone) {
    const normalizedPhone = normalizePhone(trimmedPhone);
    if (!normalizedPhone)
      throw httpError(400, "Số điện thoại không hợp lệ (ví dụ 0912345678 hoặc +84912345678).");
    if (normalizedPhone !== req.user.phoneLogin) {
      req.user.phoneLogin = normalizedPhone;
      req.user.phoneVerified = false;
    }
    req.user.phone = trimmedPhone;
  } else {
    if (!req.user.email && !pendingEmail)
      throw httpError(400, "Tài khoản chưa có email nên không thể xóa số điện thoại đăng nhập.");
    req.user.phone = "";
    req.user.phoneLogin = undefined;
    req.user.phoneVerified = false;
  }

  if (pendingEmail) {
    req.user.email = pendingEmail;
    req.user.emailVerified = false;
  }
  req.user.name = name.trim();
  await req.user.save();
  res.json({ user: publicUser(req.user) });
});

const verificationSendLimit = rateLimit({ windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { message: "Bạn đã yêu cầu quá nhiều mã, vui lòng thử lại sau." } });
const passwordResetSendLimit = rateLimit({ windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { message: "Bạn đã yêu cầu quá nhiều mã khôi phục, vui lòng thử lại sau." } });
const verificationCheckLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false, message: { message: "Bạn đã thử quá nhiều lần, vui lòng thử lại sau." } });

authRouter.post("/verification/send", requireAuth, verificationSendLimit, async (req, res) => {
  const { channel } = req.body ?? {};
  if (!["email", "sms"].includes(channel)) throw httpError(400, "Phương thức xác thực không hợp lệ.");
  const user = await User.findById(req.user._id).select("+verification");
  if (user.emailVerified || user.phoneVerified) throw httpError(400, "Tài khoản đã được xác thực.");
  const destination = channel === "email" ? user.email : user.phoneLogin;
  if (!destination) throw httpError(400, "Tài khoản không có thông tin liên hệ phù hợp.");
  if (user.verification?.sentAt && Date.now() - user.verification.sentAt.getTime() < 60000)
    throw httpError(429, "Vui lòng chờ một phút trước khi gửi lại mã.");
  const code = channel === "email" ? crypto.randomInt(0, 1000000).toString().padStart(6, "0") : null;
  const hash = code ? verificationHash(user.id, destination, code) : undefined;
  user.verification = { channel, hash, sentAt: new Date(), expiresAt: new Date(Date.now() + 10 * 60 * 1000), attempts: 0 };
  await user.save();
  try {
    if (channel === "email") await (req.app.locals.sendVerificationEmail || sendVerificationEmail)(destination, code);
    else await (req.app.locals.sendVerificationSms || sendSmsCode)(destination);
  } catch (error) {
    await User.updateOne({ _id: user._id, "verification.sentAt": user.verification.sentAt }, { $unset: { verification: 1 } });
    throw error;
  }
  res.json({ message: "Đã gửi mã xác thực." });
});

authRouter.post("/verification/check", requireAuth, verificationCheckLimit, async (req, res) => {
  const { channel, code } = req.body ?? {};
  if (!["email", "sms"].includes(channel) || typeof code !== "string" || !/^\d{6}$/.test(code)) throw httpError(400, "Mã xác thực không hợp lệ.");
  const user = await User.findById(req.user._id).select("+verification");
  const current = user.verification;
  const destination = channel === "email" ? user.email : user.phoneLogin;
  if (!destination || !current || current.channel !== channel || current.expiresAt <= new Date() || current.attempts >= 5)
    throw httpError(400, "Mã đã hết hạn hoặc không còn hiệu lực. Vui lòng yêu cầu mã mới.");
  let valid = false;
  if (channel === "email") {
    const expectedHash = Buffer.from(verificationHash(user.id, destination, code), "utf8");
    const actualHash = Buffer.from(String(current.hash || ""), "utf8");
    valid = expectedHash.length === actualHash.length && crypto.timingSafeEqual(expectedHash, actualHash);
  } else {
    valid = await (req.app.locals.checkVerificationSms || checkSmsCode)(destination, code);
  }
  if (!valid) {
    await User.updateOne({ _id: user._id, "verification.sentAt": current.sentAt }, { $inc: { "verification.attempts": 1 } });
    throw httpError(400, "Mã xác thực không đúng.");
  }
  const updated = await User.findOneAndUpdate({ _id: user._id, "verification.sentAt": current.sentAt, "verification.expiresAt": { $gt: new Date() }, "verification.attempts": { $lt: 5 } }, { $set: { [channel === "email" ? "emailVerified" : "phoneVerified"]: true }, $unset: { verification: 1 } }, { new: true });
  if (!updated) throw httpError(400, "Mã đã hết hạn hoặc không còn hiệu lực.");
  res.json({ user: publicUser(updated) });
});

authRouter.post("/change-password", requireAuth, authLimit, async (req, res) => {
  const { currentPassword = "", newPassword } = req.body ?? {};
  if (
    typeof newPassword !== "string" ||
    newPassword.length < 8 ||
    Buffer.byteLength(newPassword, "utf8") > 72 ||
    typeof currentPassword !== "string" ||
    Buffer.byteLength(currentPassword, "utf8") > 72
  ) {
    throw httpError(400, "Mật khẩu mới cần có ít nhất 8 ký tự (tối đa 72 byte).");
  }
  const user = await User.findById(req.user._id).select("+passwordHash");
  if (!user) throw httpError(404, "Tài khoản không còn tồn tại.");
  if (user.passwordHash) {
    if (!currentPassword || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw httpError(400, "Mật khẩu hiện tại không đúng.");
    }
    if (currentPassword === newPassword) {
      throw httpError(400, "Mật khẩu mới phải khác mật khẩu hiện tại.");
    }
  }
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  await user.save();
  res.json({ message: "Đổi mật khẩu thành công." });
});

authRouter.post("/forgot-password", passwordResetSendLimit, async (req, res) => {
  const { email } = req.body ?? {};
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalizedEmail || normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw httpError(400, "Vui lòng nhập địa chỉ email hợp lệ.");
  }
  const genericMessage = "Nếu email đã đăng ký trên hệ thống, mã khôi phục đã được gửi.";
  const user = await User.findOne({ email: normalizedEmail }).select("+passwordReset");
  if (!user) {
    return res.json({ message: genericMessage });
  }
  if (user.passwordReset?.sentAt && Date.now() - user.passwordReset.sentAt.getTime() < 60000) {
    throw httpError(429, "Vui lòng chờ một phút trước khi gửi lại mã.");
  }
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, "0");
  const hash = verificationHash(user.id, `reset:${user.email}`, code);
  user.passwordReset = {
    hash,
    sentAt: new Date(),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    attempts: 0,
  };
  await user.save();
  try {
    const sender =
      req.app.locals.sendPasswordResetEmail ||
      req.app.locals.sendVerificationEmail ||
      sendPasswordResetEmail;
    await sender(user.email, code);
  } catch (error) {
    await User.updateOne(
      { _id: user._id, "passwordReset.sentAt": user.passwordReset.sentAt },
      { $unset: { passwordReset: 1 } },
    );
    throw error;
  }
  res.json({ message: genericMessage });
});

authRouter.post("/reset-password", verificationCheckLimit, async (req, res) => {
  const { email, code, newPassword } = req.body ?? {};
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (
    !normalizedEmail ||
    normalizedEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
    typeof code !== "string" ||
    !/^\d{6}$/.test(code) ||
    typeof newPassword !== "string" ||
    newPassword.length < 8 ||
    Buffer.byteLength(newPassword, "utf8") > 72
  ) {
    throw httpError(400, "Vui lòng kiểm tra email, mã 6 số và mật khẩu mới (tối thiểu 8 ký tự).");
  }
  const user = await User.findOne({ email: normalizedEmail }).select("+passwordReset");
  const current = user?.passwordReset;
  if (!user || !current || current.expiresAt <= new Date() || current.attempts >= 5) {
    throw httpError(400, "Mã khôi phục không hợp lệ hoặc đã hết hạn.");
  }
  const expectedHash = Buffer.from(verificationHash(user.id, `reset:${user.email}`, code), "utf8");
  const actualHash = Buffer.from(String(current.hash || ""), "utf8");
  const valid = expectedHash.length === actualHash.length && crypto.timingSafeEqual(expectedHash, actualHash);
  if (!valid) {
    await User.updateOne(
      { _id: user._id, "passwordReset.sentAt": current.sentAt },
      { $inc: { "passwordReset.attempts": 1 } },
    );
    throw httpError(400, "Mã khôi phục không đúng.");
  }
  const passwordHash = await bcrypt.hash(newPassword, 12);
  const updated = await User.findOneAndUpdate(
    {
      _id: user._id,
      "passwordReset.sentAt": current.sentAt,
      "passwordReset.expiresAt": { $gt: new Date() },
      "passwordReset.attempts": { $lt: 5 },
    },
    { $set: { passwordHash }, $unset: { passwordReset: 1 } },
    { new: true },
  );
  if (!updated) throw httpError(400, "Mã khôi phục đã hết hạn hoặc không còn hiệu lực.");
  res.json({ message: "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới." });
});

authRouter.post("/logout", (req, res) => {
  const options = {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
  const portal = portalFromRequest(req);
  if (portal) res.clearCookie(sessionCookie(portal), options);
  else {
    res.clearCookie(sessionCookie("customer"), options);
    res.clearCookie(sessionCookie("management"), options);
  }
  res.clearCookie("session", options);
  res.status(204).end();
});
