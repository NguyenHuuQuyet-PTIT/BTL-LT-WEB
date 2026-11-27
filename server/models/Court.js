import mongoose from "mongoose";

export const SPORTS = [
  "Cầu lông",
  "Bóng đá",
  "Tennis",
  "Pickleball",
  "Bóng rổ",
];

function isManagedCourt() {
  return this.source?.provider !== "alobo";
}

const courtSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: isManagedCourt,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    sport: { type: String, enum: SPORTS, required: true },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    district: { type: String, required: isManagedCourt, trim: true, maxlength: 80, default: "" },
    address: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    imageUrl: { type: String, trim: true, maxlength: 500, default: "" },
    pricePerHour: { type: Number, required: isManagedCourt, min: 0, max: 100000000, default: null },
    openMinute: { type: Number, required: isManagedCourt, min: 0, max: 1410, default: null },
    closeMinute: { type: Number, required: isManagedCourt, min: 30, max: 1440, default: null },
    source: {
      provider: { type: String, enum: ["alobo"] },
      key: { type: String, trim: true },
      referenceUrl: { type: String, trim: true },
      bookingUrl: { type: String, trim: true },
      publishedHours: { type: String, trim: true, maxlength: 160 },
      contactPhone: { type: String, trim: true, maxlength: 100 },
      observedAt: Date,
    },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

export const Court = mongoose.model("Court", courtSchema);
