import { Router } from "express";
import { User } from "../models/User.js";
import { Court, customerBookableCourt } from "../models/Court.js";
import { hasCatalogSchedule } from "../lib/catalog-schedule.js";
import { isLocalCourtImage } from "../lib/court-images.js";
import { Booking } from "../models/Booking.js";
import { requireAuth } from "../middleware/auth.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { buildSlots, getSlotPrice, validateDate } from "../lib/slots.js";
import { cartFingerprint } from "../lib/cart-draft.js";
import { bookingAmounts } from "../lib/coupons.js";

export const cartRouter = Router();
cartRouter.use(requireAuth, (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (req.authPortal !== "customer") return next(httpError(403, "Giỏ hàng chỉ dành cho phiên người chơi."));
  if (req.get("X-Cart-User") !== String(req.user._id))
    return next(httpError(409, "Tài khoản đăng nhập đã thay đổi. Vui lòng tải lại trang."));
  next();
});

async function pendingGroup(userId, draft) {
  const match = {
    user: userId, court: draft.court, date: draft.date, source: "online",
    ...(draft.bookingCode ? { bookingCode: draft.bookingCode } : {
      status: "pending_payment", cancellationRequestedAt: null, holdExpiresAt: { $gt: new Date() },
    }),
  };
  const bookings = await Booking.find(match).sort({ createdAt: -1 }).lean();
  const groups = new Map();
  for (const booking of bookings) {
    if (!booking.bookingCode) continue;
    const group = groups.get(booking.bookingCode) || [];
    group.push(booking);
    groups.set(booking.bookingCode, group);
  }
  return [...groups.values()].find((items) =>
    cartFingerprint(String(draft.court), draft.date, items) === draft.fingerprint,
  ) || [];
}

cartRouter.get("/", async (req, res) => {
  const user = await User.findOne({ _id: req.user._id, deletedAt: null }).select("+cartDraft").lean();
  if (!user) throw httpError(401, "Tài khoản không còn hoạt động.");
  let draft = user.cartDraft;
  if (!draft) {
    const latest = await Booking.findOne({
      user: req.user._id, source: "online", status: "pending_payment",
      cancellationRequestedAt: null, holdExpiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 }).lean();
    if (!latest?.bookingCode) return res.json({ cart: null, checkout: null });
    const items = await Booking.find({
      user: req.user._id, court: latest.court, date: latest.date, bookingCode: latest.bookingCode,
      source: "online", status: "pending_payment", cancellationRequestedAt: null, holdExpiresAt: { $gt: new Date() },
    }).lean();
    if (!items.length) return res.json({ cart: null, checkout: null });
    draft = { court: latest.court, date: latest.date, items, bookingCode: latest.bookingCode,
      fingerprint: cartFingerprint(String(latest.court), latest.date, items) };
  }

  const court = await Court.findOne({ _id: draft.court, ...customerBookableCourt })
    .select("name imageUrl sport pricePerHour priceRules subCourts address active directoryOnly").lean();
  if (!court) return res.json({ cart: null, checkout: null });
  const bookings = await pendingGroup(req.user._id, draft);
  if (draft.bookingCode && bookings.length && (bookings.some((item) => item.cancellationRequestedAt) || bookings.every((item) =>
    item.status === "cancelled" || item.status === "confirmed",
  ))) {
    await User.updateOne({ _id: req.user._id, "cartDraft.fingerprint": draft.fingerprint, "cartDraft.bookingCode": draft.bookingCode }, { $unset: { cartDraft: 1 } });
    return res.json({ cart: null, checkout: null });
  }
  const heldItems = bookings.filter((item) => item.status === "pending_payment");
  const activeHold = heldItems.length && bookings.every((item) => !item.cancellationRequestedAt) &&
    heldItems.every((item) => item.holdExpiresAt && new Date(item.holdExpiresAt) > new Date());
  if (!court.active && !activeHold) return res.json({ cart: null, checkout: null });
  const priceBySlot = new Map(bookings.map((item) => [`${item.subCourt}:${item.startMinute}`, item.originalPrice ?? item.price]));
  const items = draft.items.map((item) => ({
    subCourt: item.subCourt,
    startMinute: item.startMinute,
    price: activeHold ? priceBySlot.get(`${item.subCourt}:${item.startMinute}`) : getSlotPrice(court, draft.date, item.startMinute),
  })).sort((a, b) => a.subCourt.localeCompare(b.subCourt, "vi") || a.startMinute - b.startMinute);
  const { priceRules, ...publicCourt } = court;
  if (court.directoryOnly && !isLocalCourtImage(court.imageUrl)) publicCourt.imageUrl = "";
  const cart = { court: publicCourt, date: draft.date, items };
  const amounts = activeHold ? bookingAmounts(bookings) : null;
  const checkout = activeHold ? {
    fingerprint: draft.fingerprint,
    userId: String(req.user._id),
    bookingCode: bookings[0].bookingCode,
    ...amounts,
    totalPrice: amounts.amount,
    holdExpiresAt: heldItems.reduce((earliest, item) => new Date(item.holdExpiresAt) < new Date(earliest) ? item.holdExpiresAt : earliest, heldItems[0].holdExpiresAt),
    serverNow: new Date(),
  } : null;
  res.json({ cart, checkout });
});

cartRouter.put("/", async (req, res) => {
  const { courtId, date, items } = req.body ?? {};
  if (typeof courtId !== "string" || !validateObjectId(courtId)) throw httpError(400, "Sân không hợp lệ.");
  try { validateDate(date); } catch (error) { throw httpError(400, error.message); }
  const court = await Court.findOne({ _id: courtId, active: true, ...customerBookableCourt }).lean();
  if (!court || (court.directoryOnly && !hasCatalogSchedule(court))) throw httpError(404, "Sân không còn hoạt động.");
  if (!Array.isArray(items) || !items.length || items.length > 48) throw httpError(400, "Danh sách khung giờ không hợp lệ.");
  const subCourts = new Set(court.subCourts?.length ? court.subCourts : ["Sân 1"]);
  const slots = new Set(buildSlots(court.openMinute, court.closeMinute));
  const seen = new Set();
  const cleanItems = items.map((item) => {
    if (typeof item?.subCourt !== "string" || !subCourts.has(item.subCourt) || !Number.isInteger(item.startMinute) || !slots.has(item.startMinute))
      throw httpError(400, "Khung giờ hoặc sân con không hợp lệ.");
    const key = `${item.subCourt}:${item.startMinute}`;
    if (seen.has(key)) throw httpError(400, "Danh sách khung giờ bị trùng lặp.");
    seen.add(key);
    return { subCourt: item.subCourt, startMinute: item.startMinute };
  });
  const fingerprint = cartFingerprint(courtId, date, cleanItems);
  const updated = await User.updateOne({ _id: req.user._id, deletedAt: null }, [{ $set: { cartDraft: {
    court: court._id,
    date: { $literal: date },
    items: { $literal: cleanItems },
    fingerprint: { $literal: fingerprint },
    bookingCode: { $cond: [
      { $eq: ["$cartDraft.fingerprint", { $literal: fingerprint }] },
      { $ifNull: ["$cartDraft.bookingCode", ""] },
      "",
    ] },
  } } }]);
  if (!updated.matchedCount) throw httpError(401, "Tài khoản không còn hoạt động.");
  res.json({ ok: true });
});

cartRouter.delete("/", async (req, res) => {
  await User.updateOne({ _id: req.user._id, deletedAt: null }, { $unset: { cartDraft: 1 } });
  res.status(204).end();
});
