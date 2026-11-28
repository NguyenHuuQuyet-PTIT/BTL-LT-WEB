export function cartFingerprint(cart) {
  if (!cart?.court?._id || !cart?.date || !cart?.items?.length) return "";
  return `${cart.court._id}|${cart.date}|${cart.items
    .map((item) => `${item.subCourt}:${item.startMinute}`)
    .join(",")}`;
}
