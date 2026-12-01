import mongoose from "mongoose";

const shareSchema = new mongoose.Schema({
  member: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  amount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["unpaid", "reported", "confirmed"], default: "unpaid" },
  reportedAt: { type: Date, default: null },
  confirmedAt: { type: Date, default: null },
}, { _id: false });

const teamExpenseSchema = new mongoose.Schema({
  team: { type: mongoose.Schema.Types.ObjectId, ref: "TeamGroup", required: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  title: { type: String, trim: true, required: true, minlength: 2, maxlength: 100 },
  amount: { type: Number, required: true, min: 1, max: 1000000000 },
  shares: { type: [shareSchema], default: () => [] },
}, { timestamps: true });

teamExpenseSchema.index({ team: 1, createdAt: -1 });

export const TeamExpense = mongoose.model("TeamExpense", teamExpenseSchema);