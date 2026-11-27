import { Router } from "express";
import { User } from "../models/User.js";
import { Court } from "../models/Court.js";
import { Booking } from "../models/Booking.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { createPasswordUser, publicUser } from "./auth.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get("/overview", async (_req, res) => {
  const [users, courts, bookings] = await Promise.all([
    User.countDocuments(), Court.countDocuments({ active: true }), Booking.countDocuments(),
  ]);
  res.json({ users, courts, bookings });
});

function pageOptions(query) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(query.page, 10) || 1));
  return { page, limit: 20, skip: (page - 1) * 20 };
}

adminRouter.get("/courts", async (req, res) => {
  const { page, limit, skip } = pageOptions(req.query);
  const [courts, total] = await Promise.all([
    Court.find().select("name sport city address active owner createdAt").populate("owner", "name email").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Court.countDocuments(),
  ]);
  res.json({ courts, total, page, pages: Math.ceil(total / limit) });
});

adminRouter.patch("/courts/:id/status", async (req, res) => {
  if (!validateObjectId(req.params.id) || typeof req.body?.active !== "boolean")
    throw httpError(400, "Trạng thái sân không hợp lệ.");
  const court = await Court.findByIdAndUpdate(req.params.id, { active: req.body.active }, { new: true }).select("name active");
  if (!court) throw httpError(404, "Không tìm thấy sân.");
  res.json({ court });
});

adminRouter.get("/users", async (req, res) => {
  const { page, limit, skip } = pageOptions(req.query);
  const [users, total] = await Promise.all([
    User.find().select("name email phone role createdAt").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(),
  ]);
  res.json({ users, total, page, pages: Math.ceil(total / limit) });
});

adminRouter.post("/users", async (req, res) => {
  if (req.body?.role !== undefined && req.body.role !== "owner")
    throw httpError(400, "Chỉ có thể thêm tài khoản chủ sân tại đây.");
  const user = await createPasswordUser({ ...req.body, role: "owner" });
  res.status(201).json({ user: publicUser(user) });
});

adminRouter.get("/bookings", async (req, res) => {
  const { page, limit, skip } = pageOptions(req.query);
  const [bookings, total] = await Promise.all([
    Booking.find().populate("court", "name").populate("user", "name email").sort({ date: -1, startMinute: -1 }).skip(skip).limit(limit).lean(),
    Booking.countDocuments(),
  ]);
  res.json({ bookings, total, page, pages: Math.ceil(total / limit) });
});
