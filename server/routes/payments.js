import crypto from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { Booking, customerBookingSource } from "../models/Booking.js";
import { BookingPaymentReceipt } from "../models/BookingPaymentReceipt.js";
import { httpError } from "../lib/http.js";
import { getPaymentConfig, resolveBankInfo } from "../lib/vietqr.js";
import { createDonation, getDonationCodes, getDonationStatus, settleDonation } from "../lib/donations.js";
import { createNotificationsForBookings, publishBookingNotifications } from "../lib/booking-notifications.js";

export const paymentsRouter = Router();

const webhookLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Quá nhiều yêu cầu webhook." },
});

const donationStartLimit = rateLimit({ windowMs: 10 * 60 * 1000, limit: 12, standardHeaders: "draft-8", legacyHeaders: false });
const donationStatusLimit = rateLimit({ windowMs: 60 * 1000, limit: 90, standardHeaders: "draft-8", legacyHeaders: false });

function extractWebhookToken(req) {
  const authHeader = String(req.get("authorization") || "").trim();
  if (/^(?:Apikey|Bearer)\s+/i.test(authHeader)) {
    return authHeader.replace(/^(?:Apikey|Bearer)\s+/i, "").trim();
  }
  return (
    String(req.get("x-webhook-secret") || "").trim() ||
    String(req.get("secure-token") || "").trim()
  );
}

function timingSafeMatch(expected, actual) {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sortObjDataByKey(obj) {
  if (obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(sortObjDataByKey);
  return Object.keys(obj)
    .sort()
    .reduce((sorted, key) => {
      sorted[key] = sortObjDataByKey(obj[key]);
      return sorted;
    }, {});
}

function verifyCassoV2Signature(req, secret) {
  const header = String(req.get("x-casso-signature") || "").trim();
  if (!header || !req.body || req.body.data === undefined) return false;
  let timestamp = "";
  let receivedSignature = "";
  for (const part of header.split(",")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key === "t") timestamp = val;
    else if (key === "v1") receivedSignature = val.toLowerCase();
  }
  const numericTs = Number(timestamp);
  if (!timestamp || !receivedSignature || !Number.isFinite(numericTs)) {
    return false;
  }
  // Casso timestamp may be ms (13 digits) or seconds (10 digits); reject stale signatures (>10 minutes).
  const tsMs = timestamp.length <= 10 ? numericTs * 1000 : numericTs;
  if (Math.abs(Date.now() - tsMs) > 10 * 60 * 1000) return false;

  const sortedData = sortObjDataByKey(req.body.data);
  const messageToSign = `${timestamp}.${JSON.stringify(sortedData)}`;
  const computedSignature = crypto
    .createHmac("sha512", secret)
    .update(messageToSign)
    .digest("hex")
    .toLowerCase();
  return timingSafeMatch(computedSignature, receivedSignature);
}

function parseAmountFromNotification(rawText) {
  const text = String(rawText || "");
  if (!text) return 0;
  const match =
    /\+\s*([0-9][0-9.,]{2,})(?:\s*(?:vnd|vnđ|đ|d\b))?/i.exec(text) ||
    /(?:nhận(?:\s+được)?|cộng|tăng|chuyển đến)[:\s]+\+?([0-9][0-9.,]{2,})(?:\s*(?:vnd|vnđ|đ))/i.exec(text);
  if (!match) return 0;
  const cleaned = match[1].replace(/[.,]00$/, "").replace(/[.,\s]/g, "");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function normalizeTransactions(body) {
  if (!body || typeof body !== "object") return [];
  if (Object.hasOwn(body, "gateway") || Object.hasOwn(body, "accountNumber")) {
    const config = getPaymentConfig();
    const recipientBin = typeof body.gateway === "string" ? resolveBankInfo(body.gateway.replace(/[\s-]+/g, ""))?.bin : null;
    const validRecipient = config.configured && recipientBin === config.bankBin &&
      typeof body.accountNumber === "string" && body.accountNumber.replace(/\s+/g, "") === config.accountNo;
    const validTransfer = Number.isSafeInteger(body.id) && body.id > 0 && Number.isSafeInteger(body.transferAmount);
    return [{
      isCredit: body.transferType === "in",
      amount: body.transferAmount,
      content: [body.content, body.code].filter((value) => typeof value === "string").join(" "),
      invalid: !validRecipient ? "recipient_mismatch" : !validTransfer ? "invalid_transfer" : undefined,
      provider: "sepay",
      transferId: body.id,
      ref: String(body.referenceCode || body.id || ""),
    }];
  }
  // Casso V1 array format: { error: 0, data: [{ amount, description, id, ... }] }
  if (Array.isArray(body.data)) {
    return body.data.map((item) => ({
      isCredit: Number(item?.amount) > 0,
      amount: Number(item?.amount || 0),
      content: String(item?.description || item?.content || ""),
      ref: String(item?.reference || item?.tid || item?.id || item?.referenceCode || ""),
      provider: "casso",
      transferId: item?.id || item?.reference || item?.tid || item?.referenceCode,
    }));
  }
  // Casso V2 single object format: { error: 0, data: { id, reference, description, amount, ... } }
  if (body.data && typeof body.data === "object") {
    const item = body.data;
    return [
      {
        isCredit: Number(item.amount) > 0,
        amount: Number(item.amount || 0),
        content: String(item.description || item.content || ""),
        ref: String(item.reference || item.tid || item.id || item.referenceCode || ""),
        provider: "casso",
        transferId: item.id || item.reference || item.tid || item.referenceCode,
      },
    ];
  }
  // Android Notification Forwarder (MacroDroid / Tasker / SMS Forwarder) raw notification text
  const rawText = String(body.text || body.rawText || body.message || "").trim();
  const explicitAmount = Number(body.transferAmount ?? body.amount ?? 0);
  if (rawText && (!Number.isFinite(explicitAmount) || explicitAmount <= 0)) {
    const parsedAmount = parseAmountFromNotification(rawText);
    return [
      {
        isCredit: parsedAmount > 0,
        amount: parsedAmount,
        content: rawText,
        ref: String(body.referenceCode || body.referenceNumber || body.id || "ANDROID-NOTIF"),
        provider: "legacy",
        transferId: body.referenceCode || body.referenceNumber || body.id,
      },
    ];
  }
  // Legacy root object formats, including Pay2S.
  const txType = body.transferType ?? body.type;
  const isCredit = txType
    ? ["in"].includes(String(txType).trim().toLowerCase())
    : explicitAmount > 0;
  const content = [body.content, body.description, body.code, rawText]
    .filter((v) => typeof v === "string" && v.trim())
    .join(" ");
  return [
    {
      isCredit,
      amount: explicitAmount,
      content,
      provider: "legacy",
      transferId: body.referenceCode || body.referenceNumber || body.id,
      ref: String(
        body.referenceCode ||
          body.referenceNumber ||
          body.id ||
          body.transactionDate ||
          "",
      ),
    },
  ];
}

async function settlePayment(bookingCode, tx) {
  const receiptId = tx.transferId && crypto.createHash("sha256").update(`${tx.provider}:${tx.transferId}`).digest("hex");
  const skipped = (reason) => ({ matched: false, bookingCode, reason });
  let notifications = [];
  const result = await Booking.db.transaction(async (session) => {
    notifications = [];
    const items = await Booking.find({
      bookingCode,
      status: { $in: ["confirmed", "pending_payment"] },
      source: customerBookingSource,
    }).session(session).lean();
    if (!items.length) {
      if (!receiptId || tx.provider !== "sepay") return skipped("not_found");
      const cancelled = await Booking.find({ bookingCode, status: "cancelled", paymentStatus: { $ne: "paid" },
        source: customerBookingSource }).session(session).lean();
      if (!cancelled.length || new Set(cancelled.map((item) => `${item.user}:${item.court}`)).size !== 1 ||
        cancelled.reduce((sum, item) => sum + item.price, 0) !== tx.amount) return skipped("not_found");
      // Slots may already have been rebooked. Record the credit for reconciliation without reinstating this order.
      const receipt = await BookingPaymentReceipt.updateOne({ _id: receiptId }, { $setOnInsert: {
        bookingCode, needsReview: true, receivedAmount: tx.amount, bankReference: tx.ref.slice(0, 100),
      } }, { upsert: true, session });
      if (!receipt.upsertedCount) return skipped("duplicate_transfer");
      notifications = await createNotificationsForBookings(cancelled, "payment_after_cancellation", session);
      return { ...skipped("cancelled_payment_review"), review: true };
    }
    if (new Set(items.map((item) => `${item.user}:${item.court}`)).size !== 1) return skipped("ambiguous_code");

    const unsettled = items.filter((item) => item.status !== "confirmed" || item.paymentStatus !== "paid");
    if (unsettled.length && unsettled.length !== items.length) return skipped("partial_payment");
    const confirmedAt = new Date();
    if (unsettled.some((item) => item.cancellationRequestedAt)) return skipped("cancellation_pending");
    if (unsettled.some((item) => item.status === "pending_payment" && item.holdExpiresAt && item.holdExpiresAt <= confirmedAt)) {
      return skipped("hold_expired");
    }

    const expectedAmount = items.reduce((sum, item) => sum + Number(item.price || 0), 0);
    if (tx.amount !== expectedAmount) {
      return { ...skipped(tx.amount < expectedAmount ? "underpaid" : "overpaid"), expectedAmount, receivedAmount: tx.amount };
    }
    if (!unsettled.length) return { matched: true, bookingCode, alreadyPaid: true };
    if (receiptId) {
      const receipt = await BookingPaymentReceipt.updateOne({ _id: receiptId }, { $setOnInsert: { bookingCode } }, { upsert: true, session });
      if (!receipt.upsertedCount) return skipped("duplicate_transfer");
    }

    await Booking.updateMany({ _id: { $in: unsettled.map((item) => item._id) } }, [{
      $set: {
        status: "confirmed",
        paymentStatus: "paid",
        paidAt: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$paidAt", confirmedAt] },
        holdExpiresAt: null,
        ...(tx.ref ? { paymentRef: { $literal: tx.ref.slice(0, 100) } } : {}),
      },
    }], { session });
    notifications = await createNotificationsForBookings(items.map((item) => ({ ...item, status: "confirmed" })), "payment_confirmed", session);
    return { matched: true, bookingCode, amount: expectedAmount };
  }).catch((error) => {
    if (error.code === 11000 && error.keyPattern?._id && receiptId) return skipped("duplicate_transfer");
    throw error;
  });
  if ((result.matched && !result.alreadyPaid) || result.review) publishBookingNotifications(notifications);
  return result;
}

paymentsRouter.get("/status", (_req, res) => {
  const config = getPaymentConfig();
  res.json({
    configured: config.configured,
    webhookEnabled: config.webhookEnabled,
  });
});

paymentsRouter.use("/donations", (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

paymentsRouter.post("/donations", donationStartLimit, async (_req, res) => {
  res.status(201).json(await createDonation());
});

paymentsRouter.get("/donations/status", donationStatusLimit, async (req, res) => {
  res.json(await getDonationStatus(req.get("X-Donation-Receipt")));
});

paymentsRouter.post("/webhook", webhookLimit, async (req, res) => {
  const secret = String(process.env.PAYMENT_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    throw httpError(503, "Webhook thanh toán chưa được cấu hình.");
  }
  const hasCassoV2Sig = Boolean(req.get("x-casso-signature"));
  if (hasCassoV2Sig) {
    if (!verifyCassoV2Signature(req, secret)) {
      throw httpError(401, "Chữ ký webhook Casso không hợp lệ.");
    }
  } else {
    const token = extractWebhookToken(req);
    if (!timingSafeMatch(secret, token)) {
      throw httpError(401, "Xác thực webhook không hợp lệ.");
    }
  }

  const transactions = normalizeTransactions(req.body);
  const processed = [];

  for (const tx of transactions) {
    if (!tx.isCredit || !Number.isSafeInteger(tx.amount) || tx.amount <= 0) {
      processed.push({ matched: false, reason: "ignored" });
      continue;
    }
    const bookingCodes = new Set([...tx.content.matchAll(/\bMD[- ]?([A-F0-9]{16}|[A-F0-9]{6})\b/gi)]
      .map((match) => `MD-${match[1].toUpperCase()}`));
    const donationCodes = getDonationCodes(tx.content);
    if (donationCodes.size) {
      if (bookingCodes.size || donationCodes.size > 1) processed.push({ matched: false, reason: "ambiguous_code" });
      else if (hasCassoV2Sig) processed.push({ matched: false, reason: "invalid_donation_transfer" });
      else processed.push(await settleDonation(donationCodes.values().next().value, req.body));
      continue;
    }
    if (!bookingCodes.size) {
      processed.push({ matched: false, reason: "no_code" });
      continue;
    }
    if (bookingCodes.size > 1 || tx.invalid) {
      processed.push({ matched: false, reason: tx.invalid || "ambiguous_code" });
      continue;
    }
    processed.push(await settlePayment(bookingCodes.values().next().value, tx));
  }

  res.json({ error: 0, ok: true, success: true, processed });
});
