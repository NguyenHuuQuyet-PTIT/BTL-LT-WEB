export function cartFingerprint(cart) {
  if (!cart?.court?._id || !cart?.date || !cart?.items?.length) return "";
  return JSON.stringify([cart.court._id, cart.date, cart.items.map((item) => JSON.stringify([item.subCourt, item.startMinute])).sort()]);
}
