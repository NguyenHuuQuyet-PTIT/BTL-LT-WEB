import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import crypto from "node:crypto";
import { Booking, PAYMENT_HOLD_MS, customerBookingSource, releaseExpiredPendingBookings } from "../models/Booking.js";
import { Court, customerBookableCourt } from "../models/Court.js";
import { hasCatalogSchedule } from "../lib/catalog-schedule.js";
import { isLocalCourtImage } from "../lib/court-images.js";
import { User } from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { getSlotPrice, isFutureSlot, validateBooking, vietnamNowParts } from "../lib/slots.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { generateDynamicVietQrDataUrl, getPaymentConfig } from "../lib/vietqr.js";
import { createNotificationsForBookings, publishBookingNotifications } from "../lib/booking-notifications.js";
import { cartFingerprint } from "../lib/cart-draft.js";
import { applyCouponToSlots, bookingAmounts, normalizeCouponCode, quoteCoupon } from "../lib/coupons.js";

const bookingCodePattern = /^MD-(?:[A-F0-9]{6}|[A-F0-9]{16})$/;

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
const quoteLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 90, standardHeaders: "draft-8", legacyHeaders: false });
bookingsRouter.use(requireAuth, (req, _res, next) => {
  if (req.authPortal !== "customer") return next(httpError(403, "Chỉ dùng phiên khách hàng để đặt sân."));
  if (req.get("X-Cart-User") && req.get("X-Cart-User") !== String(req.user._id))
    return next(httpError(409, "Tài khoản đăng nhập đã thay đổi. Vui lòng tải lại trang."));
  next();
});

bookingsRouter.get("/mine", async (req, res) => {
  const now = new Date();
  const { today, currentMinute } = vietnamNowParts(now);
  const filter = {
    user: req.user._id,
    $or: [
      { status: { $ne: "pending_payment" } },
      { status: "pending_payment", holdExpiresAt: { $gt: now } },
      { status: "pending_payment", cancellationRequestedAt: { $ne: null } },
      { status: "pending_payment", venueConfirmedAt: { $ne: null } },
    ],
    source: customerBookingSource,
  };
  const liveSlot = { status: { $in: ["confirmed", "pending_payment", "requested"] }, $or: [
    { date: { $gt: today } }, { date: today, startMinute: { $gt: currentMinute - 30 } },
  ] };
  const load = (criteria, direction, limit) => Booking.find(criteria).sort({ date: direction, startMinute: direction, _id: direction })
    .limit(limit).populate("court", "name sport city district address imageUrl contactPhone active directoryOnly").lean();
  const limit = 200;
  const bookings = await load({ $and: [filter, liveSlot] }, 1, limit);
  if (bookings.length < limit) bookings.push(...await load({ ...filter, $nor: [liveSlot] }, -1, limit - bookings.length));
  for (const { court } of bookings) {
    if (court?.directoryOnly && !isLocalCourtImage(court.imageUrl)) court.imageUrl = "";
  }
  res.json({ bookings });
});

async function readBookingSelection(body) {
  const { courtId, date, starts, subCourt, items } = body ?? {};
  if (!validateObjectId(courtId)) throw httpError(400, "Sân không hợp lệ.");
  const court = await Court.findOne({ _id: courtId, active: true, ...customerBookableCourt }).lean();
  if (!court || (court.directoryOnly && !hasCatalogSchedule(court))) throw httpError(404, "Sân không còn hoạt động.");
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
    if (starts.length > 48 || new Set(starts).size !== starts.length)
      throw httpError(400, "Danh sách khung giờ bị trùng lặp hoặc vượt quá 48 khung.");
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
  return { court, date, requestedItems: requestedItems.map((item) => ({ ...item, price: getSlotPrice(court, date, item.startMinute) })) };
}

bookingsRouter.post("/quote", quoteLimit, async (req, res) => {
  const couponCode = normalizeCouponCode(req.body?.couponCode);
  const { requestedItems } = await readBookingSelection(req.body);
  const subtotal = requestedItems.reduce((sum, item) => sum + item.price, 0);
  const { couponId, ...quote } = await quoteCoupon({ couponCode, subtotal, userId: req.user._id });
  res.json(quote);
});

bookingsRouter.post("/", bookingLimit, async (req, res) => {
  if (!req.user.emailVerified && !req.user.phoneVerified) {
    const error = httpError(403, "Hãy xác thực email hoặc số điện thoại trước khi đặt sân.");
    error.code = "VERIFICATION_REQUIRED";
    throw error;
  }
  const { note = "", expectedAmount } = req.body ?? {};
  if (typeof note !== "string" || note.trim().length > 200) throw httpError(400, "Ghi chú tối đa 200 ký tự.");
  const couponCode = normalizeCouponCode(req.body?.couponCode);
  const { court, date, requestedItems } = await readBookingSelection(req.body);
  const draftFingerprint = cartFingerprint(String(court._id), date, requestedItems);
  const subtotal = requestedItems.reduce((sum, item) => sum + item.price, 0);
  if (expectedAmount !== undefined && (!Number.isSafeInteger(expectedAmount) || expectedAmount < 0))
    throw httpError(400, "Số tiền thanh toán không hợp lệ.");

  const paymentConfig = getPaymentConfig();
  const canAcceptPayment = paymentConfig.configured && paymentConfig.webhookEnabled;
  const newCode = `MD-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
  let bookingCode = newCode;
  let holdExpiresAt = null;
  let requiresPayment = false;
  let reusedHold = false;
  const session = await mongoose.startSession();
  let bookings;
  let notifications = [];
  try {
    await session.withTransaction(async () => {
      notifications = [];
      reusedHold = false;
      bookingCode = newCode;
      // Serialize new bookings with court edits and visibility changes.
      const currentCourt = await Court.updateOne(
        { _id: court._id, active: true, ...customerBookableCourt, updatedAt: court.updatedAt ?? null },
        { $inc: { __v: 1 } },
        { session, timestamps: false },
      );
      if (!currentCourt.matchedCount) throw httpError(409, "Thông tin sân vừa thay đổi. Hãy tải lại để kiểm tra trước khi đặt.");
      const now = new Date();
      await releaseExpiredPendingBookings({ court: court._id, date }, { session });
      const existingPending = await Booking.find({
        user: req.user._id, court: court._id, date, status: "pending_payment", source: "online",
        holdExpiresAt: { $gt: now }, cancellationRequestedAt: null,
      }).sort({ subCourt: 1, startMinute: 1 }).session(session).lean();
      if (existingPending.length) {
        const codes = new Set(existingPending.map((item) => item.bookingCode));
        if (codes.size !== 1 || !existingPending[0].bookingCode ||
          cartFingerprint(String(court._id), date, existingPending) !== draftFingerprint ||
          (existingPending[0].couponCode || "") !== couponCode)
          throw httpError(409, "Bạn có đơn chờ thanh toán tại sân này. Hãy xử lý đơn đó trước khi đổi khung giờ hoặc mã giảm giá.");
        if (!canAcceptPayment) throw httpError(503, "Thanh toán VietQR tạm thời chưa sẵn sàng.");
        if (await Booking.exists({ user: req.user._id, court: court._id, bookingCode: existingPending[0].bookingCode,
          status: "confirmed", paymentStatus: "paid" }).session(session))
          throw httpError(409, "Đơn đã được đối soát một phần. Hãy liên hệ quản lý trước khi chuyển khoản thêm.");
        bookings = existingPending;
        bookingCode = existingPending[0].bookingCode;
        holdExpiresAt = existingPending[0].holdExpiresAt;
        requiresPayment = true;
        reusedHold = true;
        await User.updateOne(
          { _id: req.user._id, deletedAt: null, "cartDraft.fingerprint": draftFingerprint },
          { $set: { "cartDraft.bookingCode": bookingCode } }, { session },
        );
        return;
      }
      const quote = await quoteCoupon({ couponCode, subtotal, userId: req.user._id, now, session });
      if (expectedAmount !== undefined && quote.total !== expectedAmount)
        throw httpError(409, "Giá sân hoặc mức ưu đãi đã thay đổi. Hãy xem lại số tiền trước khi tiếp tục.");
      if (quote.total > 0 && !canAcceptPayment)
        throw httpError(503, "Thanh toán VietQR tạm thời chưa sẵn sàng.");
      requiresPayment = quote.total > 0;
      const confirmedFree = !requiresPayment;
      const firstTime = Date.parse(`${date}T00:00:00+07:00`) + Math.min(...requestedItems.map((item) => item.startMinute)) * 60000;
      if (firstTime <= now.getTime()) throw httpError(409, "Một khung giờ đã bắt đầu. Hãy chọn lại lịch.");
      holdExpiresAt = requiresPayment ? new Date(Math.min(now.getTime() + PAYMENT_HOLD_MS, firstTime)) : null;
      bookings = await Booking.insertMany(
        applyCouponToSlots(requestedItems, quote).map((item) => ({
          ...item,
          user: req.user._id,
          court: court._id,
          date,
          status: requiresPayment ? "pending_payment" : "confirmed",
          holdExpiresAt,
          bookingCode,
          paymentStatus: confirmedFree ? "paid" : "unpaid",
          ...(confirmedFree && { paidAt: now }),
          source: "online",
          note: note.trim(),
        })),
        { session, ordered: true },
      );
      await User.updateOne(
        { _id: req.user._id, deletedAt: null, "cartDraft.fingerprint": draftFingerprint },
        requiresPayment ? { $set: { "cartDraft.bookingCode": bookingCode } } : { $unset: { cartDraft: 1 } },
        { session },
      );
      notifications = await createNotificationsForBookings(bookings, "booking_created", session);
    });
  } finally {
    await session.endSession();
  }
  publishBookingNotifications(notifications);

  const amounts = bookingAmounts(bookings);
  if (requiresPayment) {
    const qr = await generateDynamicVietQrDataUrl({
      amount: amounts.amount,
      bookingCode,
    });
    return res.status(reusedHold ? 200 : 201).json({
      bookingCode,
      bookings,
      requiresPayment: true,
      holdExpiresAt,
      payment: {
        ...qr,
        ...amounts,
        status: "pending_payment",
        paymentStatus: bookings.some((item) => item.paymentStatus === "pending_review") ? "pending_review" : "unpaid",
        paidAt: null,
        holdExpiresAt,
        serverNow: new Date(),
      },
    });
  }

  res.status(201).json({ bookingCode, bookings, requiresPayment: false, ...amounts });
});

async function loadBookingPayment(code, userId) {
  if (!bookingCodePattern.test(code))
    throw httpError(400, "Mã đơn đặt sân không hợp lệ.");
  const items = await Booking.find({
    user: userId,
    bookingCode: code,
    status: { $in: ["confirmed", "pending_payment"] },
    source: customerBookingSource,
  }).lean();
  if (!items.length) {
    const cancelled = await Booking.exists({ user: userId, bookingCode: code, status: "cancelled", source: customerBookingSource });
    if (cancelled) throw httpError(410, "Giữ chỗ đã hủy hoặc hết hạn.");
    throw httpError(404, "Không tìm thấy đơn đặt sân.");
  }
  if (items.some((item) => item.cancellationRequestedAt))
    throw httpError(409, "Đơn đang chờ xác nhận hủy, không thể mở thanh toán.");

  const hasPending = items.some((item) => item.status === "pending_payment");
  const holdExpiresAt = items.find((item) => item.holdExpiresAt)?.holdExpiresAt || null;
  if (hasPending && holdExpiresAt && new Date(holdExpiresAt) <= new Date()) {
    await releaseExpiredPendingBookings({ user: userId, bookingCode: code });
    throw httpError(
      410,
      "Phiên giữ chỗ thanh toán đã hết hạn. Vui lòng tạo lại mã QR trong giỏ hàng.",
    );
  }

  const statuses = new Set(items.map((item) => item.paymentStatus || "unpaid"));
  const paymentStatus = statuses.size === 1 && statuses.has("paid")
    ? "paid"
    : statuses.has("paid") ? "partial"
    : statuses.has("pending_review")
      ? "pending_review"
      : "unpaid";
  const orderStatus = hasPending ? "pending_payment" : "confirmed";
  const paidAt = items.find((item) => item.paidAt)?.paidAt || null;
  return {
    bookingCode: code,
    ...bookingAmounts(items),
    status: orderStatus,
    paymentStatus,
    paidAt,
    holdExpiresAt,
    serverNow: new Date(),
  };
}

bookingsRouter.get("/group/:code/payment/status", async (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  res.json(await loadBookingPayment(code, req.user._id));
});

bookingsRouter.get("/group/:code/payment", async (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  const payment = await loadBookingPayment(code, req.user._id);
  if (["paid", "partial"].includes(payment.paymentStatus)) return res.json(payment);
  const config = getPaymentConfig();
  if (!config.configured || !config.webhookEnabled) throw httpError(503, "Thanh toán VietQR tạm thời chưa sẵn sàng.");
  const qr = await generateDynamicVietQrDataUrl({ amount: payment.amount, bookingCode: code });
  res.json({ ...qr, ...payment, serverNow: new Date() });
});

bookingsRouter.patch("/group/:code/deposit-claim", claimLimit, async (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!bookingCodePattern.test(code))
    throw httpError(400, "Mã đơn đặt sân không hợp lệ.");
  const session = await mongoose.startSession();
  let notifications = [];
  try {
    await session.withTransaction(async () => {
      const existing = await Booking.find({
        user: req.user._id, bookingCode: code,
        status: { $in: ["confirmed", "pending_payment"] }, source: customerBookingSource,
      }).session(session).lean();
      if (!existing.length) throw httpError(404, "Không tìm thấy đơn đặt sân.");
      if (existing.some((item) => item.cancellationRequestedAt))
        throw httpError(409, "Đơn đang chờ xác nhận hủy.");
      const now = new Date();
      if (existing.some((item) => item.status === "pending_payment" && !(item.holdExpiresAt > now)))
        throw httpError(410, "Phiên giữ chỗ thanh toán đã hết hạn.");
      const targets = existing.filter((item) => item.paymentStatus === "unpaid");
      notifications = [];
      if (targets.length) {
        await Booking.updateMany({ _id: { $in: targets.map((item) => item._id) }, paymentStatus: "unpaid", cancellationRequestedAt: null },
          { $set: { paymentStatus: "pending_review" } }, { session });
        notifications = await createNotificationsForBookings(targets, "payment_claimed", session);
      }
    });
  } finally {
    await session.endSession();
  }
  publishBookingNotifications(notifications);
  const bookings = await Booking.find({
    user: req.user._id,
    bookingCode: code,
    source: customerBookingSource,
  })
    .sort({ startMinute: 1 })
    .lean();
  res.json({ bookingCode: code, bookings });
});

async function cancelCustomerBookings(user, { bookingId, code }) {
  let notifications = [];
  const result = await Booking.db.transaction(async (session) => {
    notifications = [];
    const scope = { user, source: customerBookingSource };
    const target = bookingId ? await Booking.findOne({ ...scope, _id: bookingId }).session(session).lean() : null;
    if (bookingId && !target) throw httpError(404, "Không tìm thấy lịch đặt.");
    const bookingCode = target?.bookingCode || code || "";
    // A hold has one QR amount, so canceling one of its unpaid slots releases the entire unpaid hold.
    const entireOrder = !target || (target.status === "pending_payment" && bookingCode);
    const items = entireOrder ? await Booking.find({ ...scope, bookingCode, ...(target && { court: target.court }) })
      .session(session).lean() : [target];
    if (!items.length) throw httpError(404, "Không tìm thấy đơn đặt sân.");
    if (new Set(items.map((item) => String(item.court))).size !== 1)
      throw httpError(409, "Không xác định được đơn đặt sân.");

    const now = new Date();
    const active = items.filter((item) => ["confirmed", "pending_payment", "requested"].includes(item.status));
    if (active.some((item) => !isFutureSlot(item.date, item.startMinute, now)))
      throw httpError(400, "Không thể hủy đơn có khung giờ đã bắt đầu.");
    const unpaid = active.filter((item) => item.paymentStatus !== "paid");
    const paid = active.filter((item) => item.paymentStatus === "paid" && !item.cancellationRequestedAt &&
      (!target || String(item._id) === bookingId));
    if (!unpaid.length && !paid.length) throw httpError(409, "Lịch đã hủy hoặc đã gửi yêu cầu hủy.");

    const cancelledFields = { status: "cancelled", holdExpiresAt: null, cancelledAt: now };
    if (unpaid.length) {
      await Booking.updateMany({ _id: { $in: unpaid.map((item) => item._id) }, paymentStatus: { $ne: "paid" } },
        { $set: cancelledFields }, { session });
      notifications.push(...await createNotificationsForBookings(unpaid.map((item) => ({ ...item, ...cancelledFields })), "hold_cancelled", session));
    }
    if (paid.length) {
      await Booking.updateMany({ _id: { $in: paid.map((item) => item._id) }, paymentStatus: "paid", cancellationRequestedAt: null },
        { $set: { cancellationRequestedAt: now } }, { session });
      notifications.push(...await createNotificationsForBookings(paid, "cancellation_requested", session));
    }
    if (bookingCode) await User.updateOne({ _id: user, "cartDraft.bookingCode": bookingCode }, { $unset: { cartDraft: 1 } }, { session });

    const booking = target && (target.paymentStatus === "paid"
      ? { ...target, cancellationRequestedAt: now } : { ...target, ...cancelledFields });
    return { bookingCode, requested: paid.length, cancelled: unpaid.length, ...(booking && { booking }) };
  });
  publishBookingNotifications(notifications);
  return result;
}

bookingsRouter.patch("/group/:code/cancel", async (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!bookingCodePattern.test(code))
    throw httpError(400, "Mã đơn đặt sân không hợp lệ.");
  res.json(await cancelCustomerBookings(req.user._id, { code }));
});

bookingsRouter.patch("/:id/cancel", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy lịch đặt.");
  res.json(await cancelCustomerBookings(req.user._id, { bookingId: req.params.id }));
});

bookingsRouter.put("/:id", (_req, _res, next) => {
  next(httpError(403, "Chỉ quản trị viên được đổi giờ sau khi đặt sân."));
});
