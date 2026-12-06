import mongoose from "mongoose";

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  sessionId: { type: String, required: true },
  court: { type: mongoose.Schema.Types.ObjectId, ref: "Court", required: true },
  action: { type: String, enum: ["visibility", "lock", "unlock", "tournament"], required: true },
  payload: { type: mongoose.Schema.Types.Mixed, required: true },
  preview: { type: mongoose.Schema.Types.Mixed, required: true },
  status: { type: String, enum: ["pending", "completed"], default: "pending" },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

export const AssistantProposal = mongoose.model("AssistantProposal", schema);
