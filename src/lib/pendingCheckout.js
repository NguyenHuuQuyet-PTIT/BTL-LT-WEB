export const PENDING_CHECKOUT_KEY = "san-nha-pending-checkout-v1";

export function cartFingerprint(cart) {
  if (!cart?.court?._id || !cart?.date || !cart?.items?.length) return "";
  return `${cart.court._id}|${cart.date}|${cart.items
    .map((item) => `${item.subCourt}:${item.startMinute}`)
    .join(",")}`;
}

export function loadPendingCheckout(fingerprint) {
  if (!fingerprint) return null;
  try {
    let raw = localStorage.getItem(PENDING_CHECKOUT_KEY);
    if (!raw) {
      raw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
      if (raw) {
        localStorage.setItem(PENDING_CHECKOUT_KEY, raw);
        sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
      }
    }
    const saved = JSON.parse(raw || "null");
    return saved?.fingerprint === fingerprint && saved.bookingCode && saved.holdExpiresAt
      ? saved
      : null;
  } catch {
    return null;
  }
}

export function savePendingCheckout(data) {
  try {
    if (data) {
      localStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify({
        fingerprint: data.fingerprint,
        userId: data.userId,
        bookingCode: data.bookingCode,
        totalPrice: data.totalPrice,
        holdExpiresAt: data.holdExpiresAt,
      }));
    } else {
      localStorage.removeItem(PENDING_CHECKOUT_KEY);
    }
    sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
  } catch {
    /* Storage may be unavailable. */
  }
}
