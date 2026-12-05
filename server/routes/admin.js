import { Router } from "express";
import mongoose from "mongoose";
import { User } from "../models/User.js";
import { Court } from "../models/Court.js";
import { Coupon } from "../models/Coupon.js";
import { Booking, customerBookingSource, releaseExpiredPendingBookings } from "../models/Booking.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { createPasswordUser, publicUser } from "./auth.js";
import {
  approveBookingDeposit,
  resolveVenueBooking,
  buildRevenueStats,
  cancelManagedBooking,
  createOwnerLocks,
  deleteOwnerLock,
  getScheduleData,
} from "../lib/management-ops.js";
import { isFutureSlot, validateBooking, vietnamNowParts } from "../lib/slots.js";
import { listBookingGroups, restrictToBookingGroup } from "../lib/booking-groups.js";
import { couponFields, couponUsage } from "../lib/coupons.js";
import { couponEndStatus } from "../../shared/coupon-status.js";
import { createNotificationsForBookings, publishBookingNotifications } from "../lib/booking-notifications.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

function couponView(coupon, counts) {
  const { _id, code, label, type, value, startsAt, expiresAt, minSubtotal, maxDiscount, usageLimit, perUserLimit, active } = coupon;
  return { _id, code, label, type, value, startsAt, expiresAt, minSubtotal, maxDiscount, usageLimit, perUserLimit, active,
    usageCount: counts?.usageCount ?? 0, redeemedCount: counts?.redeemedCount ?? 0 };
}

adminRouter.get("/coupons", async (_req, res) => {
  const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
  const counts = coupons.length ? await couponUsage(coupons.map((coupon) => coupon._id)) : new Map();
  res.json({ coupons: coupons.map((coupon) => couponView(coupon, counts.get(String(coupon._id)))) });
});

adminRouter.post("/coupons", async (req, res) => {
  const values = couponFields(req.body);
  try {
    const coupon = await Coupon.create(values);
    res.status(201).json({ coupon: couponView(coupon) });
  } catch (error) {
    if (error.code === 11000) throw httpError(409, "Mã giảm giá đã tồn tại.");
    throw error;
  }
});

adminRouter.patch("/coupons/:id", async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy mã giảm giá.");
  const current = await Coupon.findById(req.params.id).lean();
  if (!current) throw httpError(404, "Không tìm thấy mã giảm giá.");
  const values = couponFields(req.body, current);
  const filter = { _id: current._id, updatedAt: current.updatedAt };
  if (values.active !== (current.active ?? true)) {
    const now = new Date();
    const usageCount = values.usageLimit > 0
      ? (await couponUsage([current._id], { now })).get(String(current._id))?.usageCount ?? 0
      : 0;
    const ended = couponEndStatus({ ...values, usageCount }, now.getTime());
    if (ended === "expired") throw httpError(409, "Mã đã hết hiệu lực. Cập nhật thời gian trước khi đổi trạng thái.");
    if (ended === "exhausted") throw httpError(409, "Mã đã hết lượt. Cập nhật tổng lượt dùng trước khi đổi trạng thái.");
    // Coupon reservations increment this version without changing updatedAt.
    if (values.usageLimit > 0) filter.reservationVersion = current.reservationVersion ?? { $exists: false };
  }
  const coupon = await Coupon.findOneAndUpdate(filter, { $set: values }, { new: true, runValidators: true }).lean();
  if (!coupon) throw httpError(409, "Mã vừa được cập nhật. Hãy tải lại danh sách và thử lại.");
  const counts = await couponUsage([coupon._id]);
  res.json({ coupon: couponView(coupon, counts.get(String(coupon._id))) });
});

adminRouter.get("/overview", async (req, res) => {
  const [users, allCourts, bookingsCount] = await Promise.all([
    User.countDocuments({ deletedAt: null }),
    Court.find().select("_id active").lean(),
    Booking.countDocuments({
      status: { $ne: "pending_payment" },
      source: customerBookingSource,
    }),
  ]);
  const range = ["today", "7d", "30d", "month", "all"].includes(req.query.range)
    ? req.query.range
    : "all";
  const activeCourtCount = allCourts.filter((court) => court.active).length;
  const stats = await buildRevenueStats({
    courtIds: allCourts.map((c) => c._id),
    activeCourtCount,
    courtId: typeof req.query.courtId === "string" ? req.query.courtId : "",
    range,
  });
  res.json({
    users,
    courts: activeCourtCount,
    bookings: bookingsCount,
    ...stats,
  });
});

function pageOptions(query) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(query.page, 10) || 1));
  return { page, limit: 20, skip: (page - 1) * 20 };
}

adminRouter.get("/courts", async (req, res) => {
  if (req.query.all === "1") {
    const courts = await Court.find(req.query.includeArchived === "1" ? {} : { active: true })
      .select("name sport subCourts active")
      .sort({ name: 1 })
      .lean();
    return res.json({ courts });
  }
  const { page, limit, skip } = pageOptions(req.query);
  const [courts, total] = await Promise.all([
    Court.find()
      .select("name sport city address active owner createdAt")
      .populate("owner", "name email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Court.countDocuments(),
  ]);
  res.json({ courts, total, page, pages: Math.ceil(total / limit) });
});

adminRouter.patch("/courts/:id/status", async (req, res) => {
  if (!validateObjectId(req.params.id) || typeof req.body?.active !== "boolean")
    throw httpError(400, "Trạng thái sân không hợp lệ.");
  const court = await Court.findByIdAndUpdate(
    req.params.id,
    { active: req.body.active },
    { new: true },
  ).select("name active");
  if (!court) throw httpError(404, "Không tìm thấy sân.");
  res.json({ court });
});

adminRouter.patch("/courts/:id/manager", async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy sân.");
  const { managerId } = req.body ?? {};
  if (typeof managerId !== "string" || !validateObjectId(managerId))
    throw httpError(400, "Tài khoản quản lý không hợp lệ.");

  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const manager = await User.findOneAndUpdate(
        { _id: managerId, role: { $in: ["owner", "admin"] }, deletedAt: null },
        { $inc: { courtWriteVersion: 1 } },
        { new: true, session },
      ).select("name email phone role").lean();
      if (!manager) throw httpError(400, "Tài khoản quản lý không còn hoạt động hoặc không hợp lệ.");
      const court = await Court.findByIdAndUpdate(
        req.params.id, { $set: { owner: manager._id } }, { new: true, session },
      ).select("name owner active").lean();
      if (!court) throw httpError(404, "Không tìm thấy sân.");
      result = { ...court, owner: manager };
    });
  } finally {
    await session.endSession();
  }
  res.json({ court: result });
});

adminRouter.get("/users", async (req, res) => {
  const { page, limit, skip } = pageOptions(req.query);
  const [users, total] = await Promise.all([
    User.find({ deletedAt: null })
      .select("name email phone role createdAt")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments({ deletedAt: null }),
  ]);
  const ownerIds = users.filter((user) => user.role === "owner").map((user) => user._id);
  const counts = ownerIds.length ? await Court.aggregate([
    { $match: { owner: { $in: ownerIds } } },
    { $group: { _id: "$owner", count: { $sum: 1 } } },
  ]) : [];
  const courtCounts = new Map(counts.map((item) => [String(item._id), item.count]));
  res.json({ users: users.map((user) => ({ ...user, courtCount: courtCounts.get(String(user._id)) || 0 })), total, page, pages: Math.ceil(total / limit) });
});

adminRouter.get("/owners", async (_req, res) => {
  const owners = await User.find({ role: "owner", deletedAt: null })
    .select("name email phone").sort({ name: 1, _id: 1 }).lean();
  res.json({ owners });
});

adminRouter.post("/users", async (req, res) => {
  if (req.body?.role !== undefined && req.body.role !== "owner")
    throw httpError(400, "Chỉ có thể thêm tài khoản chủ sân tại đây.");
  const user = await createPasswordUser({ ...req.body, role: "owner" });
  res.status(201).json({ user: publicUser(user) });
});

adminRouter.delete("/users/:id", async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy tài khoản chủ sân.");
  const transferTo = req.body?.transferTo || String(req.user._id);
  if (typeof transferTo !== "string" || !validateObjectId(transferTo) || transferTo === req.params.id)
    throw httpError(400, "Người tiếp nhận sân không hợp lệ.");

  const session = await mongoose.startSession();
  let transferredCourts = 0;
  try {
    await session.withTransaction(async () => {
      const recipient = await User.findOneAndUpdate(
        { _id: transferTo, role: { $in: ["owner", "admin"] }, deletedAt: null },
        { $inc: { courtWriteVersion: 1 } }, { new: true, session },
      );
      if (!recipient) throw httpError(400, "Người tiếp nhận không còn là tài khoản quản lý hợp lệ.");
      const deleted = await User.findOneAndUpdate(
        { _id: req.params.id, role: "owner", deletedAt: null },
        {
          $set: { name: "Tài khoản đã xóa", phone: "", emailVerified: false, phoneVerified: false, deletedAt: new Date(), deletedBy: req.user._id },
          $unset: { email: 1, phoneLogin: 1, googleId: 1, passwordHash: 1, verification: 1, passwordReset: 1, cartDraft: 1, cartDrafts: 1 },
        },
        { new: true, session },
      );
      if (!deleted) throw httpError(404, "Không tìm thấy tài khoản chủ sân còn hoạt động.");
      const result = await Court.updateMany({ owner: deleted._id }, { $set: { owner: recipient._id } }, { session });
      transferredCourts = result.modifiedCount;
    });
  } finally {
    await session.endSession();
  }
  res.json({ deleted: true, transferredCourts });
});

adminRouter.get("/bookings", async (req, res) => {
  await releaseExpiredPendingBookings();
  const { page, limit } = pageOptions(req.query);
  const filter = {
    source: customerBookingSource,
  };
  const scopedFilter = await restrictToBookingGroup(filter, typeof req.query.booking === "string" ? req.query.booking : "");
  res.json(await listBookingGroups(scopedFilter, page, limit));
});

adminRouter.put("/bookings/:id", async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy lịch đặt.");
  const booking = await Booking.findOne({ _id: req.params.id, source: customerBookingSource }).lean();
  if (!booking) throw httpError(404, "Không tìm thấy lịch đặt.");
  if (booking.status !== "confirmed") throw httpError(409, "Chỉ có thể đổi giờ lịch đã xác nhận.");
  if (booking.cancellationRequestedAt) throw httpError(409, "Lịch đang chờ xác nhận hủy.");
  const { date, startMinute, subCourt } = req.body ?? {};
  let notifications = [];
  const updated = await Booking.db.transaction(async (session) => {
    notifications = [];
    const court = await Court.findOneAndUpdate({ _id: booking.court, active: true }, { $inc: { __v: 1 } },
      { session, timestamps: false }).lean();
    if (!court) throw httpError(404, "Sân không còn hoạt động.");
    const subCourts = court.subCourts?.length ? court.subCourts : ["Sân 1"];
    const nextSubCourt = subCourt === undefined ? (booking.subCourt || subCourts[0]) : typeof subCourt === "string" ? subCourt.trim() : "";
    if (!subCourts.includes(nextSubCourt)) throw httpError(400, "Sân con không hợp lệ.");
    const now = new Date();
    if (!isFutureSlot(booking.date, booking.startMinute, now)) throw httpError(400, "Không thể sửa lịch đã bắt đầu.");
    try {
      validateBooking({ date, starts: [startMinute], openMinute: court.openMinute, closeMinute: court.closeMinute, now });
    } catch (error) {
      throw httpError(400, error.message);
    }
    await releaseExpiredPendingBookings({ court: court._id, date }, { session });
    const result = await Booking.findOneAndUpdate(
      { _id: booking._id, status: "confirmed", cancellationRequestedAt: null, updatedAt: booking.updatedAt,
        date: booking.date, startMinute: booking.startMinute, subCourt: booking.subCourt || { $in: [null, ""] } },
      { $set: { date, startMinute, subCourt: nextSubCourt } },
      { session, new: true, runValidators: true },
    );
    if (!result) throw httpError(409, "Lịch đặt đã thay đổi. Vui lòng tải lại.");
    if (result.date !== booking.date || result.startMinute !== booking.startMinute || result.subCourt !== booking.subCourt)
      notifications = await createNotificationsForBookings([result], "booking_rescheduled", session);
    return result;
  });
  publishBookingNotifications(notifications);
  res.json({ booking: updated });
});

adminRouter.get("/schedule", async (req, res) => {
  const { courtId, date = vietnamNowParts().today } = req.query;
  if (!validateObjectId(courtId)) throw httpError(400, "Vui lòng chọn sân.");
  const court = await Court.findOne({ _id: courtId, active: true }).lean();
  if (!court) throw httpError(404, "Không tìm thấy sân.");
  res.json(await getScheduleData({ court, date }));
});

adminRouter.post("/locks", async (req, res) => {
  const { courtId, date, items, note = "" } = req.body ?? {};
  if (!validateObjectId(courtId)) throw httpError(400, "Sân không hợp lệ.");
  const court = await Court.findOne({ _id: courtId, active: true }).lean();
  if (!court) throw httpError(404, "Không tìm thấy sân.");
  res.status(201).json(
    await createOwnerLocks({ court, userId: req.user._id, date, items, note }),
  );
});

adminRouter.delete("/locks/:id", async (req, res) => {
  res.json(await deleteOwnerLock({ lockId: req.params.id, allowedCourtIds: null }));
});

adminRouter.patch("/bookings/:id/approve", async (req, res) => {
  if (req.body?.venueDecision) return res.json(await resolveVenueBooking({ bookingId: req.params.id,
    manager: req.user, decision: req.body.venueDecision, checked: req.body.venueChecked }));
  res.json(
    await approveBookingDeposit({
      bookingId: req.params.id,
      manager: req.user,
      applyToGroup: req.body?.applyToGroup !== false,
    }),
  );
});

adminRouter.patch("/bookings/:id/cancel", async (req, res) => {
  res.json(
    await cancelManagedBooking({
      bookingId: req.params.id,
      manager: req.user,
      applyToGroup: req.body?.applyToGroup !== false,
    }),
  );
});
