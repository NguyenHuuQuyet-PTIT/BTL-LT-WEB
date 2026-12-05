import mongoose from "mongoose";

const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  bookingCode: { type: String, required: true },
}, { timestamps: true });

export const BookingPaymentReceipt = mongoose.model("BookingPaymentReceipt", schema);
