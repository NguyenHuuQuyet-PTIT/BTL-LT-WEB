import { createHash, randomBytes } from "node:crypto";
import { Donation } from "../models/Donation.js";
import { httpError } from "./http.js";
import { buildVietQrPayload, getPaymentConfig, renderVietQr, resolveBankInfo } from "./vietqr.js";

const pendingLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const recipientHash = (bankBin, accountNo) => sha256(`${bankBin}:${accountNo.toUpperCase()}`);

export async function createDonation() {
  const { configured, webhookEnabled, bankBin, bankName, accountNo, accountName } = getPaymentConfig();
  if (!configured || !webhookEnabled || !/^[a-z0-9]{1,25}$/i.test(accountNo)) {
    throw httpError(503, "Kênh ủng hộ đang được chuẩn bị. Bạn quay lại sau nhé.");
  }

  const code = `UH${randomBytes(8).toString("hex").toUpperCase()}`;
  const receiptToken = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + pendingLifetimeMs);
  const payload = buildVietQrPayload({ bankBin, accountNo, addInfo: code, dynamic: true });
  const qrDataUrl = await renderVietQr(payload, { width: 320, margin: 4 });
  await Donation.init();
  await Donation.create({ code, receiptHash: sha256(receiptToken), recipientHash: recipientHash(bankBin, accountNo), expiresAt });
  return { code, receiptToken, qrDataUrl, bankName, accountNo, accountName };
}

export async function getDonationStatus(receiptToken) {
  if (!/^[a-f0-9]{64}$/.test(receiptToken || "")) throw httpError(404, "Không tìm thấy lượt ủng hộ.");
  const receipt = await Donation.findOne({
    receiptHash: sha256(receiptToken),
    $or: [{ receivedAt: { $ne: null } }, { expiresAt: { $gt: new Date() } }],
  }).select("amount receivedAt").lean();
  if (!receipt) throw httpError(404, "Không tìm thấy lượt ủng hộ.");
  return receipt.receivedAt ? { status: "received", amount: receipt.amount } : { status: "pending" };
}

export function getDonationCodes(text) {
  return new Set([...text.matchAll(/\bUH[- ]?([a-f0-9]{16})\b/gi)].map((match) => `UH${match[1].toUpperCase()}`));
}

export async function settleDonation(code, body) {
  const memo = [body?.content, body?.code].filter((value) => typeof value === "string").join(" ");
  const bankBin = typeof body?.gateway === "string" ? resolveBankInfo(body.gateway.replace(/[\s-]+/g, ""))?.bin : null;
  const accountNo = typeof body?.accountNumber === "string" ? body.accountNumber.replace(/\s+/g, "") : "";
  const { id, transferAmount } = body ?? {};
  if (body?.data || body?.transferType !== "in" || !Number.isSafeInteger(id) || id < 1 ||
      !Number.isSafeInteger(transferAmount) || transferAmount < 1 || !bankBin || !accountNo || !getDonationCodes(memo).has(code)) {
    return { matched: false, reason: "invalid_donation_transfer" };
  }

  const now = new Date();
  const filter = { code, recipientHash: recipientHash(bankBin, accountNo) };
  await Donation.init();
  try {
    const result = await Donation.updateOne({ ...filter, receivedAt: null, expiresAt: { $gt: now } }, {
      $set: { amount: transferAmount, receivedAt: now, sepayId: id },
      $unset: { expiresAt: 1 },
    });
    if (result.modifiedCount) return { matched: true, type: "donation" };
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.sepayId) return { matched: false, reason: "duplicate_transfer" };
    throw error;
  }

  const duplicate = await Donation.exists({ ...filter, sepayId: id });
  return duplicate ? { matched: true, type: "donation", alreadyPaid: true } : { matched: false, reason: "donation_not_pending" };
}
