import mongoose from "mongoose";
import { Court } from "./Court.js";

const reviewSchema = new mongoose.Schema(
  {
    court: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Court",
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    comment: {
      type: String,
      trim: true,
      maxlength: 800,
      default: "",
    },
  },
  { timestamps: true },
);

reviewSchema.index({ court: 1, user: 1 }, { unique: true });

export const Review = mongoose.model("Review", reviewSchema);

export async function recomputeCourtRating(courtId) {
  const objectId =
    typeof courtId === "string"
      ? new mongoose.Types.ObjectId(courtId)
      : courtId;
  const [summary] = await Review.aggregate([
    { $match: { court: objectId } },
    {
      $group: {
        _id: "$court",
        ratingAverage: { $avg: "$rating" },
        ratingCount: { $sum: 1 },
      },
    },
  ]);
  const ratingAverage = summary
    ? Math.round(summary.ratingAverage * 10) / 10
    : 0;
  const ratingCount = summary?.ratingCount ?? 0;
  await Court.updateOne(
    { _id: objectId },
    { $set: { ratingAverage, ratingCount } },
  );
  return { ratingAverage, ratingCount };
}
