import { Booking } from "../models/Booking.js";
import { Coupon } from "../models/Coupon.js";
import { httpError } from "./http.js";

const maxMoney = 2_400_000_000;
const codeFormat = /^[A-Z0-9][A-Z0-9_-]{2,23}$/;

export function normalizeCouponCode(value) {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || value.length > 32) throw httpError(400, "Mã giảm giá không hợp lệ.");
  const code = value.trim().toUpperCase();
  if (code && !codeFormat.test(code)) throw httpError(400, "Mã giảm giá phải có từ 3 đến 24 ký tự hợp lệ.");
  return code;
}

export function couponFields(input, current = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw httpError(400, "Thông tin mã không hợp lệ.");
  const read = (key, fallback) => Object.hasOwn(input, key) ? input[key] : current[key] ?? fallback;
  const code = normalizeCouponCode(read("code", ""));
  const rawLabel = read("label", code);
  const type = read("type", null);
  const value = read("value", null);
  if (!code || typeof rawLabel !== "string" || rawLabel.trim().length > 120 || !["percent", "fixed"].includes(type) ||
    !Number.isSafeInteger(value) || value < 1 || value > (type === "percent" ? 100 : maxMoney))
    throw httpError(400, "Vui lòng nhập mã, loại ưu đãi và mức giảm hợp lệ.");
  if (current.code && code !== current.code) throw httpError(400, "Mã đã tạo không thể đổi tên mã.");
  const date = (key) => {
    const raw = read(key, null);
    if (raw instanceof Date) return raw;
    if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(raw)) return new Date(NaN);
    return new Date(raw);
  };
  const startsAt = date("startsAt");
  const expiresAt = date("expiresAt");
  if (!(expiresAt > startsAt)) throw httpError(400, "Thời gian kết thúc phải sau thời gian bắt đầu.");
  const minSubtotal = read("minSubtotal", 0);
  const maxDiscount = read("maxDiscount", 0);
  const usageLimit = read("usageLimit", 0);
  const perUserLimit = read("perUserLimit", 0);
  const active = read("active", true);
  if ([minSubtotal, maxDiscount].some((amount) => !Number.isSafeInteger(amount) || amount < 0 || amount > maxMoney) ||
    [usageLimit, perUserLimit].some((limit) => !Number.isSafeInteger(limit) || limit < 0 || limit > 1_000_000) ||
    typeof active !== "boolean") throw httpError(400, "Điều kiện sử dụng mã không hợp lệ.");
  return { code, label: rawLabel.trim() || code, type, value, startsAt, expiresAt, minSubtotal, maxDiscount, usageLimit, perUserLimit, active };
}

export async function couponUsage(couponIds, { userId, now = new Date(), session } = {}) {
  const counts = await Booking.aggregate([
    { $match: { coupon: { $in: couponIds }, source: "online", $or: [
      { paymentStatus: "paid" },
      { status: "pending_payment", holdExpiresAt: { $gt: now } },
    ] } },
    { $group: { _id: { coupon: "$coupon", order: "$bookingCode", user: "$user" },
      paid: { $max: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] } } } },
    { $group: { _id: "$_id.coupon", usageCount: { $sum: 1 }, redeemedCount: { $sum: "$paid" },
      userCount: { $sum: { $cond: [{ $eq: ["$_id.user", userId ?? null] }, 1, 0] } } } },
  ]).session(session ?? null);
  return new Map(counts.map(({ _id, ...count }) => [String(_id), count]));
}

export async function quoteCoupon({ couponCode, subtotal, userId, now = new Date(), session }) {
  if (!couponCode) return { subtotal, discount: 0, total: subtotal, couponCode: "" };
  const filter = { code: couponCode, active: true, startsAt: { $lte: now }, expiresAt: { $gt: now } };
  // A write lock serializes reservations for this coupon across venues.
  const coupon = await (session
    ? Coupon.findOneAndUpdate(filter, { $inc: { reservationVersion: 1 } }, { session, timestamps: false })
    : Coupon.findOne(filter)).lean();
  if (!coupon) throw httpError(400, "Mã giảm giá không khả dụng hoặc đã hết hiệu lực.");
  if (subtotal < coupon.minSubtotal || subtotal <= 0) throw httpError(400, "Đơn chưa đạt giá trị tối thiểu để dùng mã này.");
  if (coupon.usageLimit || coupon.perUserLimit) {
    const counts = (await couponUsage([coupon._id], { userId, now, session })).get(String(coupon._id));
    if ((coupon.usageLimit && counts?.usageCount >= coupon.usageLimit) ||
      (coupon.perUserLimit && counts?.userCount >= coupon.perUserLimit))
      throw httpError(409, "Mã giảm giá đã hết lượt sử dụng.", "COUPON_EXHAUSTED");
  }
  const amount = coupon.type === "percent" ? Math.floor(subtotal * coupon.value / 100) : coupon.value;
  const discount = Math.min(subtotal, amount, coupon.maxDiscount || subtotal);
  if (!discount) throw httpError(400, "Mã giảm giá không áp dụng được cho số tiền này.");
  return { subtotal, discount, total: subtotal - discount, couponCode, couponId: coupon._id };
}

export function applyCouponToSlots(pricedSlots, quote) {
  if (!quote.couponId) return pricedSlots;
  let partsSubtotal = 0n;
  let distributed = 0;
  return pricedSlots.map((slot) => {
    partsSubtotal += BigInt(slot.price);
    const cumulative = Number(BigInt(quote.discount) * partsSubtotal / BigInt(quote.subtotal));
    const discount = cumulative - distributed;
    distributed = cumulative;
    return { ...slot, originalPrice: slot.price, price: slot.price - discount, coupon: quote.couponId, couponCode: quote.couponCode };
  });
}

export function bookingAmounts(items) {
  const amount = items.reduce((sum, item) => sum + item.price, 0);
  const subtotal = items.reduce((sum, item) => sum + (item.originalPrice ?? item.price), 0);
  return { amount, subtotal, discount: subtotal - amount, couponCode: items.find((item) => item.couponCode)?.couponCode || "" };
}
