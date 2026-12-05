import { Router } from "express";
import { Court } from "../models/Court.js";
import { Booking, customerBookingSource, releaseExpiredPendingBookings } from "../models/Booking.js";
import { requireAuth, requireOwner } from "../middleware/auth.js";
import { httpError, validateObjectId } from "../lib/http.js";
import {
  approveBookingDeposit,
  resolveVenueBooking,
  buildRevenueStats,
  cancelManagedBooking,
  createOwnerLocks,
  deleteOwnerLock,
  getScheduleData,
} from "../lib/management-ops.js";
import { vietnamNowParts } from "../lib/slots.js";
import { listBookingGroups, restrictToBookingGroup } from "../lib/booking-groups.js";

export const ownerRouter = Router();
ownerRouter.use(requireAuth, requireOwner);

ownerRouter.get("/courts", async (req, res) => {
  const [courts, archivedCourts] = await Promise.all([
    Court.find({ owner: req.user._id, active: true })
      .sort({ createdAt: -1 })
      .lean(),
    Court.find({ owner: req.user._id, active: false })
      .sort({ updatedAt: -1 })
      .lean(),
  ]);
  res.json({ courts, archivedCourts });
});

ownerRouter.patch("/courts/:id/restore", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOneAndUpdate(
    { _id: req.params.id, owner: req.user._id, active: false },
    { active: true },
    { new: true },
  );
  if (!court)
    throw httpError(404, "Không tìm thấy sân đã ẩn hoặc bạn không có quyền.");
  res.json({ court });
});

ownerRouter.get("/bookings", async (req, res) => {
  const courts = await Court.find({ owner: req.user._id }).select("_id").lean();
  const courtIds = courts.map((court) => court._id);
  if (courtIds.length) {
    await releaseExpiredPendingBookings({ court: { $in: courtIds } });
  }
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
  const filter = await restrictToBookingGroup({
    court: { $in: courtIds },
    source: customerBookingSource,
  }, typeof req.query.booking === "string" ? req.query.booking : "");
  res.json(await listBookingGroups(filter, page));
});

ownerRouter.get("/schedule", async (req, res) => {
  const { courtId, date = vietnamNowParts().today } = req.query;
  if (!validateObjectId(courtId)) throw httpError(400, "Vui lòng chọn sân.");
  const court = await Court.findOne({
    _id: courtId,
    owner: req.user._id,
    active: true,
  }).lean();
  if (!court) throw httpError(404, "Không tìm thấy sân của bạn.");
  res.json(await getScheduleData({ court, date }));
});

ownerRouter.post("/locks", async (req, res) => {
  const { courtId, date, items, note = "" } = req.body ?? {};
  if (!validateObjectId(courtId)) throw httpError(400, "Sân không hợp lệ.");
  const court = await Court.findOne({
    _id: courtId,
    owner: req.user._id,
    active: true,
  }).lean();
  if (!court) throw httpError(404, "Không tìm thấy sân của bạn.");
  res.status(201).json(
    await createOwnerLocks({ court, userId: req.user._id, date, items, note }),
  );
});

ownerRouter.delete("/locks/:id", async (req, res) => {
  const courts = await Court.find({ owner: req.user._id }).select("_id").lean();
  res.json(
    await deleteOwnerLock({
      lockId: req.params.id,
      allowedCourtIds: courts.map((c) => c._id),
    }),
  );
});

ownerRouter.patch("/bookings/:id/approve", async (req, res) => {
  if (req.body?.venueDecision) return res.json(await resolveVenueBooking({ bookingId: req.params.id,
    manager: req.user, decision: req.body.venueDecision, checked: req.body.venueChecked }));
  const courts = await Court.find({ owner: req.user._id }).select("_id").lean();
  res.json(
    await approveBookingDeposit({
      bookingId: req.params.id,
      allowedCourtIds: courts.map((c) => c._id),
      applyToGroup: req.body?.applyToGroup !== false,
    }),
  );
});

ownerRouter.patch("/bookings/:id/cancel", async (req, res) => {
  const courts = await Court.find({ owner: req.user._id }).select("_id").lean();
  res.json(
    await cancelManagedBooking({
      bookingId: req.params.id,
      allowedCourtIds: courts.map((c) => c._id),
      approvedBy: req.user._id,
      applyToGroup: req.body?.applyToGroup !== false,
    }),
  );
});

ownerRouter.get("/stats", async (req, res) => {
  const courts = await Court.find({ owner: req.user._id })
    .select("_id active")
    .lean();
  const range = ["7d", "30d", "month", "all"].includes(req.query.range)
    ? req.query.range
    : "all";
  const stats = await buildRevenueStats({
    courtIds: courts.map((c) => c._id),
    activeCourtCount: courts.filter((c) => c.active).length,
    courtId: typeof req.query.courtId === "string" ? req.query.courtId : "",
    range,
  });
  res.json(stats);
});
