import mongoose from "mongoose";

const teamMessageSchema = new mongoose.Schema({
  team: { type: mongoose.Schema.Types.ObjectId, ref: "TeamGroup", required: true, index: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  kind: { type: String, enum: ["chat", "notice"], default: "chat" },
  body: { type: String, trim: true, required: true, maxlength: 500 },
}, { timestamps: true });

teamMessageSchema.index({ team: 1, createdAt: -1 });

export const TeamMessage = mongoose.model("TeamMessage", teamMessageSchema);