import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import { Booking } from "../models/Booking.js";
import { Court } from "../models/Court.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBooking, isFutureSlot } from "../lib/slots.js";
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
  const { courtId, date, starts } = req.body ?? {};
  if (!validateObjectId(courtId)) throw httpError(400, "Sân không hợp lệ.");
  const court = await Court.findOne({ _id: courtId, active: true }).lean();
  if (!court) throw httpError(404, "Sân không còn hoạt động.");
  let selected;
  try {
    selected = validateBooking({
      date,
      starts,
      openMinute: court.openMinute,
      closeMinute: court.closeMinute,
    });
  } catch (error) {
    throw httpError(400, error.message);
  }

  const session = await mongoose.startSession();
  let bookings;
  try {
    await session.withTransaction(async () => {
      bookings = await Booking.insertMany(
        selected.map((startMinute) => ({
          user: req.user._id,
          court: court._id,
          date,
          startMinute,
          price: Math.round(court.pricePerHour / 2),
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
  const { date, startMinute } = req.body ?? {};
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
    { date, startMinute, price: Math.round(court.pricePerHour / 2) },
    { new: true, runValidators: true },
  );
  if (!updated) throw httpError(409, "Lịch đặt đã thay đổi. Vui lòng tải lại.");
  res.json({ booking: updated });
});
