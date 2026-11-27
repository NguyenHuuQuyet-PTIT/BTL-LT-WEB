import { Router } from "express";
import { Court, SPORTS } from "../models/Court.js";
import { Booking } from "../models/Booking.js";
import { requireAuth, requireOwner } from "../middleware/auth.js";
import { buildSlots, isFutureSlot, validateDate } from "../lib/slots.js";
import { httpError, validateObjectId } from "../lib/http.js";
import courtImages from "../lib/court-images.json" with { type: "json" };

export const courtsRouter = Router();
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function publicCourt(court) {
  const { source, ...details } = court;
  let imageUrl = courtImages[String(court._id)] || details.imageUrl;
  try {
    const hostname = new URL(imageUrl).hostname;
    if (hostname === "alobo.vn" || hostname.endsWith(".alobo.vn")) imageUrl = "";
  } catch { /* Relative image paths stay on this website. */ }
  return {
    ...details,
    imageUrl,
    bookingEnabled: source?.provider !== "alobo",
    publishedHours: source?.publishedHours || "",
    contactPhone: source?.contactPhone || "",
  };
}

function courtInput(body = {}) {
  const {
    name,
    sport,
    city,
    district,
    address,
    description = "",
    imageUrl = "",
    pricePerHour,
    openMinute,
    closeMinute,
  } = body;
  const fields = [name, city, district, address];
  if (
    fields.some((value) => typeof value !== "string" || !value.trim()) ||
    !SPORTS.includes(sport) ||
    typeof description !== "string" ||
    typeof imageUrl !== "string"
  )
    throw httpError(400, "Vui lòng nhập đầy đủ thông tin sân.");
  const price = Number(pricePerHour);
  const open = Number(openMinute);
  const close = Number(closeMinute);
  if (!Number.isFinite(price) || price < 0 || price > 100000000)
    throw httpError(400, "Giá sân không hợp lệ.");
  try {
    buildSlots(open, close);
  } catch (error) {
    throw httpError(400, error.message);
  }
  if (
    imageUrl &&
    !/^https?:\/\//i.test(imageUrl) &&
    !/^\/images\/[a-z0-9-]+\.(png|jpe?g|webp)$/i.test(imageUrl)
  )
    throw httpError(400, "Đường dẫn ảnh không hợp lệ.");
  return {
    name,
    sport,
    city,
    district,
    address,
    description,
    imageUrl,
    pricePerHour: price,
    openMinute: open,
    closeMinute: close,
  };
}

courtsRouter.get("/", async (req, res) => {
  const page = Math.min(
    10000,
    Math.max(1, Number.parseInt(req.query.page, 10) || 1),
  );
  const limit = Math.min(
    24,
    Math.max(1, Number.parseInt(req.query.limit, 10) || 9),
  );
  const query = { active: true };
  if (typeof req.query.sport === "string" && SPORTS.includes(req.query.sport))
    query.sport = req.query.sport;
  if (typeof req.query.city === "string" && req.query.city.trim())
    query.city = new RegExp(
      escapeRegex(req.query.city.trim().slice(0, 80)),
      "i",
    );
  if (typeof req.query.q === "string" && req.query.q.trim()) {
    const search = new RegExp(
      escapeRegex(req.query.q.trim().slice(0, 80)),
      "i",
    );
    query.$or = [
      { name: search },
      { address: search },
      { district: search },
      { city: search },
    ];
  }
  const [courts, total] = await Promise.all([
    Court.find(query)
      .select("-source.bookingUrl -source.referenceUrl")
      .sort({ imageUrl: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Court.countDocuments(query),
  ]);
  res.json({ courts: courts.map(publicCourt), total, page, pages: Math.ceil(total / limit) });
});

courtsRouter.get("/:id", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOne({ _id: req.params.id, active: true })
    .select("-source.bookingUrl -source.referenceUrl")
    .populate("owner", "name")
    .lean();
  if (!court) throw httpError(404, "Không tìm thấy sân.");
  res.json({ court: publicCourt(court) });
});

courtsRouter.get("/:id/availability", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOne({
    _id: req.params.id,
    active: true,
  }).lean();
  if (!court) throw httpError(404, "Không tìm thấy sân.");
  if (court.source?.provider === "alobo")
    throw httpError(409, "Lịch trống của sân này chưa được cập nhật.");
  try {
    validateDate(req.query.date);
  } catch (error) {
    throw httpError(400, error.message);
  }
  const bookings = await Booking.find({
    court: court._id,
    date: req.query.date,
    status: "confirmed",
  })
    .select("startMinute")
    .lean();
  const occupied = new Set(bookings.map((booking) => booking.startMinute));
  const slots = buildSlots(court.openMinute, court.closeMinute).map(
    (startMinute) => ({
      startMinute,
      available:
        !occupied.has(startMinute) && isFutureSlot(req.query.date, startMinute),
    }),
  );
  res.json({ date: req.query.date, slots });
});

courtsRouter.post("/", requireAuth, requireOwner, async (req, res) => {
  const court = await Court.create({
    ...courtInput(req.body),
    owner: req.user._id,
  });
  res.status(201).json({ court });
});

courtsRouter.put("/:id", requireAuth, requireOwner, async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOne({
    _id: req.params.id,
    owner: req.user._id,
    active: true,
  });
  if (!court)
    throw httpError(404, "Không tìm thấy sân hoặc bạn không có quyền quản lý.");
  const updates = courtInput(req.body);
  if (
    updates.openMinute !== court.openMinute ||
    updates.closeMinute !== court.closeMinute
  ) {
    const activeBookings = await Booking.find({
      court: court._id,
      status: "confirmed",
    })
      .select("date startMinute")
      .lean();
    if (
      activeBookings.some(
        (booking) =>
          isFutureSlot(booking.date, booking.startMinute) &&
          (booking.startMinute < updates.openMinute ||
            booking.startMinute >= updates.closeMinute),
      )
    )
      throw httpError(409, "Giờ mở cửa mới không bao gồm một số lịch đã đặt.");
  }
  Object.assign(court, updates);
  await court.save();
  res.json({ court });
});

courtsRouter.delete("/:id", requireAuth, requireOwner, async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOneAndUpdate(
    { _id: req.params.id, owner: req.user._id, active: true },
    { active: false },
    { new: true },
  );
  if (!court)
    throw httpError(404, "Không tìm thấy sân hoặc bạn không có quyền quản lý.");
  res.status(204).end();
});
