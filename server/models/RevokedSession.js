import mongoose from "mongoose";

const revokedSessionSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });

export const RevokedSession = mongoose.model("RevokedSession", revokedSessionSchema);
