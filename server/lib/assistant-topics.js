export const normalizeMessage = (text) => String(text || "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();

export function isClearlyOutsideWebsite(message) {
  const text = normalizeMessage(message);
  return /\b(?:code|python|javascript|lap trinh|thuat toan|so nguyen to|giai toan|bai tap|viet tho|lam tho|dich tieng)\b/.test(text);
}
