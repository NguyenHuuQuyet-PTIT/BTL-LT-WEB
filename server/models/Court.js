import mongoose from "mongoose";

export const SPORTS = [
  "Cầu lông",
  "Bóng đá",
  "Tennis",
  "Pickleball",
  "Bóng rổ",
];

const courtSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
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
    district: { type: String, required: true, trim: true, maxlength: 80 },
    address: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    imageUrl: { type: String, trim: true, maxlength: 500, default: "" },
    contactPhone: { type: String, trim: true, maxlength: 30, default: "" },
    pricePerHour: { type: Number, required: true, min: 0, max: 100000000 },
    openMinute: { type: Number, required: true, min: 0, max: 1410 },
    closeMinute: { type: Number, required: true, min: 30, max: 1440 },
    seedKey: { type: String, trim: true },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

courtSchema.index(
  { seedKey: 1 },
  { unique: true, partialFilterExpression: { seedKey: { $type: "string" } } },
);

export const Court = mongoose.model("Court", courtSchema);
