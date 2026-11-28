import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    phone: { type: String, trim: true, maxlength: 20, default: "" },
    phoneLogin: { type: String, trim: true, maxlength: 16 },
    googleId: { type: String },
    passwordHash: { type: String, select: false },
    emailVerified: { type: Boolean, default: false },
    phoneVerified: { type: Boolean, default: false },
    verification: { type: { channel: String, hash: String, expiresAt: Date, sentAt: Date, attempts: Number }, select: false },
    passwordReset: { type: { hash: String, expiresAt: Date, sentAt: Date, attempts: Number }, select: false },
    role: { type: String, enum: ["customer", "owner", "admin"], default: "customer" },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { name: "email_present_unique", unique: true, partialFilterExpression: { email: { $type: "string" } } });
userSchema.index({ phoneLogin: 1 }, { name: "phone_login_unique", unique: true, partialFilterExpression: { phoneLogin: { $type: "string" } } });
userSchema.index({ googleId: 1 }, { name: "google_id_unique", unique: true, partialFilterExpression: { googleId: { $type: "string" } } });

export const User = mongoose.model("User", userSchema);

export async function migrateUserIndexes() {
  await User.init();
  const indexes = await User.collection.indexes();
  const legacy = indexes.find((index) => index.name === "email_1" && index.unique && !index.partialFilterExpression && !index.sparse);
  if (legacy) {
    try { await User.collection.dropIndex(legacy.name); }
    catch (error) { if (error.code !== 27) throw error; }
  }
}
