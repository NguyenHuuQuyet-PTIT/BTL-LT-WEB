import mongoose from "mongoose";
import { Booking, PAYMENT_HOLD_MS, customerBookingSource, occupiedBookingFilter, releaseExpiredPendingBookings } from "../models/Booking.js";
import { Court } from "../models/Court.js";
import { httpError, validateObjectId } from "./http.js";
import { hasCatalogSchedule } from "./catalog-schedule.js";
import { getPaymentConfig } from "./vietqr.js";
import { createNotificationsForBookings, publishBookingNotifications } from "./booking-notifications.js";
import {
  buildSlots,
  getSlotPrice,
  isFutureSlot,
  validateBooking,
  validateDate,
  vietnamNowParts,
} from "./slots.js";

function shiftVietnamDate(daysDelta, today = vietnamNowParts().today) {
  const [y, m, d] = today.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysDelta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export async function getScheduleData({ court, date }) {
  if (court.directoryOnly && !court.acceptsBookingRequests) throw httpError(409, "Sân tra cứu chưa mở lịch đặt trên hệ thống.");
  try {
    validateDate(date);
  } catch (error) {
    throw httpError(400, error.message);
  }
  const subCourts =
    Array.isArray(court.subCourts) && court.subCourts.length
      ? court.subCourts
      : ["Sân 1"];
  const times = buildSlots(court.openMinute, court.closeMinute);
  const bookings = await Booking.find({
    court: court._id,
    date,
    ...occupiedBookingFilter(),
  })
    .populate("user", "name phone")
    .lean();
  const cellMap = new Map(
    bookings.map((b) => [`${b.subCourt || "Sân 1"}:${b.startMinute}`, b]),
  );
  const matrix = subCourts.map((subCourt) => ({
    subCourt,
    slots: times.map((startMinute) => {
      const booking = cellMap.get(`${subCourt}:${startMinute}`);
      const status = booking?.source === "tournament" ? "tournament" :
        booking?.source === "owner_lock" ? "locked" : booking ? "booked" : "free";
      return {
        startMinute,
        status,
        tournamentId: booking?.tournament || null,
        bookingId: booking?._id || null,
        bookingCode: booking?.bookingCode || "",
        bookingStatus: booking?.status || "",
        holdExpiresAt: booking?.holdExpiresAt || null,
        customerName: booking?.user?.name || "",
        customerPhone: booking?.user?.phone || "",
        paymentStatus: booking?.paymentStatus || "",
        createdAt: booking?.createdAt || null,
        paidAt: booking?.paidAt || null,
        cancellationRequestedAt: booking?.cancellationRequestedAt || null,
        cancelledAt: booking?.cancelledAt || null,
        note: booking?.note || "",
        price: booking?.price ?? getSlotPrice(court, date, startMinute),
      };
    }),
  }));
  return {
    court: {
      _id: court._id,
      name: court.name,
      sport: court.sport,
      openMinute: court.openMinute,
      closeMinute: court.closeMinute,
      subCourts,
    },
    date,
    subCourts,
    times,
    matrix,
  };
}

export async function createOwnerLocks({ court, userId, date, items, note = "", session: existingSession = null }) {
  if (court.directoryOnly && !court.acceptsBookingRequests) throw httpError(409, "Sân tra cứu chưa mở lịch đặt trên hệ thống.");
  if (typeof note !== "string" || note.trim().length > 200)
    throw httpError(400, "Ghi chú khóa giờ tối đa 200 ký tự.");
  const cleanNote = note.trim() || "Khóa lịch tại quầy";
  const validSubCourts = new Set(
    Array.isArray(court.subCourts) && court.subCourts.length
      ? court.subCourts
      : ["Sân 1"],
  );
  if (!Array.isArray(items) || !items.length || items.length > 48)
    throw httpError(400, "Vui lòng chọn từ 1 đến 48 khung giờ để khóa.");

  const seen = new Set();
  for (const item of items) {
    const subCourt = typeof item?.subCourt === "string" ? item.subCourt.trim() : "";
    if (!validSubCourts.has(subCourt))
      throw httpError(400, "Sân con không hợp lệ.");
    const key = `${subCourt}:${item?.startMinute}`;
    if (seen.has(key))
      throw httpError(400, "Danh sách khung giờ khóa bị trùng lặp.");
    seen.add(key);
  }
  try {
    validateBooking({
      date,
      starts: [...new Set(items.map((item) => item.startMinute))],
      openMinute: court.openMinute,
      closeMinute: court.closeMinute,
    });
  } catch (error) {
    throw httpError(400, error.message);
  }

  const session = existingSession || await mongoose.startSession();
  let locks;
  try {
    const insert = async () => {
      if (!existingSession) await releaseExpiredPendingBookings({ court: court._id, date }, { session });
      locks = await Booking.insertMany(
        items.map((item) => ({
          user: userId,
          court: court._id,
          subCourt: item.subCourt.trim(),
          date,
          startMinute: item.startMinute,
          price: 0,
          status: "confirmed",
          paymentStatus: "paid",
          source: "owner_lock",
          note: cleanNote,
        })),
        { session, ordered: true },
      );
    };
    if (existingSession) await insert();
    else await session.withTransaction(insert);
  } finally {
    if (!existingSession) await session.endSession();
  }
  return { locks };
}

export async function deleteOwnerLock({ lockId, allowedCourtIds, session = null, expected = null }) {
  if (!validateObjectId(lockId))
    throw httpError(404, "Không tìm thấy khung giờ đã khóa.");
  const deleted = await Booking.findOneAndDelete({
    _id: lockId,
    source: "owner_lock",
    status: "confirmed",
    ...(allowedCourtIds ? { court: { $in: allowedCourtIds } } : {}),
    ...(expected ? { date: expected.date, subCourt: expected.subCourt, startMinute: expected.startMinute } : {}),
  }).session(session);
  if (!deleted) throw httpError(404, "Không tìm thấy khung giờ đã khóa.");
  return { deletedId: lockId };
}

export async function resolveVenueBooking({ bookingId, manager, decision, checked }) {
  if (!validateObjectId(bookingId)) throw httpError(404, "Không tìm thấy yêu cầu đặt sân.");
  if (!["accept", "decline"].includes(decision) || (decision === "accept" && checked !== true))
    throw httpError(400, "Hãy xác nhận đã đối chiếu lịch và giá với sân.");
  return Court.db.transaction(async (session) => {
    const request = await Booking.findOne({ _id: bookingId, status: "requested", source: "online" }).session(session).lean();
    if (!request) throw httpError(404, "Không tìm thấy yêu cầu đặt sân.");
    const court = await Court.findOneAndUpdate({
      _id: request.court, directoryOnly: true, acceptsBookingRequests: true,
      ...(decision === "accept" && { active: true }),
      ...(manager.role === "owner" && { owner: manager._id }),
    }, { $inc: { __v: 1 } }, { session, timestamps: false }).lean();
    if (!court) throw httpError(404, "Không tìm thấy yêu cầu đặt sân thuộc quyền quản lý.");
    const group = { court: court._id, user: request.user, bookingCode: request.bookingCode, date: request.date, source: "online", status: "requested" };
    const now = new Date();
    if (decision === "decline") {
      await Booking.updateMany(group, { $set: { status: "cancelled", cancelledAt: now } }, { session });
      return { status: "cancelled" };
    }
    if (!getPaymentConfig().configured) throw httpError(503, "Chưa có cấu hình thanh toán cho đơn này.");
    if (!hasCatalogSchedule(court)) throw httpError(409, "Sân chưa có lịch và bảng giá hợp lệ.");
    const slots = await Booking.find(group).session(session).lean();
    const hours = new Set(buildSlots(court.openMinute, court.closeMinute));
    if (!slots.length || slots.some((slot) => !isFutureSlot(slot.date, slot.startMinute, now) ||
      !court.subCourts.includes(slot.subCourt) || !hours.has(slot.startMinute) || getSlotPrice(court, slot.date, slot.startMinute) !== slot.price)) {
      throw httpError(409, "Lịch hoặc giá đã thay đổi. Hãy từ chối yêu cầu này để khách chọn lại.");
    }
    await releaseExpiredPendingBookings({ court: court._id, date: request.date }, { session });
    const firstTime = Date.parse(`${request.date}T00:00:00+07:00`) + Math.min(...slots.map((slot) => slot.startMinute)) * 60000;
    await Booking.updateMany(group, { $set: { status: "pending_payment", venueConfirmedAt: now,
      holdExpiresAt: new Date(Math.min(now.getTime() + PAYMENT_HOLD_MS, firstTime)) } }, { session });
    return { status: "pending_payment" };
  });
}

export async function approveBookingDeposit({
  bookingId,
  manager,
  applyToGroup = true,
}) {
  if (!validateObjectId(bookingId))
    throw httpError(404, "Không tìm thấy lịch đặt.");
  let notifications = [];
  const result = await Booking.db.transaction(async (session) => {
    notifications = [];
    const active = { status: { $in: ["confirmed", "pending_payment"] }, source: customerBookingSource };
    const booking = await Booking.findOne({ _id: bookingId, ...active }).session(session).lean();
    if (!booking) throw httpError(404, "Không tìm thấy lịch đặt hợp lệ.");
    const court = await Court.updateOne({ _id: booking.court, ...(manager.role === "owner" && { owner: manager._id }) },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    if (!court.matchedCount) throw httpError(404, "Không tìm thấy lịch đặt hợp lệ.");
    const group = booking.bookingCode
      ? { court: booking.court, user: booking.user, bookingCode: booking.bookingCode }
      : { _id: booking._id };
    const items = await Booking.find({ ...group, ...active }).session(session).lean();
    if (!applyToGroup && items.length > 1 && items.some((item) => item.coupon))
      throw httpError(409, "Hãy đối soát toàn bộ đơn khi lịch đặt có mã giảm giá.");
    const targets = items.filter((item) => item.paymentStatus !== "paid" && (applyToGroup || String(item._id) === bookingId));
    const now = new Date();
    if (targets.some((item) => item.cancellationRequestedAt ||
      (item.status === "pending_payment" && !(item.holdExpiresAt > now))))
      throw httpError(409, "Đơn đang chờ hủy hoặc phiên thanh toán đã hết hạn.");
    if (targets.length) {
      await Booking.updateMany({ _id: { $in: targets.map((item) => item._id) } },
        { $set: { status: "confirmed", paymentStatus: "paid", paidAt: now, holdExpiresAt: null } }, { session });
      if (targets.length === items.filter((item) => item.paymentStatus !== "paid").length)
        notifications = await createNotificationsForBookings(items.map((item) => ({ ...item, status: "confirmed" })), "payment_confirmed", session);
    }
    return { approved: true, bookingCode: booking.bookingCode || "" };
  });
  publishBookingNotifications(notifications);
  return result;
}

export async function cancelManagedBooking({
  bookingId,
  manager,
  applyToGroup = true,
}) {
  if (!validateObjectId(bookingId))
    throw httpError(404, "Không tìm thấy lịch đặt.");
  let notifications = [];
  const result = await Booking.db.transaction(async (session) => {
    const active = { status: { $in: ["confirmed", "pending_payment"] }, source: customerBookingSource };
    const booking = await Booking.findOne({ _id: bookingId, ...active }).session(session).lean();
    if (!booking) throw httpError(404, "Không tìm thấy lịch đặt hợp lệ.");
    const court = await Court.updateOne({ _id: booking.court, ...(manager.role === "owner" && { owner: manager._id }) },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    if (!court.matchedCount) throw httpError(404, "Không tìm thấy lịch đặt hợp lệ.");
    if (booking.paymentStatus !== "paid" || !booking.cancellationRequestedAt)
      throw httpError(409, "Chỉ xác nhận hủy lịch đã thanh toán khi khách đã gửi yêu cầu.");

    const filter = {
      ...(applyToGroup && booking.bookingCode
        ? { court: booking.court, user: booking.user, bookingCode: booking.bookingCode }
        : { _id: booking._id }),
      ...active,
      paymentStatus: "paid",
      cancellationRequestedAt: { $ne: null },
    };
    const items = await Booking.find(filter).session(session).lean();
    const fields = { status: "cancelled", holdExpiresAt: null, cancelledAt: new Date(), cancellationApprovedBy: manager._id };
    await Booking.updateMany(filter, { $set: fields }, { session });
    notifications = await createNotificationsForBookings(items.map((item) => ({ ...item, ...fields })), "cancellation_confirmed", session);
    return { cancelled: items.length, bookingCode: booking.bookingCode || "" };
  });
  publishBookingNotifications(notifications);
  return result;
}

export async function buildRevenueStats({
  courtIds,
  activeCourtCount,
  courtId,
  range = "all",
}) {
  let targetIds = courtIds;
  if (courtId) {
    if (!validateObjectId(courtId)) throw httpError(400, "Sân không hợp lệ.");
    const matched = courtIds.find((id) => String(id) === courtId);
    if (!matched) throw httpError(404, "Không tìm thấy sân trong danh sách quản lý.");
    targetIds = [matched];
  }
  const now = new Date();
  const { today } = vietnamNowParts(now);
  const minDates = { today, "7d": shiftVietnamDate(-6, today), "30d": shiftVietnamDate(-29, today), month: `${today.slice(0, 7)}-01` };
  const minDate = Object.hasOwn(minDates, range) ? minDates[range] : "";

  const match = {
    court: { $in: targetIds },
    source: customerBookingSource,
    $or: [
      { status: "confirmed" },
      { status: "pending_payment", holdExpiresAt: { $gt: now }, cancellationRequestedAt: null },
    ],
    ...(minDate ? { date: { $gte: minDate, $lte: today } } : {}),
  };

  const [aggregated, recent] = await Promise.all([
    Booking.aggregate([
      { $match: match },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalBookings: { $sum: 1 },
                estimatedRevenue: { $sum: "$price" },
                paidRevenue: {
                  $sum: {
                    $cond: [{ $and: [{ $eq: ["$status", "confirmed"] }, { $eq: ["$paymentStatus", "paid"] }] }, "$price", 0],
                  },
                },
                paidBookings: {
                  $sum: {
                    $cond: [{ $and: [{ $eq: ["$status", "confirmed"] }, { $eq: ["$paymentStatus", "paid"] }] }, 1, 0],
                  },
                },
              },
            },
          ],
          daily: [
            {
              $group: {
                _id: "$date",
                bookings: { $sum: 1 },
                revenue: { $sum: "$price" },
              },
            },
            { $sort: { _id: -1 } },
            { $limit: 14 },
            { $sort: { _id: 1 } },
          ],
          byCourt: [
            {
              $group: {
                _id: "$court",
                bookings: { $sum: 1 },
                revenue: { $sum: "$price" },
              },
            },
            { $sort: { revenue: -1 } },
          ],
          byShift: [
            {
              $group: {
                _id: {
                  $switch: {
                    branches: [
                      { case: { $lt: ["$startMinute", 720] }, then: "morning" },
                      { case: { $lt: ["$startMinute", 900] }, then: "noon" },
                      { case: { $lt: ["$startMinute", 1080] }, then: "afternoon" },
                    ],
                    default: "evening",
                  },
                },
                bookings: { $sum: 1 },
                revenue: { $sum: "$price" },
              },
            },
          ],
        },
      },
    ]),
    Booking.find(match)
      .sort({ date: -1, startMinute: -1, _id: -1 })
      .limit(20)
      .populate("court", "name")
      .populate("user", "name phone")
      .lean(),
  ]);

  const facet = aggregated[0] || {};
  const summary = facet.summary?.[0];
  const dailySeries = (facet.daily || []).map((item) => ({
    date: item._id,
    bookings: item.bookings,
    revenue: item.revenue,
  }));
  const rawByCourt = facet.byCourt || [];
  const courtDocs = rawByCourt.length
    ? await Court.find({ _id: { $in: rawByCourt.map((item) => item._id) } })
        .select("name sport")
        .lean()
    : [];
  const courtMetaMap = new Map(courtDocs.map((c) => [String(c._id), c]));
  const courtBreakdown = rawByCourt.slice(0, 10).map((item) => ({
    courtId: String(item._id),
    name: courtMetaMap.get(String(item._id))?.name || "Sân thể thao",
    bookings: item.bookings,
    revenue: item.revenue,
  }));
  const sportMap = new Map();
  for (const item of rawByCourt) {
    const sport = courtMetaMap.get(String(item._id))?.sport || "Khác";
    const cur = sportMap.get(sport) || { sport, bookings: 0, revenue: 0 };
    cur.bookings += item.bookings;
    cur.revenue += item.revenue;
    sportMap.set(sport, cur);
  }
  const sportBreakdown = [...sportMap.values()].sort((a, b) => b.revenue - a.revenue);

  const SHIFT_DEFS = [
    { key: "morning", label: "Sáng", range: "05:00 – 11:30" },
    { key: "noon", label: "Trưa", range: "12:00 – 14:30" },
    { key: "afternoon", label: "Chiều", range: "15:00 – 17:30" },
    { key: "evening", label: "Tối", range: "18:00 – 23:30" },
  ];
  const shiftMap = new Map((facet.byShift || []).map((item) => [item._id, item]));
  const shiftBreakdown = SHIFT_DEFS.map((def) => ({
    ...def,
    bookings: shiftMap.get(def.key)?.bookings ?? 0,
    revenue: shiftMap.get(def.key)?.revenue ?? 0,
  }));

  const estimatedRevenue = summary?.estimatedRevenue ?? 0;
  const paidRevenue = summary?.paidRevenue ?? 0;
  const totalBookings = summary?.totalBookings ?? 0;
  const paidBookings = summary?.paidBookings ?? 0;
  return {
    courtCount: activeCourtCount,
    reportDate: today,
    totalBookings,
    estimatedRevenue,
    paidRevenue,
    paidBookings,
    pendingRevenue: estimatedRevenue - paidRevenue,
    pendingBookings: totalBookings - paidBookings,
    recent,
    dailySeries,
    courtBreakdown,
    sportBreakdown,
    shiftBreakdown,
  };
}
