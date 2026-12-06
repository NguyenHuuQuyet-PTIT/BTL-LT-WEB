import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { httpError } from "./http.js";
import { createPasswordResetEmail, createVerificationEmail } from "./verification-email.js";

export function normalizePhone(value) {
  const phone = String(value || "").trim().replace(/[\s().-]/g, "");
  if (/^0[35789]\d{8}$/.test(phone)) return `+84${phone.slice(1)}`;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

export function verificationHash(userId, address, code) {
  return crypto.createHmac("sha256", process.env.JWT_SECRET).update(`${userId}:${address}:${code}`).digest("hex");
}

async function sendSmtpEmail(buildMail, address, code) {
  const { SMTP_USER, SMTP_PASSWORD } = process.env;
  if (!SMTP_USER || !SMTP_PASSWORD) throw httpError(503, "Chức năng gửi mã email chưa được cấu hình. Vui lòng liên hệ quản trị viên.");
  const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: SMTP_USER, pass: SMTP_PASSWORD }, connectionTimeout: 10000, greetingTimeout: 10000 });
  try {
    await transport.sendMail(buildMail(address, code, SMTP_USER));
  } catch {
    throw httpError(502, "Không gửi được mã email. Vui lòng thử lại sau.");
  } finally { transport.close(); }
}

export async function sendVerificationEmail(address, code) {
  return sendSmtpEmail(createVerificationEmail, address, code);
}

export async function sendPasswordResetEmail(address, code) {
  return sendSmtpEmail(createPasswordResetEmail, address, code);
}

async function twilioRequest(resource, params) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID)
    throw httpError(503, "Chức năng gửi mã SMS chưa được cấu hình. Vui lòng liên hệ quản trị viên.");
  try {
    const response = await fetch(`https://verify.twilio.com/v2/Services/${encodeURIComponent(TWILIO_VERIFY_SERVICE_SID)}/${resource}`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("provider error");
    return await response.json();
  } catch {
    throw httpError(502, "Không thể xác thực số điện thoại lúc này. Vui lòng thử lại sau.");
  }
}

export async function sendSmsCode(phone) {
  await twilioRequest("Verifications", { To: phone, Channel: "sms" });
}

export async function checkSmsCode(phone, code) {
  return (await twilioRequest("VerificationCheck", { To: phone, Code: code })).status === "approved";
}
