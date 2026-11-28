import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import { Booking } from "../models/Booking.js";
import { Court } from "../models/Court.js";
import { requireAuth } from "../middleware/auth.js";
import { getSlotPrice, isFutureSlot, validateBooking } from "../lib/slots.js";
import { httpError, validateObjectId } from "../lib/http.js";

export const bookingsRouter = Router();
const bookingLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn đặt sân quá nhiều lần, vui lòng chờ và thử lại." },
});
bookingsRouter.use(requireAuth);

bookingsRouter.get("/mine", async (req, res) => {
  const bookings = await Booking.find({ user: req.user._id })
    .sort({ date: -1, startMinute: -1 })
    .limit(200)
    .populate("court", "name sport city district address imageUrl active")
    .lean();
  res.json({ bookings });
});

bookingsRouter.post("/", bookingLimit, async (req, res) => {
  if (!req.user.emailVerified && !req.user.phoneVerified) {
    const error = httpError(403, "Hãy xác thực email hoặc số điện thoại trước khi đặt sân.");
    error.code = "VERIFICATION_REQUIRED";
    throw error;
  }
  const { courtId, date, starts, subCourt, items } = req.body ?? {};
  if (!validateObjectId(courtId)) throw httpError(400, "Sân không hợp lệ.");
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

  const session = await mongoose.startSession();
  let bookings;
  try {
    await session.withTransaction(async () => {
      bookings = await Booking.insertMany(
        requestedItems.map(({ subCourt: targetSubCourt, startMinute }) => ({
          user: req.user._id,
          court: court._id,
          subCourt: targetSubCourt,
          date,
          startMinute,
          price: getSlotPrice(court, date, startMinute),
          status: "confirmed",
        })),
        { session, ordered: true },
      );
    });
  } finally {
    await session.endSession();
  }
  res.status(201).json({ bookings });
});

bookingsRouter.patch("/:id/cancel", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy lịch đặt.");
  const booking = await Booking.findOne({
    _id: req.params.id,
    user: req.user._id,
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
  const updated = await Booking.findOneAndUpdate(
    { _id: booking._id, user: req.user._id, status: "confirmed" },
    {
      date,
      startMinute,
      subCourt: nextSubCourt,
      price: getSlotPrice(court, date, startMinute),
    },
    { new: true, runValidators: true },
  );
  if (!updated) throw httpError(409, "Lịch đặt đã thay đổi. Vui lòng tải lại.");
  res.json({ booking: updated });
});
