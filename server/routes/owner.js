import { Router } from "express";
import { Court } from "../models/Court.js";
import { Booking } from "../models/Booking.js";
import { requireAuth, requireOwner } from "../middleware/auth.js";

export const ownerRouter = Router();
ownerRouter.use(requireAuth, requireOwner);

ownerRouter.get("/courts", async (req, res) => {
  const courts = await Court.find({ owner: req.user._id, active: true })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ courts });
});

ownerRouter.get("/bookings", async (req, res) => {
  const courts = await Court.find({ owner: req.user._id }).select("_id").lean();
  const bookings = await Booking.find({
    court: { $in: courts.map((court) => court._id) },
  })
    .sort({ date: -1, startMinute: -1 })
    .limit(200)
    .populate("court", "name sport")
    .populate("user", "name phone")
    .lean();
  res.json({ bookings });
});

ownerRouter.get("/stats", async (req, res) => {
  const courts = await Court.find({ owner: req.user._id })
    .select("_id active")
    .lean();
  const courtIds = courts.map((court) => court._id);
  const [summary] = await Booking.aggregate([
    { $match: { court: { $in: courtIds }, status: "confirmed" } },
    {
      $group: {
        _id: null,
        totalBookings: { $sum: 1 },
        estimatedRevenue: { $sum: "$price" },
      },
    },
  ]);
  const recent = await Booking.find({
    court: { $in: courtIds },
    status: "confirmed",
  })
    .sort({ date: -1, startMinute: -1 })
    .limit(5)
    .populate("court", "name")
    .populate("user", "name")
    .lean();
  res.json({
    courtCount: courts.filter((court) => court.active).length,
    totalBookings: summary?.totalBookings ?? 0,
    estimatedRevenue: summary?.estimatedRevenue ?? 0,
    recent,
  });
});
