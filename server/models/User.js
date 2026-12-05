import mongoose from "mongoose";

const cartItemSchema = new mongoose.Schema({
  subCourt: { type: String, required: true, trim: true, maxlength: 40 },
  startMinute: { type: Number, required: true, min: 0, max: 1410 },
}, { _id: false });

const cartDraftSchema = new mongoose.Schema({
  court: { type: mongoose.Schema.Types.ObjectId, ref: "Court", required: true },
  date: { type: String, required: true },
  items: { type: [cartItemSchema], required: true },
  fingerprint: { type: String, required: true },
  bookingCode: { type: String, default: "" },
}, { _id: false });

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
    passwordReset: { type: { hash: String, expiresAt: Date, sentAt: Date, attempts: Number, verifiedAt: Date }, select: false },
    cartDraft: { type: cartDraftSchema, select: false },
    cartDrafts: { type: [cartDraftSchema], select: false, default: undefined },
    role: { type: String, enum: ["customer", "owner", "admin"], default: "customer" },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    sessionVersion: { type: Number, default: 0 },
    courtWriteVersion: { type: Number, default: 0, select: false },
  },
  { timestamps: true },
);

// A request that started before deletion cannot restore data on the anonymized record.
userSchema.pre("save", function () {
  if (!this.isNew) this.$where = { ...(this.$where || {}), deletedAt: null };
});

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
