export const normalizeMessage = (text) => String(text || "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d");

export const stripControlChars = (value) => value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");

export function isShortAcknowledgement(message) {
  const text = normalizeMessage(message).replace(/[^a-z0-9]+/g, " ").trim();
  return /^(?:(?:da|vang) )?(?:ok(?:e|ay|ey|ie)?|duoc(?: roi| do)?|dong y|dung roi|chot|nhat tri|lay luon|da|vang|u|uh|um|uhm)(?: (?:nhe|nha|luon|di|a|ban))*$/.test(text);
}

export function refersToCourtRecommendation(message) {
  const text = normalizeMessage(message).replace(/[^a-z0-9]+/g, " ").trim();
  return /\b(?:(?:san|khung(?: gio)?|gio|ca|cai|muc) (?:ay|y|do|kia|vua (?:chon|goi y)|tren)|(?:dat|chon|lay|mo) (?:nhu|the) (?:tren|nay|do|ay)|(?:san|gio|khung gio) vua roi)\b/.test(text);
}

export function recentCourtRecommendation(history) {
  return history.findLast(({ role, content }) => {
    if (role !== "assistant") return false;
    const text = normalizeMessage(content);
    return /\b(?:goi y|de xuat|con trong)\b/.test(text) && /\bsan\b/.test(text);
  })?.content || "";
}

export function chatHistory(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-8).flatMap((item) => {
    if (!["user", "assistant"].includes(item?.role) || typeof item.content !== "string") return [];
    const content = stripControlChars(item.content).trim().slice(0, 1200);
    return content ? [{ role: item.role, content }] : [];
  });
}

export function isClearlyOutsideWebsite(message) {
  const text = normalizeMessage(message);
  return [
    /\b(?:(?:viet|vt|tao|chay|sua|debug|doc)\s+(?:\w+\s+){0,2}code|ma nguon|python|javascript|lap trinh|thuat toan)\b/,
    /\b(?:so nguyen to|giai toan|bai tap|phuong trinh|dao ham|tich phan|bang cuu chuong|chia het|can bac hai)\b|\b\d+\s+(?:cong|tru|nhan|chia)\s+\d+\b/,
    /\b(?:cach nau|cong thuc nau|nau pho|nau an|lam banh|mon ngon|am thuc|cong thuc mon an)\b/,
    /\b(?:(?:viet|lam|sang tac)(?: mot)?(?: bai| doan)? (?:tho|truyen)|ke chuyen cuoi|tom tat tieu thuyet|phan tich (?:tac pham|truyen)|dich tieng|on thi|van hoc)\b/,
    /\b(?:co phieu|chung khoan|bitcoin|dau tu tai chinh|bat dong san|chan doan|thuoc dieu tri|ve may bay|(?:tour|lich trinh|tu van|chuyen|diem) du lich|xin visa)\b/,
    /\b(?:thu do cua|lich su the gioi|tieu su|tu vi|tinh yeu|loi bai hat|review phim|goi y phim|tin tuc the gioi)\b/,
  ].some((pattern) => pattern.test(text));
}

export function requestsManagementAccess(text) {
  return /\b(?:doanh thu|bao cao quan ly|bao cao quan tri|lich dat toan he thong|don dat cua nguoi khac|danh sach tai khoan|phan quyen|cap quyen|khoa (?:san|lich|gio|khung gio)|an san|hien san|tao giai dau|xoa (?:san|tai khoan khac))\b/.test(text);
}

export function hasOutsideAssistantOutput(reply) {
  return /```|https?:\/\/|\b(?:def\s+\w+\(|function\s+\w+\(|print\s*\(|console\.log\s*\()/i.test(reply);
}
