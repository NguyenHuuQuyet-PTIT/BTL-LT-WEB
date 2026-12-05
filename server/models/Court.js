import mongoose from "mongoose";

export const SPORTS = [
  "Cầu lông",
  "Bóng đá",
  "Tennis",
  "Pickleball",
  "Bóng rổ",
];

const priceRuleSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, maxlength: 60, default: "" },
    dayType: {
      type: String,
      enum: ["all", "weekday", "weekend"],
      default: "all",
    },
    startMinute: { type: Number, required: true, min: 0, max: 1410 },
    endMinute: { type: Number, required: true, min: 30, max: 1440 },
    pricePerHour: { type: Number, required: true, min: 0, max: 100000000 },
  },
  { _id: false },
);

const subCourtPhotoSchema = new mongoose.Schema(
  {
    subCourt: { type: String, required: true, trim: true, maxlength: 40 },
    imageUrl: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const courtSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    sport: { type: String, enum: SPORTS, required: true },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    district: { type: String, required: true, trim: true, maxlength: 80 },
    address: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    imageUrl: { type: String, trim: true, maxlength: 500, default: "" },
    contactPhone: { type: String, trim: true, maxlength: 30, default: "" },
    pricePerHour: { type: Number, required: function () { return !this.directoryOnly; }, min: 0, max: 100000000 },
    openMinute: { type: Number, required: function () { return !this.directoryOnly; }, min: 0, max: 1410 },
    closeMinute: { type: Number, required: function () { return !this.directoryOnly; }, min: 30, max: 1440 },
    subCourts: { type: [String], default: () => ["Sân 1"] },
    priceRules: { type: [priceRuleSchema], default: () => [] },
    amenities: { type: [String], default: () => [] },
    gallery: { type: [String], default: () => [] },
    subCourtPhotos: { type: [subCourtPhotoSchema], default: () => [] },
    ratingAverage: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    seedKey: { type: String, trim: true },
    catalogImported: { type: Boolean, default: false },
    directoryOnly: { type: Boolean, default: false },
    acceptsBookingRequests: { type: Boolean, default: false },
    verifiedForCheckout: { type: Boolean, default: false },
    referencePrice: { type: String, trim: true, maxlength: 200, default: "" },
    referenceReview: { type: String, trim: true, maxlength: 500, default: "" },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

courtSchema.index(
  { seedKey: 1 },
  { unique: true, partialFilterExpression: { seedKey: { $type: "string" } } },
);

export const Court = mongoose.model("Court", courtSchema);
export const bookableCourt = { directoryOnly: { $ne: true } };
export const customerBookableCourt = { $or: [bookableCourt, { directoryOnly: true, acceptsBookingRequests: true }] };
export const requiresVenueApproval = (court) => court.directoryOnly === true && court.verifiedForCheckout !== true;
export const directoryIllustrationUrl = "/images/courts/badminton-directory.jpg";
