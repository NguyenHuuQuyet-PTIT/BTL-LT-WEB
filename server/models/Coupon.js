import mongoose from "mongoose";

const schema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  label: { type: String, required: true },
  type: { type: String, enum: ["percent", "fixed"], required: true },
  value: { type: Number, required: true },
  startsAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  minSubtotal: { type: Number, default: 0 },
  maxDiscount: { type: Number, default: 0 },
  usageLimit: { type: Number, default: 0 },
  perUserLimit: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
  reservationVersion: { type: Number, default: 0 },
}, { timestamps: true });

export const Coupon = mongoose.model("Coupon", schema);
