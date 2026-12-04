export const normalizeMessage = (text) => String(text || "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d");

export const stripControlChars = (value) => value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");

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
  return /\b(?:code|python|javascript|lap trinh|thuat toan|so nguyen to|giai toan|bai tap|viet tho|lam tho|dich tieng)\b/.test(text);
}
