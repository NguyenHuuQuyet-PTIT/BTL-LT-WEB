import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { httpError } from "../lib/http.js";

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
const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
});
const signIn = (res, user) =>
  res.cookie(
    "session",
    jwt.sign({}, process.env.JWT_SECRET, {
      subject: user.id,
      expiresIn: "7d",
      algorithm: "HS256",
    }),
    cookieOptions,
  );

authRouter.post("/register", authLimit, async (req, res) => {
  const { name, email, password, role, phone = "" } = req.body ?? {};
  if (
    typeof name !== "string" ||
    name.trim().length < 2 ||
    name.trim().length > 80 ||
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== "string" ||
    password.length < 8 ||
    Buffer.byteLength(password, "utf8") > 72 ||
    !["customer", "owner"].includes(role) ||
    typeof phone !== "string" ||
    phone.length > 20
  ) {
    throw httpError(
      400,
      "Hãy kiểm tra tên, email, mật khẩu (tối thiểu 8 ký tự) và vai trò.",
    );
  }
  const user = await User.create({
    name,
    email: email.trim().toLowerCase(),
    phone,
    role,
    passwordHash: await bcrypt.hash(password, 12),
  });
  signIn(res, user);
  res.status(201).json({ user: publicUser(user) });
});

authRouter.post("/login", authLimit, async (req, res) => {
  const { email, password } = req.body ?? {};
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    email.length > 254 ||
    Buffer.byteLength(password, "utf8") > 72
  )
    throw httpError(400, "Email hoặc mật khẩu không hợp lệ.");
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select(
    "+passwordHash",
  );
  if (!user || !(await bcrypt.compare(password, user.passwordHash)))
    throw httpError(401, "Email hoặc mật khẩu không đúng.");
  signIn(res, user);
  res.json({ user: publicUser(user) });
});

authRouter.get("/me", requireAuth, (req, res) =>
  res.json({ user: publicUser(req.user) }),
);
authRouter.patch("/me", requireAuth, async (req, res) => {
  const { name, phone = "" } = req.body ?? {};
  if (
    typeof name !== "string" ||
    name.trim().length < 2 ||
    name.trim().length > 80 ||
    typeof phone !== "string" ||
    phone.length > 20
  )
    throw httpError(400, "Thông tin tài khoản không hợp lệ.");
  req.user.name = name.trim();
  req.user.phone = phone.trim();
  await req.user.save();
  res.json({ user: publicUser(req.user) });
});
authRouter.post("/logout", (_req, res) => {
  res.clearCookie("session", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  res.status(204).end();
});
