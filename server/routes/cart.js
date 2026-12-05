import { Router } from "express";
import { User } from "../models/User.js";
import { Court, customerBookableCourt } from "../models/Court.js";
import { hasCatalogSchedule } from "../lib/catalog-schedule.js";
import { isLocalCourtImage } from "../lib/court-images.js";
import { Booking } from "../models/Booking.js";
import { requireAuth } from "../middleware/auth.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { buildSlots, getSlotPrice, validateDate } from "../lib/slots.js";
import { cartFingerprint, cartSlotKey, editableCartDrafts } from "../lib/cart-draft.js";
import { bookingAmounts } from "../lib/coupons.js";

const maxDrafts = 12;
const maxSlots = 48;
const scope = (userId) => ({ _id: userId, deletedAt: null });
const liveHolds = (user, now) => ({
  user, source: "online", status: "pending_payment", cancellationRequestedAt: null, holdExpiresAt: { $gt: now },
  bookingCode: { $type: "string", $ne: "" },
});
const slotCompare = (a, b) => a.subCourt.localeCompare(b.subCourt, "vi") || a.startMinute - b.startMinute;

export const cartRouter = Router();
cartRouter.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
cartRouter.use(requireAuth, (req, _res, next) => {
  if (req.authPortal !== "customer") return next(httpError(403, "Giỏ hàng chỉ dành cho phiên người chơi."));
  if (req.get("X-Cart-User") !== String(req.user._id))
    return next(httpError(409, "Tài khoản đăng nhập đã thay đổi. Vui lòng tải lại trang."));
  next();
});

async function readDraftAccount(userId, session = null) {
  const user = await User.findOne(scope(userId)).select("+cartDraft +cartDrafts").session(session).lean();
  if (!user) throw httpError(401, "Tài khoản không còn hoạt động.");
  return user;
}

function cartView(court, date, items) {
  const { priceRules, ...publicCourt } = court;
  if (court.directoryOnly && !isLocalCourtImage(court.imageUrl)) publicCourt.imageUrl = "";
  return { court: publicCourt, date, items: items.sort(slotCompare) };
}

cartRouter.get("/", async (req, res) => {
  const userId = req.user._id;
  const now = new Date();
  const [user, holds] = await Promise.all([
    readDraftAccount(userId),
    Booking.aggregate([
      { $match: liveHolds(userId, now) },
      { $group: {
        _id: { court: "$court", date: "$date", code: "$bookingCode" },
        holdExpiresAt: { $min: "$holdExpiresAt" },
        items: { $push: { subCourt: "$subCourt", startMinute: "$startMinute", price: "$price",
          originalPrice: "$originalPrice", couponCode: "$couponCode" } },
      } },
      { $sort: { holdExpiresAt: 1, "_id.code": 1 } },
    ]),
  ]);
  const drafts = editableCartDrafts(user);
  const courtIds = [...new Set([...drafts.map((item) => String(item.court)), ...holds.map((item) => String(item._id.court))])];
  const courts = await Court.find({ _id: { $in: courtIds }, ...customerBookableCourt })
    .select("name imageUrl sport pricePerHour priceRules subCourts address active directoryOnly").lean();
  const byId = new Map(courts.map((court) => [String(court._id), court]));
  const groups = [];
  const taken = new Map();
  for (const hold of holds) {
    const court = byId.get(String(hold._id.court));
    if (!court) continue;
    const { date, code } = hold._id;
    const groupKey = String(court._id) + "|" + date;
    const takenSlots = taken.get(groupKey) ?? new Set();
    hold.items.forEach((item) => takenSlots.add(cartSlotKey(item)));
    taken.set(groupKey, takenSlots);
    const items = hold.items.map((item) => ({ subCourt: item.subCourt, startMinute: item.startMinute, price: item.originalPrice ?? item.price }));
    const amounts = bookingAmounts(hold.items);
    groups.push({
      cart: cartView(court, date, items),
      checkout: { fingerprint: cartFingerprint(String(court._id), date, items), userId: String(userId), bookingCode: code,
        ...amounts, totalPrice: amounts.amount, holdExpiresAt: hold.holdExpiresAt, serverNow: now },
    });
  }
  for (const draft of drafts) {
    const court = byId.get(String(draft.court));
    if (!court?.active) continue;
    const takenSlots = taken.get(String(court._id) + "|" + draft.date);
    const items = draft.items.filter((item) => !takenSlots?.has(cartSlotKey(item))).map((item) => ({
      subCourt: item.subCourt, startMinute: item.startMinute, price: getSlotPrice(court, draft.date, item.startMinute),
    }));
    if (items.length) groups.push({ cart: cartView(court, draft.date, items), checkout: null });
  }
  const { cart = null, checkout = null } = groups[0] || {};
  res.json({ cart, checkout, groups });
});

function validateCartGroup(courtId, date) {
  if (typeof courtId !== "string" || !validateObjectId(courtId)) throw httpError(400, "Sân không hợp lệ.");
  try { validateDate(date); } catch (error) { throw httpError(400, error.message); }
}

async function mutateDrafts(userId, update) {
  await User.db.transaction(async (session) => {
    const user = await readDraftAccount(userId, session);
    const next = await update(editableCartDrafts(user), session);
    await User.updateOne(scope(userId), { $set: { cartDrafts: next }, $unset: { cartDraft: 1 } }, { session });
  });
}

cartRouter.put("/", async (req, res) => {
  const { courtId, date, items, merge = false } = req.body ?? {};
  validateCartGroup(courtId, date);
  const court = await Court.findOne({ _id: courtId, active: true, ...customerBookableCourt }).lean();
  if (!court || (court.directoryOnly && !hasCatalogSchedule(court))) throw httpError(404, "Sân không còn hoạt động.");
  if (!Array.isArray(items) || !items.length || items.length > maxSlots || typeof merge !== "boolean")
    throw httpError(400, "Danh sách khung giờ không hợp lệ.");
  const subCourts = new Set(court.subCourts?.length ? court.subCourts : ["Sân 1"]);
  const slots = new Set(buildSlots(court.openMinute, court.closeMinute));
  const unique = new Set();
  const cleanItems = items.map((item) => {
    if (typeof item?.subCourt !== "string" || !subCourts.has(item.subCourt) || !Number.isInteger(item.startMinute) || !slots.has(item.startMinute))
      throw httpError(400, "Khung giờ hoặc sân con không hợp lệ.");
    const key = cartSlotKey(item);
    if (unique.has(key)) throw httpError(400, "Danh sách khung giờ bị trùng lặp.");
    unique.add(key);
    return { subCourt: item.subCourt, startMinute: item.startMinute };
  });
  const id = String(court._id);
  await mutateDrafts(req.user._id, async (drafts, session) => {
    const remainingCourts = await Court.find({ _id: { $in: drafts.map((entry) => entry.court) }, active: true,
      ...customerBookableCourt }).select("_id").session(session).lean();
    const visibleIds = new Set(remainingCourts.map((entry) => String(entry._id)));
    const current = drafts.filter((entry) => visibleIds.has(String(entry.court)));
    const draft = current.find((item) => String(item.court) === id && item.date === date);
    const held = await Booking.find({ ...liveHolds(req.user._id, new Date()), court: court._id, date })
      .select("subCourt startMinute").session(session).lean();
    const heldSlots = new Set(held.map(cartSlotKey));
    const picked = [...new Map([...(merge ? draft?.items ?? [] : []), ...cleanItems]
      .filter((item) => !heldSlots.has(cartSlotKey(item))).map((item) => [cartSlotKey(item), item])).values()];
    const next = current.filter((item) => item !== draft);
    if (!picked.length) return next;
    if (next.length >= maxDrafts || picked.length > maxSlots)
      throw httpError(400, "Giỏ hỗ trợ tối đa 12 nhóm sân/ngày và 48 khung giờ trong mỗi nhóm.");
    next.push({ court: court._id, date, items: picked, fingerprint: cartFingerprint(id, date, picked) });
    return next;
  });
  res.json({ ok: true });
});

cartRouter.delete("/", async (req, res) => {
  const { courtId, date, subCourt, startMinute } = req.query;
  if ([courtId, date, subCourt, startMinute].every((item) => item === undefined)) {
    await User.updateOne(scope(req.user._id), { $unset: { cartDraft: 1, cartDrafts: 1 } });
    return res.status(204).end();
  }
  validateCartGroup(courtId, date);
  const removeSlot = subCourt !== undefined || startMinute !== undefined;
  if (removeSlot && (typeof subCourt !== "string" || !subCourt || subCourt.length > 40 ||
    typeof startMinute !== "string" || !/^\d{1,4}$/.test(startMinute)))
    throw httpError(400, "Khung giờ hoặc sân con không hợp lệ.");
  await mutateDrafts(req.user._id, (drafts) => drafts.flatMap((draft) => {
    if (String(draft.court) !== courtId.toLowerCase() || draft.date !== date) return [draft];
    if (!removeSlot) return [];
    const remaining = draft.items.filter((item) => item.subCourt !== subCourt || item.startMinute !== Number(startMinute));
    return remaining.length ? [{ ...draft, items: remaining, fingerprint: cartFingerprint(String(draft.court), draft.date, remaining) }] : [];
  }));
  res.status(204).end();
});
