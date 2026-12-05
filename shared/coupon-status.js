export function couponEndStatus({ expiresAt, usageLimit, usageCount = 0 }, now = Date.now()) {
  if (new Date(expiresAt).getTime() <= now) return "expired";
  if (usageLimit > 0 && usageCount >= usageLimit) return "exhausted";
  return null;
}
