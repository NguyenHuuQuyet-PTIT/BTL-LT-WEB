import mongoose from "mongoose";

const donationSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  receiptHash: { type: String, required: true, unique: true, select: false },
  recipientHash: { type: String, required: true, select: false },
  expiresAt: { type: Date, expires: 0 },
  receivedAt: { type: Date, default: null },
  amount: Number,
  sepayId: Number,
}, { timestamps: true });

donationSchema.index({ sepayId: 1 }, {
  unique: true,
  partialFilterExpression: { sepayId: { $type: "number" } },
});

export const Donation = mongoose.model("Donation", donationSchema);
