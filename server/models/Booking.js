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
    status: {
      type: String,
      enum: ["confirmed", "cancelled"],
      default: "confirmed",
    },
  },
  { timestamps: true },
);

// The database enforces uniqueness per sub-court even when two requests arrive simultaneously.
bookingSchema.index(
  { court: 1, subCourt: 1, date: 1, startMinute: 1 },
  {
    name: "court_subcourt_date_slot_confirmed_unique",
    unique: true,
    partialFilterExpression: { status: "confirmed" },
  },
);

export const Booking = mongoose.model("Booking", bookingSchema);

export async function migrateBookingIndexes() {
  try {
    await Booking.updateMany(
      { $or: [{ subCourt: { $exists: false } }, { subCourt: "" }, { subCourt: null }] },
      { $set: { subCourt: "Sân 1" } },
    );
    const indexes = await Booking.collection.indexes();
    const legacy = indexes.find(
      (index) =>
        index.name === "court_1_date_1_startMinute_1" &&
        !index.key?.subCourt,
    );
    if (legacy) {
      try {
        await Booking.collection.dropIndex(legacy.name);
      } catch (error) {
        if (error.code !== 27) throw error;
      }
    }
  } catch (error) {
    if (error.code !== 26) throw error;
  }
  await Booking.init();
}
