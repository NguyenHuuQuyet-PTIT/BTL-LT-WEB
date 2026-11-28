import { EventEmitter } from "node:events";
import { BookingNotification } from "../models/BookingNotification.js";

export const notificationEvents = new EventEmitter();
notificationEvents.setMaxListeners(0);

export async function createBookingNotification(data, session) {
  const [notification] = await BookingNotification.create([data], { session });
  return notification;
}

export async function createNotificationsForBookings(bookings, type, session) {
  const groups = new Map();
  for (const booking of bookings) {
    const key = `${booking.court}:${booking.user}:${booking.bookingCode || booking._id}`;
    const group = groups.get(key) || { booking, count: 0 };
    group.count += 1;
    groups.set(key, group);
  }
  const notifications = [];
  for (const { booking, count } of groups.values()) {
    notifications.push(await createBookingNotification({
      type, court: booking.court, customer: booking.user, booking: booking._id,
      bookingCode: booking.bookingCode || "", bookingStatus: booking.status, slotCount: count,
    }, session));
  }
  return notifications;
}

export function publishBookingNotifications(notifications) {
  for (const notification of notifications) {
    notificationEvents.emit("booking", String(notification.court));
  }
}

export function publishNotificationRead(userId) {
  notificationEvents.emit("read", String(userId));
}
