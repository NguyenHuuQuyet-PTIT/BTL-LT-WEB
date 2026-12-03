import mongoose from "mongoose";
import { SPORTS } from "./Court.js";

const replySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  body: { type: String, trim: true, required: true, maxlength: 500 },
}, { timestamps: true });

const matchPostSchema = new mongoose.Schema({
  creator: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: { type: String, trim: true, required: true, minlength: 4, maxlength: 100 },
  sport: { type: String, enum: SPORTS, required: true },
  city: { type: String, trim: true, required: true, maxlength: 80 },
  playDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  startTime: { type: String, required: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  endTime: { type: String, required: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  skillLevel: { type: String, enum: ["any", "beginner", "intermediate", "advanced"], default: "any" },
  maxPlayers: { type: Number, min: 2, max: 20, required: true },
  players: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  description: { type: String, trim: true, maxlength: 800, default: "" },
  status: { type: String, enum: ["open", "full", "cancelled"], default: "open", index: true },
  replies: { type: [replySchema], default: () => [] },
}, { timestamps: true });

matchPostSchema.index({ playDate: 1, status: 1, sport: 1 });

export const MatchPost = mongoose.model("MatchPost", matchPostSchema);