import mongoose from "mongoose";

const objectId = mongoose.Schema.Types.ObjectId;

const playerDetailsSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 80 },
  shirtNumber: { type: Number, required: true, min: 1, max: 99 },
  position: { type: String, default: "" },
}, { _id: false });

const teamSchema = new mongoose.Schema({
  captain: { type: objectId, ref: "User", required: true },
  name: { type: String, required: true, maxlength: 80 },
  contactName: { type: String, required: true, maxlength: 80 },
  contactPhone: { type: String, required: true, maxlength: 25 },
  email: { type: String, default: "", maxlength: 120 },
  players: { type: [String], required: true },
  playerDetails: { type: [playerDetailsSchema], default: undefined },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
}, { timestamps: true });

const scheduleSchema = new mongoose.Schema({
  date: { type: String, required: true },
  subCourt: { type: String, required: true },
  startMinute: { type: Number, required: true },
  endMinute: { type: Number, required: true },
}, { _id: false });

const scoreSchema = new mongoose.Schema({
  home: { type: Number, required: true },
  away: { type: Number, required: true },
  penaltyHome: Number,
  penaltyAway: Number,
}, { _id: false });

const matchSchema = new mongoose.Schema({
  key: { type: String, required: true },
  label: { type: String, required: true },
  round: { type: Number, required: true },
  homeFrom: String,
  awayFrom: String,
  homeTeam: objectId,
  awayTeam: objectId,
  schedule: scheduleSchema,
  score: scoreSchema,
  winner: objectId,
}, { _id: false });

const requiredForRegistration = function () { return !this.isDemo; };

const tournamentSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 100 },
  court: { type: objectId, ref: "Court", required: requiredForRegistration, index: true },
  venueName: { type: String, required: requiredForRegistration },
  venueAddress: { type: String, required: requiredForRegistration },
  sport: { type: String, required: true },
  startDate: { type: String, required: requiredForRegistration },
  registrationDeadline: { type: String, required: requiredForRegistration },
  maxTeams: { type: Number, required: requiredForRegistration, enum: [2, 4, 8, 16, 32] },
  teamSize: { type: Number, required: requiredForRegistration, min: 1, max: 25 },
  rules: { type: String, required: requiredForRegistration, maxlength: 4000 },
  penaltyShootout: { type: Boolean, default: false },
  isDemo: { type: Boolean, default: false },
  status: { type: String, enum: ["registration", "drafting", "scheduled", "completed", "cancelled"], default: "registration" },
  teams: { type: [teamSchema], default: [] },
  matches: { type: [matchSchema], default: [] },
  champion: objectId,
}, { timestamps: true, optimisticConcurrency: true });

tournamentSchema.index({ startDate: 1, _id: 1 });

export const Tournament = mongoose.model("Tournament", tournamentSchema);
