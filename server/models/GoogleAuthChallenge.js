import mongoose from "mongoose";

const googleAuthChallengeSchema = new mongoose.Schema({
  googleId: { type: String, required: true, maxlength: 255 },
  email: { type: String, required: true, maxlength: 254 },
  name: { type: String, required: true, maxlength: 80 },
  tokenHash: { type: String, required: true },
  browserHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  confirmedAt: { type: Date, default: null },
  finishedAt: { type: Date, default: null },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });

googleAuthChallengeSchema.index({ googleId: 1 }, { unique: true });
googleAuthChallengeSchema.index({ tokenHash: 1 }, { unique: true });
googleAuthChallengeSchema.index({ browserHash: 1 }, { unique: true });
googleAuthChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const GoogleAuthChallenge = mongoose.model("GoogleAuthChallenge", googleAuthChallengeSchema);
