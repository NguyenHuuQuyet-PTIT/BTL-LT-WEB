import { User } from "../models/User.js";

export function cartFingerprint(courtId, date, items) {
  return JSON.stringify([courtId, date, items.map(cartSlotKey).sort()]);
}

export function editableCartDrafts(user) {
  const drafts = user.cartDrafts ?? [];
  const legacy = user.cartDraft;
  if (!legacy?.items?.length || legacy.bookingCode || drafts.some((draft) =>
    String(draft.court) === String(legacy.court) && draft.date === legacy.date)) return drafts;
  return [...drafts, legacy];
}

export function cartSlotKey(item) {
  return JSON.stringify([item.subCourt, item.startMinute]);
}

export async function removeBookedCartItems({ user, court, date, items, session }) {
  const account = await User.findOne({ _id: user, deletedAt: null }).select("+cartDraft +cartDrafts").session(session).lean();
  if (!account) return;
  const drafts = editableCartDrafts(account);
  const draft = drafts.find((entry) => String(entry.court) === String(court) && entry.date === date);
  const taken = new Set(items.map(cartSlotKey));
  const remaining = (draft?.items ?? []).filter((item) => !taken.has(cartSlotKey(item)));
  const next = drafts.filter((entry) => entry !== draft);
  if (remaining.length) next.push({ court, date, items: remaining, fingerprint: cartFingerprint(String(court), date, remaining) });
  await User.updateOne({ _id: user, deletedAt: null }, { $set: { cartDrafts: next }, $unset: { cartDraft: 1 } }, { session });
}
