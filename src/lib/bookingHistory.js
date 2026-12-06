const SLOT_MS = 30 * 60 * 1000;

function stamp(value) {
  return Date.parse(value ?? "") || 0;
}

export function groupBookingsByOrder(bookings, now = Date.now()) {
  const byOrder = new Map();
  for (const booking of bookings) {
    const key = booking.bookingCode
      ? JSON.stringify([booking.bookingCode, booking.court?._id ?? null])
      : `single:${booking._id}`;
    if (!byOrder.has(key)) {
      byOrder.set(key, {
        key, bookingCode: booking.bookingCode || "", court: booking.court,
        note: booking.note || "", items: [],
      });
    }
    const playAt = stamp(`${booking.date}T00:00:00+07:00`) + booking.startMinute * 60_000;
    const holdUntil = stamp(booking.holdExpiresAt);
    const holdActive = booking.status === "pending_payment" && playAt > now && holdUntil > now;
    byOrder.get(key).items.push({ ...booking, playAt, holdUntil, holdActive });
  }

  const sections = { upcoming: [], pending: [], requested: [], past: [] };
  for (const group of byOrder.values()) {
    const { items } = group;
    items.sort((a, b) => a.playAt - b.playAt || (a.subCourt || "").localeCompare(b.subCourt || "", "vi"));
    const confirmed = items.filter((item) => item.status === "confirmed");
    const holds = items.filter((item) => item.holdActive);
    const active = items.filter((item) => item.status === "confirmed" || item.holdActive);
    const nextSlot = confirmed.find((item) => item.playAt + SLOT_MS > now);
    const nextRequest = items.find((item) => item.status === "requested" && item.playAt > now);
    const holdExpiry = holds.length ? Math.min(...holds.map((item) => item.holdUntil)) : null;
    const hasCancellationRequest = active.some((item) => item.cancellationRequestedAt);
    const amounts = active.length ? active : items;
    const statuses = new Set(active.map((item) => item.paymentStatus || "unpaid"));
    const paymentStatus = statuses.has("paid") ? (statuses.size === 1 ? "paid" : "partial")
      : statuses.has("pending_review") ? "pending_review" : "unpaid";
    const canOpenPayment = Boolean(group.bookingCode) && !hasCancellationRequest && !statuses.has("paid") &&
      Boolean(holdExpiry || confirmed.some((item) => item.playAt > now));
    const kind = holdExpiry ? "pending" : nextSlot ? "upcoming" : nextRequest ? "requested" : "past";
    const lastActivity = Math.max(...items.map((item) =>
      stamp(item.cancelledAt) || (item.status === "pending_payment" ? item.holdUntil : item.playAt) || stamp(item.createdAt),
    ));
    sections[kind].push({
      ...group,
      sortAt: holdExpiry ?? nextSlot?.playAt ?? nextRequest?.playAt ?? lastActivity,
      holdExpiresAt: holdExpiry,
      totalPrice: amounts.reduce((sum, item) => sum + Number(item.price || 0), 0),
      paymentStatus,
      hasActive: active.length > 0,
      hasConfirmed: confirmed.length > 0,
      hasCancellationRequest,
      hasCancelledSlot: items.some((item) => item.status === "cancelled"),
      awaitingVenue: Boolean(nextRequest),
      canOpenPayment,
      canCancelHold: Boolean(holdExpiry && canOpenPayment),
    });
  }
  for (const kind of Object.keys(sections)) {
    const direction = kind === "past" ? -1 : 1;
    sections[kind].sort((a, b) => direction * (a.sortAt - b.sortAt) || a.key.localeCompare(b.key));
  }
  return sections;
}
