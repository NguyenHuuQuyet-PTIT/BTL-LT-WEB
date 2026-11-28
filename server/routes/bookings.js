import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import crypto from "node:crypto";
import { Booking, releaseExpiredPendingBookings } from "../models/Booking.js";
import { Court } from "../models/Court.js";
import { requireAuth } from "../middleware/auth.js";
import { getSlotPrice, isFutureSlot, validateBooking } from "../lib/slots.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { generateDynamicVietQrDataUrl, getPaymentConfig } from "../lib/vietqr.js";

const PAYMENT_HOLD_MS = 30 * 60 * 1000;

export const bookingsRouter = Router();
const bookingLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn đặt sân quá nhiều lần, vui lòng chờ và thử lại." },
});
const claimLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn thao tác xác nhận quá nhiều lần, vui lòng chờ." },
});
bookingsRouter.use(requireAuth);

bookingsRouter.get("/mine", async (req, res) => {
  const bookings = await Booking.find({
    user: req.user._id,
    status: { $ne: "pending_payment" },
    source: { $ne: "owner_lock" },
  })
    .sort({ date: -1, startMinute: -1 })
    .limit(200)
    .populate("court", "name sport city district address imageUrl contactPhone active")
    .lean();
  res.json({ bookings });
});

bookingsRouter.post("/", bookingLimit, async (req, res) => {
  if (!req.user.emailVerified && !req.user.phoneVerified) {
    const error = httpError(403, "Hãy xác thực email hoặc số điện thoại trước khi đặt sân.");
    error.code = "VERIFICATION_REQUIRED";
    throw error;
  }
  const { courtId, date, starts, subCourt, items, note = "" } = req.body ?? {};
  if (!validateObjectId(courtId)) throw httpError(400, "Sân không hợp lệ.");
  if (typeof note !== "string" || note.trim().length > 200) {
    throw httpError(400, "Ghi chú tối đa 200 ký tự.");
  }
  const cleanNote = note.trim();
  const court = await Court.findOne({ _id: courtId, active: true }).lean();
  if (!court) throw httpError(404, "Sân không còn hoạt động.");
  const courtSubCourts =
    Array.isArray(court.subCourts) && court.subCourts.length
      ? court.subCourts
      : ["Sân 1"];
  const validSubCourts = new Set(courtSubCourts);

  let requestedItems = [];
  if (Array.isArray(items) && items.length) {
    if (items.length > 48)
      throw httpError(400, "Mỗi lần đặt tối đa 48 khung giờ.");
    const seen = new Set();
    for (const item of items) {
      const targetSubCourt =
        typeof item?.subCourt === "string" ? item.subCourt.trim() : "";
      if (!validSubCourts.has(targetSubCourt))
        throw httpError(400, "Sân con không hợp lệ.");
      const key = `${targetSubCourt}:${item?.startMinute}`;
      if (seen.has(key))
        throw httpError(400, "Danh sách khung giờ bị trùng lặp.");
      seen.add(key);
      requestedItems.push({
        subCourt: targetSubCourt,
        startMinute: item?.startMinute,
      });
    }
  } else if (Array.isArray(starts) && starts.length) {
    const targetSubCourt =
      typeof subCourt === "string" && subCourt.trim()
        ? subCourt.trim()
        : courtSubCourts[0];
    if (!validSubCourts.has(targetSubCourt))
      throw httpError(400, "Sân con không hợp lệ.");
    requestedItems = starts.map((startMinute) => ({
      subCourt: targetSubCourt,
      startMinute,
    }));
  } else {
    throw httpError(400, "Vui lòng chọn ít nhất một khung giờ.");
  }

  try {
    validateBooking({
      date,
      starts: [...new Set(requestedItems.map((item) => item.startMinute))],
      openMinute: court.openMinute,
      closeMinute: court.closeMinute,
    });
  } catch (error) {
    throw httpError(400, error.message);
  }

  requestedItems.sort(
    (a, b) =>
      a.subCourt.localeCompare(b.subCourt, "vi") || a.startMinute - b.startMinute,
  );

  await releaseExpiredPendingBookings({ court: court._id, date });
  const paymentConfig = getPaymentConfig();
  const requiresPayment = paymentConfig.configured;

  if (requiresPayment) {
    const minValidHold = new Date(Date.now() + 2 * 60 * 1000);
    const existingPending = await Booking.find({
      user: req.user._id,
      court: court._id,
      date,
      status: "pending_payment",
      source: "online",
      holdExpiresAt: { $gt: minValidHold },
    }).lean();

    const targetKeys = requestedItems.map((i) => `${i.subCourt}:${i.startMinute}`);
    if (existingPending.length === requestedItems.length && existingPending[0]?.bookingCode) {
      const existingSorted = [...existingPending].sort(
        (a, b) =>
          (a.subCourt || "").localeCompare(b.subCourt || "", "vi") ||
          a.startMinute - b.startMinute,
      );
      const isExactSameSlots = existingSorted.every(
        (b, idx) => `${b.subCourt}:${b.startMinute}` === targetKeys[idx],
      );
      if (isExactSameSlots) {
        const reuseCode = existingSorted[0].bookingCode;
        if (existingSorted[0].note !== cleanNote) {
          await Booking.updateMany(
            { user: req.user._id, bookingCode: reuseCode, status: "pending_payment" },
            { $set: { note: cleanNote } },
          );
        }
        const totalAmount = existingSorted.reduce((s, item) => s + Number(item.price || 0), 0);
        const holdExpiresAt = existingSorted[0].holdExpiresAt;
        const qr = await generateDynamicVietQrDataUrl({
          amount: totalAmount,
          bookingCode: reuseCode,
        });
        return res.status(200).json({
          bookingCode: reuseCode,
          bookings: existingSorted,
          requiresPayment: true,
          holdExpiresAt,
          payment: {
            ...qr,
            status: "pending_payment",
            paymentStatus: "unpaid",
            paidAt: null,
            holdExpiresAt,
          },
        });
      }
    }
  }

  const bookingCode = `MD-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const holdExpiresAt = requiresPayment ? new Date(Date.now() + PAYMENT_HOLD_MS) : null;
  const session = await mongoose.startSession();
  let bookings;
  try {
    await session.withTransaction(async () => {
      await Booking.deleteMany(
        {
          user: req.user._id,
          court: court._id,
          date,
          status: "pending_payment",
          source: "online",
        },
        { session },
      );
      bookings = await Booking.insertMany(
        requestedItems.map(({ subCourt: targetSubCourt, startMinute }) => ({
          user: req.user._id,
          court: court._id,
          subCourt: targetSubCourt,
          date,
          startMinute,
          price: getSlotPrice(court, date, startMinute),
          status: requiresPayment ? "pending_payment" : "confirmed",
          holdExpiresAt,
          bookingCode,
          paymentStatus: "unpaid",
          source: "online",
          note: cleanNote,
        })),
        { session, ordered: true },
      );
    });
  } finally {
    await session.endSession();
  }

  if (requiresPayment) {
    const totalAmount = bookings.reduce((sum, item) => sum + Number(item.price || 0), 0);
    const qr = await generateDynamicVietQrDataUrl({
      amount: totalAmount,
      bookingCode,
    });
    return res.status(201).json({
      bookingCode,
      bookings,
      requiresPayment: true,
      holdExpiresAt,
      payment: {
        ...qr,
        status: "pending_payment",
        paymentStatus: "unpaid",
        paidAt: null,
        holdExpiresAt,
      },
    });
  }

  res.status(201).json({ bookingCode, bookings, requiresPayment: false });
});

bookingsRouter.get("/group/:code/payment", async (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!/^MD-[A-F0-9]{6}$/.test(code))
    throw httpError(400, "Mã đơn đặt sân không hợp lệ.");
  const items = await Booking.find({
    user: req.user._id,
    bookingCode: code,
    status: { $in: ["confirmed", "pending_payment"] },
    source: { $ne: "owner_lock" },
  }).lean();
  if (!items.length) throw httpError(404, "Không tìm thấy đơn đặt sân.");

  const hasPending = items.some((item) => item.status === "pending_payment");
  const holdExpiresAt = items.find((item) => item.holdExpiresAt)?.holdExpiresAt || null;
  if (hasPending && holdExpiresAt && new Date(holdExpiresAt) <= new Date()) {
    await Booking.deleteMany({
      user: req.user._id,
      bookingCode: code,
      status: "pending_payment",
    });
    throw httpError(
      410,
      "Phiên giữ chỗ thanh toán đã hết hạn. Vui lòng tạo lại mã QR trong giỏ hàng.",
    );
  }

  const amount = items.reduce((sum, item) => sum + Number(item.price || 0), 0);
  const statuses = new Set(items.map((item) => item.paymentStatus || "unpaid"));
  const paymentStatus = statuses.size === 1 && statuses.has("paid")
    ? "paid"
    : statuses.has("pending_review")
      ? "pending_review"
      : "unpaid";
  const orderStatus = hasPending ? "pending_payment" : "confirmed";
  const paidAt = items.find((item) => item.paidAt)?.paidAt || null;
  const qr = await generateDynamicVietQrDataUrl({ amount, bookingCode: code });
  res.json({
    ...qr,
    status: orderStatus,
    paymentStatus,
    paidAt,
    holdExpiresAt,
  });
});

bookingsRouter.patch("/group/:code/deposit-claim", claimLimit, async (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!/^MD-[A-F0-9]{6}$/.test(code))
    throw httpError(400, "Mã đơn đặt sân không hợp lệ.");
  const existing = await Booking.find({
    user: req.user._id,
    bookingCode: code,
    status: { $in: ["confirmed", "pending_payment"] },
    source: { $ne: "owner_lock" },
  });
  if (!existing.length) throw httpError(404, "Không tìm thấy đơn đặt sân.");
  await Booking.updateMany(
    {
      user: req.user._id,
      bookingCode: code,
      status: { $in: ["confirmed", "pending_payment"] },
      source: { $ne: "owner_lock" },
      paymentStatus: "unpaid",
    },
    { $set: { paymentStatus: "pending_review" } },
  );
  const bookings = await Booking.find({
    user: req.user._id,
    bookingCode: code,
    source: { $ne: "owner_lock" },
  })
    .sort({ startMinute: 1 })
    .lean();
  res.json({ bookingCode: code, bookings });
});

bookingsRouter.patch("/group/:code/cancel", async (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!/^MD-[A-F0-9]{6}$/.test(code))
    throw httpError(400, "Mã đơn đặt sân không hợp lệ.");
  const existing = await Booking.find({
    user: req.user._id,
    bookingCode: code,
    status: { $in: ["confirmed", "pending_payment"] },
    source: { $ne: "owner_lock" },
  }).lean();
  if (!existing.length) throw httpError(404, "Không tìm thấy đơn đặt sân.");
  if (existing.every((b) => b.status === "pending_payment")) {
    await Booking.deleteMany({
      user: req.user._id,
      bookingCode: code,
      status: "pending_payment",
      source: { $ne: "owner_lock" },
    });
    return res.json({
      bookingCode: code,
      released: existing.length,
      cancelled: existing.length,
    });
  }
  if (existing.some((b) => !isFutureSlot(b.date, b.startMinute)))
    throw httpError(400, "Không thể hủy đơn có khung giờ đã bắt đầu.");
  await Booking.updateMany(
    {
      user: req.user._id,
      bookingCode: code,
      status: "confirmed",
      source: { $ne: "owner_lock" },
    },
    { $set: { status: "cancelled" } },
  );
  res.json({ bookingCode: code, cancelled: existing.length });
});

bookingsRouter.patch("/:id/cancel", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy lịch đặt.");
  const booking = await Booking.findOne({
    _id: req.params.id,
    user: req.user._id,
    source: { $ne: "owner_lock" },
  });
  if (!booking) throw httpError(404, "Không tìm thấy lịch đặt.");
  if (booking.status !== "confirmed")
    throw httpError(409, "Lịch này đã được hủy.");
  if (!isFutureSlot(booking.date, booking.startMinute))
    throw httpError(400, "Không thể hủy lịch đã bắt đầu.");
  const updated = await Booking.findOneAndUpdate(
    { _id: booking._id, user: req.user._id, status: "confirmed" },
    { status: "cancelled" },
    { new: true },
  );
  if (!updated) throw httpError(409, "Lịch đặt đã thay đổi. Vui lòng tải lại.");
  res.json({ booking: updated });
});

bookingsRouter.put("/:id", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy lịch đặt.");
  const booking = await Booking.findOne({
    _id: req.params.id,
    user: req.user._id,
    status: "confirmed",
    source: { $ne: "owner_lock" },
  });
  if (!booking) throw httpError(404, "Không tìm thấy lịch đặt.");
  if (!isFutureSlot(booking.date, booking.startMinute))
    throw httpError(400, "Không thể sửa lịch đã bắt đầu.");
  const court = await Court.findOne({ _id: booking.court, active: true });
  if (!court) throw httpError(404, "Sân không còn hoạt động.");
  const { date, startMinute, subCourt } = req.body ?? {};
  const courtSubCourts =
    Array.isArray(court.subCourts) && court.subCourts.length
      ? court.subCourts
      : ["Sân 1"];
  const nextSubCourt =
    subCourt !== undefined
      ? String(subCourt).trim()
      : booking.subCourt || courtSubCourts[0];
  if (!courtSubCourts.includes(nextSubCourt))
    throw httpError(400, "Sân con không hợp lệ.");
  try {
    validateBooking({
      date,
      starts: [startMinute],
      openMinute: court.openMinute,
      closeMinute: court.closeMinute,
    });
  } catch (error) {
    throw httpError(400, error.message);
  }
  const nextPrice = getSlotPrice(court, date, startMinute);
  if (booking.paymentStatus === "paid" && nextPrice > booking.price) {
    throw httpError(409, "Không thể đổi sang khung giờ có giá cao hơn sau khi đã thanh toán.");
  }
  const updated = await Booking.findOneAndUpdate(
    { _id: booking._id, user: req.user._id, status: "confirmed" },
    {
      date,
      startMinute,
      subCourt: nextSubCourt,
      price: nextPrice,
    },
    { new: true, runValidators: true },
  );
  if (!updated) throw httpError(409, "Lịch đặt đã thay đổi. Vui lòng tải lại.");
  res.json({ booking: updated });
});
