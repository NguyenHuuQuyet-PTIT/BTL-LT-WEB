import mongoose from "mongoose";

const bookingNotificationSchema = new mongoose.Schema({
  type: { type: String, enum: ["booking_created", "payment_claimed", "payment_confirmed", "cancellation_requested", "hold_cancelled", "cancellation_confirmed", "booking_rescheduled", "payment_after_cancellation"], required: true },
  court: { type: mongoose.Schema.Types.ObjectId, ref: "Court", required: true, index: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
  bookingCode: { type: String, default: "" },
  bookingStatus: { type: String, enum: ["requested", "confirmed", "pending_payment", "cancelled"], default: "confirmed" },
  slotCount: { type: Number, min: 1, default: 1 },
  readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
}, { timestamps: true });

bookingNotificationSchema.index({ court: 1, createdAt: -1 });

export const BookingNotification = mongoose.model("BookingNotification", bookingNotificationSchema);
