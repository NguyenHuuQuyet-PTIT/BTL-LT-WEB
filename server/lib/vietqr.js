import QRCode from "qrcode";

export const BANK_BINS = {
  VCB: { bin: "970436", name: "Vietcombank" },
  VIETCOMBANK: { bin: "970436", name: "Vietcombank" },
  MB: { bin: "970422", name: "MB Bank" },
  MBBANK: { bin: "970422", name: "MB Bank" },
  TCB: { bin: "970407", name: "Techcombank" },
  TECHCOMBANK: { bin: "970407", name: "Techcombank" },
  BIDV: { bin: "970418", name: "BIDV" },
  VTB: { bin: "970415", name: "VietinBank" },
  CTG: { bin: "970415", name: "VietinBank" },
  VIETINBANK: { bin: "970415", name: "VietinBank" },
  ACB: { bin: "970416", name: "ACB" },
  VPB: { bin: "970432", name: "VPBank" },
  VPBANK: { bin: "970432", name: "VPBank" },
  TPB: { bin: "970423", name: "TPBank" },
  TPBANK: { bin: "970423", name: "TPBank" },
  VIB: { bin: "970441", name: "VIB" },
  MSB: { bin: "970426", name: "MSB" },
  OCB: { bin: "970448", name: "OCB" },
  SHB: { bin: "970443", name: "SHB" },
  STB: { bin: "970403", name: "Sacombank" },
  SACOMBANK: { bin: "970403", name: "Sacombank" },
  HDB: { bin: "970437", name: "HDBank" },
  VBA: { bin: "970405", name: "Agribank" },
  AGRIBANK: { bin: "970405", name: "Agribank" },
};

function tlv(tag, value) {
  const str = String(value ?? "");
  return `${tag}${String(str.length).padStart(2, "0")}${str}`;
}

export function crc16CcittFalse(input) {
  let crc = 0xffff;
  const bytes = Buffer.from(input, "utf8");
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = (crc & 0x8000)
        ? ((crc << 1) ^ 0x1021) & 0xffff
        : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function resolveBankInfo(codeOrBin) {
  const raw = String(codeOrBin || "").trim().toUpperCase();
  if (!raw) return null;
  if (BANK_BINS[raw]) return BANK_BINS[raw];
  if (/^\d{6}$/.test(raw)) {
    const matched = Object.values(BANK_BINS).find((item) => item.bin === raw);
    return { bin: raw, name: matched?.name || `Ngân hàng (${raw})` };
  }
  return null;
}

export function buildVietQrPayload({ bankBin, accountNo, amount, addInfo = "", dynamic = false }) {
  const cleanAccount = String(accountNo || "").replace(/[^A-Za-z0-9]/g, "");
  if (!/^\d{6}$/.test(bankBin) || !cleanAccount) {
    throw new Error("Thông tin ngân hàng nhận chuyển khoản không hợp lệ.");
  }
  const intAmount = Math.max(0, Math.round(Number(amount) || 0));
  const cleanInfo = String(addInfo || "")
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .trim()
    .slice(0, 50);

  const merchantAccountInfo = tlv(
    "38",
    tlv("00", "A000000727") +
      tlv("01", tlv("00", bankBin) + tlv("01", cleanAccount)) +
      tlv("02", "QRIBFTTA"),
  );
  const additionalData = cleanInfo ? tlv("62", tlv("08", cleanInfo)) : "";

  const body =
    tlv("00", "01") +
    tlv("01", dynamic || intAmount > 0 ? "12" : "11") +
    merchantAccountInfo +
    tlv("53", "704") +
    (intAmount > 0 ? tlv("54", String(intAmount)) : "") +
    tlv("58", "VN") +
    additionalData +
    "6304";

  return body + crc16CcittFalse(body);
}

export function getPaymentConfig() {
  const bankInfo = resolveBankInfo(process.env.PAYMENT_BANK_CODE);
  const accountNo = String(process.env.PAYMENT_ACCOUNT_NO || "")
    .replace(/\s+/g, "")
    .trim();
  const accountName = String(process.env.PAYMENT_ACCOUNT_NAME || "").trim();
  const bankName =
    String(process.env.PAYMENT_BANK_NAME || "").trim() || bankInfo?.name || "";
  const webhookSecret = String(process.env.PAYMENT_WEBHOOK_SECRET || "").trim();
  return {
    configured: Boolean(bankInfo?.bin && /^[A-Za-z0-9]{1,32}$/.test(accountNo)),
    bankBin: bankInfo?.bin || "",
    bankName,
    accountNo,
    accountName,
    webhookEnabled: Boolean(webhookSecret),
  };
}

export function renderVietQr(payload, { width = 260, margin = 2 } = {}) {
  return QRCode.toDataURL(payload, {
    width,
    margin,
    errorCorrectionLevel: "M",
    color: { dark: "#0f2f3c", light: "#ffffff" },
  });
}

export async function generateDynamicVietQrDataUrl({ amount, bookingCode }) {
  const config = getPaymentConfig();
  if (!config.configured) {
    return {
      configured: false,
      bankName: "",
      accountNo: "",
      accountName: "",
      webhookEnabled: config.webhookEnabled,
      qrDataUrl: "",
      amount: Math.round(Number(amount) || 0),
      bookingCode,
    };
  }
  const payload = buildVietQrPayload({
    bankBin: config.bankBin,
    accountNo: config.accountNo,
    amount,
    addInfo: bookingCode,
  });
  const qrDataUrl = await renderVietQr(payload);
  return {
    configured: true,
    bankName: config.bankName,
    accountNo: config.accountNo,
    accountName: config.accountName,
    webhookEnabled: config.webhookEnabled,
    qrDataUrl,
    amount: Math.round(Number(amount) || 0),
    bookingCode,
  };
}
