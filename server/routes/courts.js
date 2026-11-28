import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { Court, SPORTS } from "../models/Court.js";
import { Booking } from "../models/Booking.js";
import { Upload } from "../models/Upload.js";
import { requireManager, requireOwner } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { buildSlots, isFutureSlot, validateDate, vietnamNowParts } from "../lib/slots.js";
import { httpError, validateObjectId } from "../lib/http.js";

export const courtsRouter = Router();
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const uploadLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn tải ảnh quá nhiều lần, vui lòng chờ và thử lại." },
});
const createCourtLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn tạo sân quá nhiều lần, vui lòng chờ và thử lại." },
});

function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return "image/jpeg";
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return "image/png";
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return "image/webp";
  return null;
}

function publicCourt(court) {
  const { seedKey, ...details } = court;
  return {
    ...details,
    bookingEnabled: true,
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
    contactPhone = "",
    pricePerHour,
    openMinute,
    closeMinute,
  } = body;
  const fields = [name, city, district, address];
  if (
    fields.some((value) => typeof value !== "string" || !value.trim()) ||
    !SPORTS.includes(sport) ||
    typeof description !== "string" ||
    typeof imageUrl !== "string" ||
    typeof contactPhone !== "string" ||
    contactPhone.trim().length > 30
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
    !/^\/images\/(?:courts\/)?[a-z0-9-]+\.(png|jpe?g|webp)$/i.test(imageUrl) &&
    !/^\/api\/courts\/uploads\/[a-f0-9]{24}$/i.test(imageUrl)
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
    contactPhone: contactPhone.trim(),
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
  const minPrice = req.query.minPrice !== undefined && req.query.minPrice !== "" ? Number(req.query.minPrice) : null;
  const maxPrice = req.query.maxPrice !== undefined && req.query.maxPrice !== "" ? Number(req.query.maxPrice) : null;
  if (
    (minPrice !== null && (!Number.isFinite(minPrice) || minPrice < 0)) ||
    (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0))
  ) {
    throw httpError(400, "Khoảng giá không hợp lệ.");
  }
  if (minPrice !== null || maxPrice !== null) {
    query.pricePerHour = {
      ...(minPrice !== null ? { $gte: minPrice } : {}),
      ...(maxPrice !== null ? { $lte: maxPrice } : {}),
    };
  }
  if (req.query.availableOnly === "1") {
    const targetDate = typeof req.query.date === "string" && req.query.date ? req.query.date : vietnamNowParts().today;
    try {
      validateDate(targetDate);
    } catch (error) {
      throw httpError(400, error.message);
    }
    const candidates = await Court.find(query).select("_id openMinute closeMinute").lean();
    const candidateIds = candidates.map((court) => court._id);
    const booked = candidateIds.length
      ? await Booking.aggregate([
          { $match: { court: { $in: candidateIds }, date: targetDate, status: "confirmed" } },
          { $group: { _id: "$court", starts: { $addToSet: "$startMinute" } } },
        ])
      : [];
    const occupiedMap = new Map(booked.map((item) => [String(item._id), new Set(item.starts)]));
    const availableIds = candidates
      .filter((court) => {
        const occupied = occupiedMap.get(String(court._id)) || new Set();
        return buildSlots(court.openMinute, court.closeMinute).some(
          (slot) => !occupied.has(slot) && isFutureSlot(targetDate, slot),
        );
      })
      .map((court) => court._id);
    query._id = { $in: availableIds };
  }
  const sortOption = req.query.sort === "price_asc"
    ? { pricePerHour: 1, createdAt: -1 }
    : req.query.sort === "price_desc"
      ? { pricePerHour: -1, createdAt: -1 }
      : { createdAt: -1 };
  const [courts, total] = await Promise.all([
    Court.find(query)
      .select("-seedKey")
      .sort(sortOption)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Court.countDocuments(query),
  ]);
  res.json({ courts: courts.map(publicCourt), total, page, pages: Math.ceil(total / limit) });
});

courtsRouter.post("/upload", requireAuth, requireManager, uploadLimit, async (req, res) => {
  if (!req.user.emailVerified && !req.user.phoneVerified) {
    const error = httpError(403, "Hãy xác thực email hoặc số điện thoại trước khi tải ảnh lên.");
    error.code = "VERIFICATION_REQUIRED";
    throw error;
  }
  const { dataUrl } = req.body ?? {};
  const match =
    typeof dataUrl === "string"
      ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
      : null;
  if (!match) throw httpError(400, "Định dạng ảnh không hợp lệ. Chỉ hỗ trợ JPG, PNG hoặc WebP.");
  const declaredType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 2 * 1024 * 1024)
    throw httpError(400, "Ảnh vượt quá dung lượng tối đa 2 MB.");
  const actualType = detectImageType(buffer);
  if (!actualType || actualType !== declaredType)
    throw httpError(400, "Tệp ảnh không hợp lệ hoặc bị hỏng.");
  const doc = await Upload.create({ owner: req.user._id, contentType: actualType, data: buffer });
  res.status(201).json({ imageUrl: `/api/courts/uploads/${doc._id}` });
});

courtsRouter.get("/uploads/:id", async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy ảnh.");
  const doc = await Upload.findById(req.params.id).lean();
  if (!doc) throw httpError(404, "Không tìm thấy ảnh.");
  const buffer = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer);
  res.set({
    "Content-Type": doc.contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  res.send(buffer);
});

courtsRouter.get("/:id", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOne({ _id: req.params.id, active: true })
    .select("-seedKey")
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

courtsRouter.post("/", requireAuth, requireManager, createCourtLimit, async (req, res) => {
  const court = await Court.create({
    ...courtInput(req.body),
    owner: req.user._id,
  });
  res.status(201).json({ court });
});

courtsRouter.put("/:id", requireAuth, requireManager, async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOne({
    _id: req.params.id,
    active: true,
    ...(req.user.role === "admin" ? {} : { owner: req.user._id }),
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
  const previousImage = court.imageUrl;
  Object.assign(court, updates);
  await court.save();
  if (previousImage && previousImage !== court.imageUrl) {
    const match = /^\/api\/courts\/uploads\/([a-f0-9]{24})$/i.exec(previousImage);
    if (match && (await Court.countDocuments({ imageUrl: previousImage })) === 0) {
      await Upload.deleteOne({ _id: match[1] });
    }
  }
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
