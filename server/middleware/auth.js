import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { httpError } from "../lib/http.js";

export function portalFromRequest(req) {
  const portal = req.get("X-SanNha-Portal");
  return ["customer", "management"].includes(portal) ? portal : null;
}

export const sessionCookie = (portal) => portal === "management" ? "session_management" : "session_customer";

export async function resolveAuthUser(req) {
  const portal = portalFromRequest(req);
  const token = portal
    ? req.cookies[sessionCookie(portal)] || req.cookies.session
    : req.cookies.session_customer || req.cookies.session_management || req.cookies.session;
  if (!token) return { user: null, error: "Vui lòng đăng nhập để tiếp tục." };
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch {
    return { user: null, error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  }
  const user = await User.findOne({ _id: payload.sub, deletedAt: null });
  if (!user) return { user: null, error: "Tài khoản không còn tồn tại." };
  if (portal === "management" && !["owner", "admin"].includes(user.role))
    return { user: null, error: "Vui lòng đăng nhập bằng tài khoản quản lý." };
  return { user, error: null };
}

export async function requireAuth(req, _res, next) {
  try {
    const { user, error } = await resolveAuthUser(req);
    if (!user) throw httpError(401, error);
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireOwner(req, _res, next) {
  if (req.user.role !== "owner")
    return next(httpError(403, "Chức năng này dành cho chủ sân."));
  next();
}

export function requireManager(req, _res, next) {
  if (!["owner", "admin"].includes(req.user.role))
    return next(httpError(403, "Chức năng này dành cho chủ sân hoặc quản trị viên."));
  next();
}

export function requireAdmin(req, _res, next) {
  if (req.user.role !== "admin")
    return next(httpError(403, "Chức năng này dành cho quản trị viên."));
  next();
}
