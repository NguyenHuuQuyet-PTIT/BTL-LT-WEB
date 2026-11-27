import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { httpError } from "../lib/http.js";

export async function requireAuth(req, _res, next) {
  try {
    const token = req.cookies.session;
    if (!token) throw httpError(401, "Vui lòng đăng nhập để tiếp tục.");
    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: ["HS256"],
      });
    } catch {
      throw httpError(
        401,
        "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
      );
    }
    const user = await User.findById(payload.sub);
    if (!user) throw httpError(401, "Tài khoản không còn tồn tại.");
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
