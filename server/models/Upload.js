import mongoose from "mongoose";

const uploadSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    contentType: {
      type: String,
      enum: ["image/jpeg", "image/png", "image/webp"],
      required: true,
    },
    data: {
      type: Buffer,
      required: true,
    },
  },
  { timestamps: true },
);

export const Upload = mongoose.model("Upload", uploadSchema);
