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
    date: { type: String, required: true },
    startMinute: { type: Number, required: true },
    price: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["confirmed", "cancelled"],
      default: "confirmed",
    },
  },
  { timestamps: true },
);

// The database enforces uniqueness even when two requests arrive simultaneously.
bookingSchema.index(
  { court: 1, date: 1, startMinute: 1 },
  { unique: true, partialFilterExpression: { status: "confirmed" } },
);

export const Booking = mongoose.model("Booking", bookingSchema);
