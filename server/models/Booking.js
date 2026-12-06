import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    court: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Court",
      required: true,
      index: true,
    },
    subCourt: {
      type: String,
      trim: true,
      maxlength: 40,
      default: "Sân 1",
    },
    date: { type: String, required: true },
    startMinute: { type: Number, required: true },
    price: { type: Number, required: true, min: 0 },
    originalPrice: { type: Number, min: 0 },
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon" },
    couponCode: String,
    status: {
      type: String,
      enum: ["requested", "pending_payment", "confirmed", "cancelled"],
      default: "confirmed",
    },
    holdExpiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    venueConfirmedAt: Date,
    bookingCode: {
      type: String,
      trim: true,
      maxlength: 24,
      index: true,
      default: "",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "pending_review", "paid"],
      default: "unpaid",
    },
    source: {
      type: String,
      enum: ["online", "owner_lock", "tournament"],
      default: "online",
    },
    tournament: { type: mongoose.Schema.Types.ObjectId, ref: "Tournament" },
    tournamentMatch: String,
    note: {
      type: String,
      trim: true,
      maxlength: 200,
      default: "",
    },
    paidAt: {
      type: Date,
    },
    cancellationRequestedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancellationApprovedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    paymentRef: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
  },
  { timestamps: true },
);

// The database enforces uniqueness per sub-court even when two requests arrive simultaneously.
bookingSchema.index(
  { court: 1, subCourt: 1, date: 1, startMinute: 1 },
  {
    name: "court_subcourt_date_slot_active_unique",
    unique: true,
    partialFilterExpression: {
      status: { $in: ["confirmed", "pending_payment"] },
    },
  },
);

bookingSchema.index({ coupon: 1, user: 1, bookingCode: 1 }, { partialFilterExpression: { coupon: { $exists: true } } });
bookingSchema.index({ user: 1, date: 1, startMinute: 1, _id: 1 });

export const PAYMENT_HOLD_MS = 15 * 60 * 1000;
export const Booking = mongoose.model("Booking", bookingSchema);
export const customerBookingSource = { $nin: ["owner_lock", "tournament"] };

export function occupiedBookingFilter(now = new Date()) {
  return { $or: [
    { status: "confirmed" },
    { status: "pending_payment", holdExpiresAt: { $gt: now } },
    { status: "pending_payment", holdExpiresAt: null },
  ] };
}

export async function releaseExpiredPendingBookings(extraFilter = {}, options = {}) {
  const now = new Date();
  const filter = {
    status: "pending_payment",
    holdExpiresAt: { $lte: now },
    ...extraFilter,
  };
  await Booking.updateMany({ ...filter, venueConfirmedAt: { $type: "date" } },
    { $set: { status: "cancelled", cancelledAt: now, holdExpiresAt: null } }, options);
  await Booking.deleteMany({ ...filter, venueConfirmedAt: null }, options);
}

export async function migrateBookingIndexes() {
  try {
    await Booking.updateMany(
      { $or: [{ subCourt: { $exists: false } }, { subCourt: "" }, { subCourt: null }] },
      { $set: { subCourt: "Sân 1" } },
    );
    await Booking.updateMany({ status: { $in: ["confirmed", "pending_payment"] }, source: customerBookingSource,
      paymentStatus: { $ne: "paid" }, cancellationRequestedAt: { $type: "date" } },
    { $set: { status: "cancelled", holdExpiresAt: null, cancelledAt: new Date() } });
    const indexes = await Booking.collection.indexes();
    for (const index of indexes) {
      const isLegacySingle =
        index.name === "court_1_date_1_startMinute_1" && !index.key?.subCourt;
      const isLegacyConfirmedOnly =
        index.name === "court_subcourt_date_slot_confirmed_unique";
      if (isLegacySingle || isLegacyConfirmedOnly) {
        try {
          await Booking.collection.dropIndex(index.name);
        } catch (error) {
          if (error.code !== 27) throw error;
        }
      }
    }
  } catch (error) {
    if (error.code !== 26) throw error;
  }
  await Booking.init();
}
