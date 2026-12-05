import { Router } from "express";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { Court, SPORTS, customerBookableCourt, directoryIllustrationUrl, requiresVenueApproval } from "../models/Court.js";
import { Booking, customerBookingSource, occupiedBookingFilter } from "../models/Booking.js";
import { Review, recomputeCourtRating } from "../models/Review.js";
import { Upload } from "../models/Upload.js";
import { User } from "../models/User.js";
import { requireAuth, requireManager, requireOwner, resolveAuthUser } from "../middleware/auth.js";
import { catalogSchedule, hasCatalogSchedule } from "../lib/catalog-schedule.js";
import { isLocalCourtImage } from "../lib/court-images.js";
import {
  buildCourtPriceTable,
  buildSlots,
  getSlotPrice,
  isFutureSlot,
  validateDate,
  validatePriceRules,
  vietnamNowParts,
} from "../lib/slots.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { getPaymentConfig } from "../lib/vietqr.js";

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
const reviewLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn gửi đánh giá quá nhiều lần, vui lòng chờ và thử lại." },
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

function isValidImageUrl(url) {
  if (!url || isLocalCourtImage(url)) return true;
  if (!/^https:\/\//i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function normalizeSubCourts(value) {
  if (value === undefined || value === null) return ["Sân 1"];
  if (!Array.isArray(value))
    throw httpError(400, "Danh sách sân con không hợp lệ.");
  const cleaned = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== "string")
      throw httpError(400, "Tên sân con không hợp lệ.");
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > 40)
      throw httpError(400, "Tên mỗi sân con tối đa 40 ký tự.");
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      cleaned.push(trimmed);
    }
  }
  if (cleaned.length > 20)
    throw httpError(400, "Mỗi địa điểm tối đa 20 sân con.");
  return cleaned.length ? cleaned : ["Sân 1"];
}

function normalizeAmenities(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value))
    throw httpError(400, "Danh sách tiện ích không hợp lệ.");
  const cleaned = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== "string")
      throw httpError(400, "Tên tiện ích không hợp lệ.");
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > 40)
      throw httpError(400, "Mỗi tiện ích tối đa 40 ký tự.");
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      cleaned.push(trimmed);
    }
  }
  if (cleaned.length > 16)
    throw httpError(400, "Mỗi địa điểm tối đa 16 tiện ích.");
  return cleaned;
}

function normalizeGallery(value, fallbackImageUrl) {
  if (value === undefined || value === null)
    return fallbackImageUrl ? [fallbackImageUrl] : [];
  if (!Array.isArray(value))
    throw httpError(400, "Thư viện ảnh không hợp lệ.");
  const cleaned = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== "string")
      throw httpError(400, "Đường dẫn ảnh trong thư viện không hợp lệ.");
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (!isValidImageUrl(trimmed))
      throw httpError(400, "Đường dẫn ảnh trong thư viện không hợp lệ.");
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      cleaned.push(trimmed);
    }
  }
  if (cleaned.length > 8)
    throw httpError(400, "Thư viện ảnh tối đa 8 ảnh.");
  return cleaned.length ? cleaned : fallbackImageUrl ? [fallbackImageUrl] : [];
}

function normalizeSubCourtPhotos(value, subCourts) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > subCourts.length)
    throw httpError(400, "Mỗi sân con chỉ có một ảnh đại diện.");
  const names = new Set(subCourts);
  return value.map((photo) => {
    const subCourt = typeof photo?.subCourt === "string" ? photo.subCourt.trim() : "";
    const imageUrl = typeof photo?.imageUrl === "string" ? photo.imageUrl.trim() : "";
    if (!names.delete(subCourt) || !imageUrl || imageUrl.length > 500 || !isValidImageUrl(imageUrl))
      throw httpError(400, "Ảnh phải có đường dẫn hợp lệ và thuộc một sân con trong danh sách.");
    return { subCourt, imageUrl };
  });
}

function publicCourt(court) {
  if (court.directoryOnly) {
    const { _id, name, sport, city, district, address } = court;
    const imageUrl = isLocalCourtImage(court.imageUrl) ? court.imageUrl : "";
    const bookingEnabled = court.acceptsBookingRequests === true && hasCatalogSchedule(court);
    return {
      _id, name, sport, city, district, address, imageUrl,
      photoIllustrative: !imageUrl || imageUrl === directoryIllustrationUrl, directoryOnly: true,
      bookingEnabled, bookingRequiresConfirmation: bookingEnabled && requiresVenueApproval(court),
    };
  }
  const { seedKey, ...details } = court;
  const subCourts =
    Array.isArray(court.subCourts) && court.subCourts.length
      ? court.subCourts
      : ["Sân 1"];
  const priceRules = Array.isArray(court.priceRules) ? court.priceRules : [];
  const amenities = Array.isArray(court.amenities) ? court.amenities : [];
  const gallery =
    Array.isArray(court.gallery) && court.gallery.length
      ? court.gallery
      : court.imageUrl
        ? [court.imageUrl]
        : [];
  const prices = [
    court.pricePerHour,
    ...priceRules.map((rule) => rule.pricePerHour),
  ].filter((price) => Number.isFinite(price));
  return {
    ...details,
    subCourts,
    priceRules,
    amenities,
    gallery,
    subCourtPhotos: court.subCourtPhotos || [],
    minPricePerHour: prices.length ? Math.min(...prices) : court.pricePerHour,
    maxPricePerHour: prices.length ? Math.max(...prices) : court.pricePerHour,
    ratingAverage: Number(court.ratingAverage || 0),
    ratingCount: Number(court.ratingCount || 0),
    bookingEnabled: true,
  };
}

function courtInput(body = {}, currentCourt) {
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
    subCourts,
    priceRules,
    amenities,
    gallery,
    subCourtPhotos,
  } = body;
  const fields = [name, city, district, address];
  if (
    fields.some((value) => typeof value !== "string" || !value.trim()) ||
    !SPORTS.includes(sport) ||
    typeof description !== "string" ||
    typeof imageUrl !== "string" ||
    typeof contactPhone !== "string" ||
    !/^[0-9+\s().-]{0,30}$/.test(contactPhone.trim())
  )
    throw httpError(400, "Vui lòng nhập đầy đủ và đúng định dạng thông tin sân.");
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
  const cleanImageUrl = imageUrl.trim();
  if (!isValidImageUrl(cleanImageUrl))
    throw httpError(400, "Đường dẫn ảnh không hợp lệ.");
  let normalizedRules = [];
  if (priceRules !== undefined) {
    try {
      normalizedRules = validatePriceRules(priceRules);
    } catch (error) {
      throw httpError(400, error.message);
    }
  }
  const courtNames = normalizeSubCourts(subCourts);
  const previousGallery = currentCourt?.gallery?.filter((url) => url !== currentCourt.imageUrl);
  const previousPhotos = currentCourt?.subCourtPhotos?.filter((photo) =>
    courtNames.includes(photo.subCourt),
  );
  const normalizedGallery = normalizeGallery(gallery === undefined ? previousGallery : gallery, cleanImageUrl);
  const normalizedSubCourtPhotos = normalizeSubCourtPhotos(subCourtPhotos === undefined ? previousPhotos : subCourtPhotos, courtNames);
  if (currentCourt?.directoryOnly && [cleanImageUrl, ...normalizedGallery, ...normalizedSubCourtPhotos.map((photo) => photo.imageUrl)]
    .some((url) => url && !isLocalCourtImage(url))) {
    throw httpError(400, "Vui lòng tải ảnh sân lên Mân Đàn.FC.");
  }
  return {
    name,
    sport,
    city,
    district,
    address,
    description,
    imageUrl: cleanImageUrl,
    contactPhone: contactPhone.trim(),
    pricePerHour: price,
    openMinute: open,
    closeMinute: close,
    subCourts: courtNames,
    priceRules: normalizedRules,
    amenities: normalizeAmenities(amenities),
    gallery: normalizedGallery,
    subCourtPhotos: normalizedSubCourtPhotos,
  };
}

courtsRouter.get("/cities", async (_req, res) => {
  const values = await Court.distinct("city", { active: true });
  const cities = [...new Set(values.filter((value) => typeof value === "string").map((value) => value.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "vi"));
  res.json({ cities });
});

courtsRouter.get("/", async (req, res) => {
  const page = Math.min(
    10000,
    Math.max(1, Number.parseInt(req.query.page, 10) || 1),
  );
  const limit = Math.min(
    24,
    Math.max(1, Number.parseInt(req.query.limit, 10) || 12),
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
  if (minPrice !== null || maxPrice !== null || ["price_asc", "price_desc"].includes(req.query.sort)) {
    query.pricePerHour = {
      $type: "number",
      ...(minPrice !== null ? { $gte: minPrice } : {}),
      ...(maxPrice !== null ? { $lte: maxPrice } : {}),
    };
  }
  if (req.query.availableOnly === "1") {
    query.$and = [customerBookableCourt];
    const targetDate = typeof req.query.date === "string" && req.query.date ? req.query.date : vietnamNowParts().today;
    try {
      validateDate(targetDate);
    } catch (error) {
      throw httpError(400, error.message);
    }
    const candidates = await Court.find(query).select("_id openMinute closeMinute subCourts").lean();
    const candidateIds = candidates.map((court) => court._id);
    const booked = candidateIds.length
      ? await Booking.find({
          court: { $in: candidateIds },
          date: targetDate,
          ...occupiedBookingFilter(),
        })
          .select("court subCourt startMinute")
          .lean()
      : [];
    const occupiedMap = new Map();
    for (const booking of booked) {
      const key = String(booking.court);
      if (!occupiedMap.has(key)) occupiedMap.set(key, new Set());
      occupiedMap.get(key).add(`${booking.subCourt || "Sân 1"}:${booking.startMinute}`);
    }
    const availableIds = candidates
      .filter((court) => {
        const occupied = occupiedMap.get(String(court._id)) || new Set();
        const subCourts = court.subCourts?.length ? court.subCourts : ["Sân 1"];
        const slots = buildSlots(court.openMinute, court.closeMinute);
        return subCourts.some((subCourt) =>
          slots.some(
            (slot) =>
              !occupied.has(`${subCourt}:${slot}`) && isFutureSlot(targetDate, slot),
          ),
        );
      })
      .map((court) => court._id);
    query._id = { $in: availableIds };
  }
  const sortOption = req.query.sort === "price_asc"
    ? { pricePerHour: 1, createdAt: -1, _id: -1 }
    : req.query.sort === "price_desc"
      ? { pricePerHour: -1, createdAt: -1, _id: -1 }
      : { createdAt: -1, _id: -1 };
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
  const detail = publicCourt(court);
  if (court.directoryOnly) {
    if (detail.bookingEnabled) Object.assign(detail, catalogSchedule(court), { pricePerHour: court.pricePerHour, priceRules: court.priceRules || [] });
    return res.json({ court: detail });
  }
  const priceTable = buildCourtPriceTable(detail);
  const hourlyPrices = priceTable.map((row) => row.pricePerHour);
  res.json({
    court: {
      ...detail,
      priceTable,
      minPricePerHour: hourlyPrices.length ? Math.min(...hourlyPrices) : detail.pricePerHour,
      maxPricePerHour: hourlyPrices.length ? Math.max(...hourlyPrices) : detail.pricePerHour,
    },
  });
});

courtsRouter.get("/:id/availability", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOne({
    _id: req.params.id,
    active: true,
    ...customerBookableCourt,
  }).lean();
  if (!court || (court.directoryOnly && !hasCatalogSchedule(court))) throw httpError(404, "Không tìm thấy sân.");
  try {
    validateDate(req.query.date);
  } catch (error) {
    throw httpError(400, error.message);
  }
  const subCourts =
    Array.isArray(court.subCourts) && court.subCourts.length
      ? court.subCourts
      : ["Sân 1"];
  const times = buildSlots(court.openMinute, court.closeMinute);
  const bookings = await Booking.find({
    court: court._id,
    date: req.query.date,
    ...occupiedBookingFilter(),
  })
    .select("subCourt startMinute source")
    .lean();
  const occupiedMap = new Map(
    bookings.map((booking) => [
      `${booking.subCourt || "Sân 1"}:${booking.startMinute}`,
      booking.source || "online",
    ]),
  );
  const matrix = subCourts.map((subCourt) => ({
    subCourt,
    slots: times.map((startMinute) => {
      const source = occupiedMap.get(`${subCourt}:${startMinute}`);
      const locked = source === "owner_lock";
      const tournamentReserved = source === "tournament";
      const booked = Boolean(source) && !locked && !tournamentReserved;
      return {
        startMinute,
        booked,
        locked,
        tournamentReserved,
        available: !source && isFutureSlot(req.query.date, startMinute),
        price: getSlotPrice(court, req.query.date, startMinute),
      };
    }),
  }));
  res.json({
    date: req.query.date,
    subCourts,
    times,
    matrix,
    slots: matrix[0]?.slots || [],
  });
});

courtsRouter.get("/:id/reviews", async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOne({ _id: req.params.id, active: true })
    .select("ratingAverage ratingCount")
    .lean();
  if (!court) throw httpError(404, "Không tìm thấy sân.");
  const [{ user }, reviews] = await Promise.all([
    resolveAuthUser(req),
    Review.find({ court: court._id })
      .sort({ updatedAt: -1 })
      .limit(50)
      .populate("user", "name")
      .lean(),
  ]);
  let canReview = false;
  let myReview = null;
  if (user) {
    const hasBooked = await Booking.exists({
      court: court._id,
      user: user._id,
      status: "confirmed",
      source: customerBookingSource,
    });
    canReview = Boolean(hasBooked);
    myReview =
      reviews.find((item) => String(item.user?._id) === String(user._id)) ||
      null;
  }
  res.json({
    ratingAverage: Number(court.ratingAverage || 0),
    ratingCount: Number(court.ratingCount || 0),
    reviews,
    canReview,
    myReview,
  });
});

courtsRouter.post("/:id/reviews", requireAuth, reviewLimit, async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  const court = await Court.findOne({ _id: req.params.id, active: true }).lean();
  if (!court) throw httpError(404, "Không tìm thấy sân.");
  const rating = Number(req.body?.rating);
  const comment = typeof req.body?.comment === "string" ? req.body.comment.trim() : "";
  if (!Number.isInteger(rating) || rating < 1 || rating > 5)
    throw httpError(400, "Số sao đánh giá phải từ 1 đến 5.");
  if (comment.length > 800)
    throw httpError(400, "Nội dung đánh giá tối đa 800 ký tự.");
  const hasBooked = await Booking.exists({
    court: court._id,
    user: req.user._id,
    status: "confirmed",
    source: customerBookingSource,
  });
  if (!hasBooked)
    throw httpError(403, "Bạn cần đặt sân này trước khi gửi đánh giá.");
  const review = await Review.findOneAndUpdate(
    { court: court._id, user: req.user._id },
    { rating, comment },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true },
  )
    .populate("user", "name")
    .lean();
  const summary = await recomputeCourtRating(court._id);
  res.status(201).json({ review, ...summary });
});

courtsRouter.delete("/:id/reviews/mine", requireAuth, async (req, res) => {
  if (!validateObjectId(req.params.id))
    throw httpError(404, "Không tìm thấy sân.");
  await Review.deleteOne({ court: req.params.id, user: req.user._id });
  const summary = await recomputeCourtRating(req.params.id);
  res.json(summary);
});

courtsRouter.post("/", requireAuth, requireManager, createCourtLimit, async (req, res) => {
  const input = courtInput(req.body);
  const session = await mongoose.startSession();
  let court;
  try {
    await session.withTransaction(async () => {
      const activeUser = await User.updateOne(
        { _id: req.user._id, role: { $in: ["owner", "admin"] }, deletedAt: null },
        { $inc: { courtWriteVersion: 1 } }, { session },
      );
      if (!activeUser.matchedCount) throw httpError(401, "Tài khoản không còn hoạt động.");
      [court] = await Court.create([{ ...input, owner: req.user._id }], { session });
    });
  } finally {
    await session.endSession();
  }
  res.status(201).json({ court: publicCourt(court.toObject()) });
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
  const updates = courtInput(req.body, court);
  if (court.directoryOnly) {
    const { verifiedForCheckout, confirmedVenueRates } = req.body;
    if (verifiedForCheckout !== undefined && typeof verifiedForCheckout !== "boolean")
      throw httpError(400, "Chế độ thanh toán không hợp lệ.");
    const previous = court.toObject();
    const scheduleChanged = ["openMinute", "closeMinute", "subCourts", "pricePerHour", "priceRules"]
      .some((field) => JSON.stringify(updates[field]) !== JSON.stringify(previous[field]));
    if (verifiedForCheckout === true) {
      if ((!court.verifiedForCheckout || scheduleChanged) && confirmedVenueRates !== true)
        throw httpError(400, "Hãy xác nhận giá, số sân con và giờ hoạt động với cơ sở trước khi bật thanh toán ngay.");
      if (!court.acceptsBookingRequests || !getPaymentConfig().configured || updates.pricePerHour <= 0 ||
        updates.priceRules.some((rule) => rule.pricePerHour <= 0))
        throw httpError(409, "Cần có lịch, giá và cấu hình VietQR hợp lệ để bật thanh toán ngay.");
      updates.verifiedForCheckout = true;
    } else if (verifiedForCheckout === false || scheduleChanged) {
      updates.verifiedForCheckout = false;
    }
  }
  const slotsChanged = updates.openMinute !== court.openMinute || updates.closeMinute !== court.closeMinute ||
    JSON.stringify(updates.subCourts) !== JSON.stringify(court.subCourts);
  const previousUrls = new Set(
    [
      court.imageUrl,
      ...(court.gallery || []),
      ...(court.subCourtPhotos || []).map((photo) => photo.imageUrl),
    ].filter(Boolean),
  );
  const saved = await Court.db.transaction(async (session) => {
    const result = await Court.findOneAndUpdate({ _id: court._id, active: true, updatedAt: court.updatedAt ?? null,
      ...(req.user.role === "admin" ? {} : { owner: req.user._id }),
    }, { $set: updates }, { session, new: true, runValidators: true }).lean();
    if (!result) throw httpError(409, "Sân vừa thay đổi. Vui lòng tải lại trước khi lưu.");
    if (slotsChanged) {
      const activeBookings = await Booking.find({ court: court._id, date: { $gte: vietnamNowParts().today }, ...occupiedBookingFilter() })
        .select("date startMinute subCourt").session(session).lean();
      const nextSubSet = new Set(updates.subCourts);
      if (activeBookings.some((booking) => isFutureSlot(booking.date, booking.startMinute) &&
        (booking.startMinute < updates.openMinute || booking.startMinute >= updates.closeMinute || !nextSubSet.has(booking.subCourt || "Sân 1"))))
        throw httpError(409, "Lịch mới xung đột với khung giờ đã đặt hoặc đang giữ chỗ.");
    }
    return result;
  });
  const activeUrls = new Set(
    [
      saved.imageUrl,
      ...(saved.gallery || []),
      ...(saved.subCourtPhotos || []).map((photo) => photo.imageUrl),
    ].filter(Boolean),
  );
  for (const prevUrl of previousUrls) {
    if (activeUrls.has(prevUrl)) continue;
    const match = /^\/api\/courts\/uploads\/([a-f0-9]{24})$/i.exec(prevUrl);
    if (
      match &&
      !(await Court.exists({
        $or: [{ imageUrl: prevUrl }, { gallery: prevUrl }, { "subCourtPhotos.imageUrl": prevUrl }],
      }))
    ) {
      await Upload.deleteOne({ _id: match[1] });
    }
  }
  res.json({ court: publicCourt(saved) });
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
