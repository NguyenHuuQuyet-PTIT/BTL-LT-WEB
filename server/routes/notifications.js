import { Router } from "express";
import { Court } from "../models/Court.js";
import { BookingNotification } from "../models/BookingNotification.js";
import { requireAuth, requireManager } from "../middleware/auth.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { notificationEvents, publishNotificationRead } from "../lib/booking-notifications.js";

export const notificationsRouter = Router();

// EventSource cannot set a custom portal header; this route always uses the management session.
notificationsRouter.use((req, _res, next) => {
  req.headers["x-sannha-portal"] = "management";
  next();
}, requireAuth, requireManager);

async function notificationScope(user) {
  if (user.role === "admin") return {};
  const courts = await Court.find({ owner: user._id }).select("_id").lean();
  return { court: { $in: courts.map((court) => court._id) } };
}

notificationsRouter.get("/stream", (req, res) => {
  res.status(200).set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "private, no-store, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write("retry: 3000\n: connected\n\n");
  let closed = false;
  const sendUpdate = () => {
    if (!closed) res.write("event: update\ndata: {}\n\n");
  };
  const onBooking = async (courtId) => {
    try {
      if (req.user.role === "admin" || await Court.exists({ _id: courtId, owner: req.user._id })) sendUpdate();
    } catch {
      // Periodic client refresh covers transient database failures.
    }
  };
  const onRead = (userId) => {
    if (userId === String(req.user._id)) sendUpdate();
  };
  notificationEvents.on("booking", onBooking);
  notificationEvents.on("read", onRead);
  const heartbeat = setInterval(() => { if (!closed) res.write(": heartbeat\n\n"); }, 20000);
  const lifetime = setTimeout(() => res.end(), 55000);
  req.on("close", () => {
    closed = true;
    clearInterval(heartbeat);
    clearTimeout(lifetime);
    notificationEvents.off("booking", onBooking);
    notificationEvents.off("read", onRead);
  });
});

notificationsRouter.get("/", async (req, res) => {
  const scope = await notificationScope(req.user);
  const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 20));
  const [items, unreadCount, total] = await Promise.all([
    BookingNotification.find(scope).sort({ createdAt: -1, _id: -1 }).limit(limit)
      .populate("court", "name").populate("customer", "name").lean(),
    BookingNotification.countDocuments({ ...scope, readBy: { $ne: req.user._id } }),
    BookingNotification.countDocuments(scope),
  ]);
  res.json({
    notifications: items.map((item) => ({
      _id: item._id,
      type: item.type,
      booking: item.booking,
      bookingCode: item.bookingCode,
      bookingStatus: item.bookingStatus,
      slotCount: item.slotCount,
      createdAt: item.createdAt,
      court: item.court,
      customer: item.customer,
      isRead: item.readBy.some((id) => String(id) === String(req.user._id)),
    })),
    unreadCount,
    total,
  });
});

notificationsRouter.patch("/read-all", async (req, res) => {
  const scope = await notificationScope(req.user);
  await BookingNotification.updateMany({ ...scope, readBy: { $ne: req.user._id } }, { $addToSet: { readBy: req.user._id } });
  publishNotificationRead(req.user._id);
  res.json({ ok: true });
});

notificationsRouter.patch("/:id/read", async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy thông báo.");
  const scope = await notificationScope(req.user);
  const notification = await BookingNotification.findOneAndUpdate(
    { ...scope, _id: req.params.id }, { $addToSet: { readBy: req.user._id } }, { new: true },
  );
  if (!notification) throw httpError(404, "Không tìm thấy thông báo.");
  publishNotificationRead(req.user._id);
  res.json({ ok: true });
});
