import { Court, SPORTS, customerBookableCourt } from "../models/Court.js";
import { Booking, occupiedBookingFilter } from "../models/Booking.js";
import { httpError, validateObjectId } from "./http.js";
import { buildSlots, validateDate, vietnamNowParts } from "./slots.js";
import { forecastForAssistant } from "../routes/weather.js";
import { recommendWeatherSlots } from "../../src/lib/weather-suggestions.js";
import { hasCatalogSchedule } from "./catalog-schedule.js";

const maxCourts = 500;
const placePattern = /^[\p{L}\p{N}\s.,'/-]+$/u;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function recommendCourts(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw httpError(400, "Yêu cầu gợi ý không hợp lệ.");
  const { date, city = "", district = "", courtId = "", sport = "", coordinates = null } = input;
  try { validateDate(date); } catch { throw httpError(400, "Ngày tìm sân không hợp lệ."); }
  if (typeof city !== "string" || city.length > 80 || (city.trim() && !placePattern.test(city.trim())) ||
      typeof district !== "string" || district.length > 80 || (district.trim() && !placePattern.test(district.trim())) ||
      typeof sport !== "string" || (sport && !SPORTS.includes(sport)) ||
      typeof courtId !== "string" || (courtId && !validateObjectId(courtId))) throw httpError(400, "Thông tin tìm sân không hợp lệ.");
  if (coordinates !== null && (!coordinates || typeof coordinates !== "object" || Array.isArray(coordinates) ||
      typeof coordinates.latitude !== "number" || !Number.isFinite(coordinates.latitude) || Math.abs(coordinates.latitude) > 90 ||
      typeof coordinates.longitude !== "number" || !Number.isFinite(coordinates.longitude) || Math.abs(coordinates.longitude) > 180)) {
    throw httpError(400, "Vị trí không hợp lệ.");
  }

  let selectedCourt = null;
  if (courtId) {
    selectedCourt = await Court.findOne({ _id: courtId, active: true, ...customerBookableCourt })
      .select("city district directoryOnly openMinute closeMinute subCourts pricePerHour").lean();
    if (!selectedCourt || (selectedCourt.directoryOnly && !hasCatalogSchedule(selectedCourt))) {
      throw httpError(404, "Không tìm thấy sân đang nhận đặt lịch.");
    }
  }
  const selectedCity = selectedCourt?.city || city.trim();
  const weatherInput = selectedCourt
    ? { city: selectedCourt.city, district: selectedCourt.district, date }
    : { city: selectedCity, district: district.trim(), coordinates, date };
  const forecast = await forecastForAssistant(weatherInput).catch(() => null);
  const weather = forecast ? { location: forecast.location, current: forecast.current, days: forecast.day ? { [date]: forecast.day } : {}, hours: forecast.hours, updatedAt: forecast.updatedAt } : null;
  if (!selectedCity) return { status: "choose-city", forecast: weather, recommendations: [], checked: 0, complete: true };
  if (!forecast?.hours?.length) return { status: "missing-weather", forecast: weather, recommendations: [], checked: 0, complete: false };

  const query = { active: true, ...customerBookableCourt,
    ...(courtId ? { _id: courtId } : { city: new RegExp(`^${escapeRegex(selectedCity)}$`, "i") }), ...(sport ? { sport } : {}) };
  const [courts, total] = await Promise.all([
    Court.find(query).sort({ _id: 1 })
      .select("name sport city district openMinute closeMinute subCourts directoryOnly pricePerHour").limit(maxCourts).lean(),
    Court.countDocuments(query),
  ]);
  const ids = courts.map((court) => court._id);
  const bookings = ids.length ? await Booking.find({ court: { $in: ids }, date, ...occupiedBookingFilter() }).select("court subCourt startMinute").lean() : [];
  const occupied = new Map();
  for (const booking of bookings) {
    const id = String(booking.court);
    if (!occupied.has(id)) occupied.set(id, new Set());
    occupied.get(id).add(`${booking.subCourt || "Sân 1"}:${booking.startMinute}`);
  }

  const options = [];
  let checked = 0;
  let failed = false;
  let missingWeather = false;
  const { today, currentMinute } = vietnamNowParts();
  const minimumStart = date < today ? 1440 : date === today ? currentMinute + 1 : 0;
  for (const court of courts) {
    if (court.directoryOnly && !hasCatalogSchedule(court)) {
      failed = true;
      continue;
    }
    try {
      const blocked = occupied.get(String(court._id)) || new Set();
      const times = buildSlots(court.openMinute, court.closeMinute);
      const matrix = (court.subCourts?.length ? court.subCourts : ["Sân 1"]).map((subCourt) => ({
        subCourt, slots: times.map((startMinute) => ({ startMinute, available: startMinute >= minimumStart && !blocked.has(`${subCourt}:${startMinute}`) })),
      }));
      const scoring = { date, hours: forecast.hours, matrix, minimumStart };
      const fullHour = recommendWeatherSlots(scoring);
      const halfHour = recommendWeatherSlots({ ...scoring, durationMinutes: 30 });
      const durationMinutes = fullHour.status === "ok" ? 60 : 30;
      const result = durationMinutes === 60 ? fullHour : halfHour;
      missingWeather ||= Boolean(halfHour.missingForecast);
      checked += 1;
      for (const slot of result.options) options.push({ court: { _id: court._id, name: court.name, sport: court.sport }, slot: { ...slot, endMinute: slot.startMinute + durationMinutes } });
    } catch { failed = true; }
  }
  options.sort((a, b) => a.slot.score - b.slot.score || (b.slot.endMinute - b.slot.startMinute) - (a.slot.endMinute - a.slot.startMinute) || a.slot.startMinute - b.slot.startMinute);
  const recommendations = courtId ? options.slice(0, 3) : options.filter((item, index) => options.findIndex((other) => other.court.sport === item.court.sport) === index);
  const complete = !failed && !missingWeather && checked === total;
  return { status: recommendations.length ? "ok" : complete ? "none" : "partial", forecast: weather, recommendations, checked, total, complete, missingWeather, failed: failed || checked !== total, checkedAt: new Date().toISOString() };
}
