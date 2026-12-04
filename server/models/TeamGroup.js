import mongoose from "mongoose";

const readStateSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  readAt: { type: Date, default: Date.now },
}, { _id: false });

const teamGroupSchema = new mongoose.Schema({
  name: { type: String, trim: true, required: true, minlength: 2, maxlength: 70 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  invitations: [{ user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, invitedAt: { type: Date, default: Date.now } }],
  readStates: { type: [readStateSchema], default: () => [] },
}, { timestamps: true });

teamGroupSchema.index({ members: 1, updatedAt: -1 });

export const TeamGroup = mongoose.model("TeamGroup", teamGroupSchema);
