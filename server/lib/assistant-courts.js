import { Booking, occupiedBookingFilter } from "../models/Booking.js";
import { Court, SPORTS, bookableCourt, customerBookableCourt } from "../models/Court.js";
import { forecastForAssistant } from "../routes/weather.js";
import { assessWeatherSlots } from "../../src/lib/weather-suggestions.js";
import { isShortAcknowledgement, normalizeMessage, recentCourtRecommendation, refersToCourtRecommendation } from "./assistant-topics.js";
import { validateObjectId } from "./http.js";
import { buildSlots, validateDate, vietnamNowParts } from "./slots.js";
import { hasCatalogSchedule } from "./catalog-schedule.js";

const maxPublicCourts = 2_000;
const maxManagedCourts = 500;
const maxResults = 5;
const discoveryRequest = /\b(?:tim san|goi y san|chon san|dat san|dat cho khach|xem san|san (?:gi|nao)|(?:co|con) (?:nhung |cac )?san(?: nao)?|cac san(?: nao)?|(?:co|con) (?:cho|lich) (?:nao|khong|trong)|lich trong|san trong|gio trong|khung gio nao|con gio nao)\b/;
const otherRequest = /\b(?:doanh thu|bao cao|giai dau|mat khau|tai khoan|thanh toan|hoa don|doi nhom|huy lich|doi lich|(?:mo )?khoa (?:gio|lich|san|khung gio)|an san|hien san|xoa san)\b/;
const bookingHelp = /\b(?:lam sao|huong dan|cach|quy trinh)\b.*\b(?:dat san|tim san)\b/;
export const bookingRequest = /\b(?:dat (?:san|lich|giup|ho|cho (?:minh|toi|khach))|muon dat|(?:toi|minh|em) muon choi)\b/;
export const nearbyCourtRequest = /\b(?:gan day|quanh day|(?:gan|quanh|khu vuc|o cho) (?:cho )?(?:toi|minh|em)|cho (?:toi|minh|em)(?: luon| nhe| hom nay| hnay| va ngay|$)|noi (?:toi|minh|em) (?:o|dang o))\b/;
const normalize = (value) => normalizeMessage(value).replace(/[^a-z0-9]+/g, " ").trim();
const contains = (text, phrase) => Boolean(phrase) && ` ${text} `.includes(` ${phrase} `);
const cleanPlace = (value) => typeof value === "string" && /^[\p{L}\p{N} .,'-]{1,80}$/u.test(value.trim()) ? value.trim() : "";
const cityKey = (value) => normalize(value).replace(/^(?:tp|thanh pho|tinh) /, "").replace(/^(?:hcm|tphcm|sai gon)$/, "ho chi minh").replace(/^hn$/, "ha noi");
const weekdayShift = new Map([["sang", [0, 720]], ["trua", [720, 840]], ["chieu", [840, 1080]], ["toi", [1080, 1440]]]);
const sportAliases = new Map([["da bong", "Bóng đá"], ["badminton", "Cầu lông"], ["football", "Bóng đá"], ["basketball", "Bóng rổ"]]);
export function assistantSportOf(message) {
  const text = normalize(message);
  return SPORTS.find((sport) => contains(text, normalize(sport))) ||
    [...sportAliases].find(([alias]) => contains(text, alias))?.[1] || "";
}
export function isAssistantSportSearch(message, sport = assistantSportOf(message)) {
  if (!sport) return false;
  const text = normalize(message);
  return text === normalize(sport) || sportAliases.has(text) ||
    /\b(?:o dau|muon (?:choi|danh)|can tim|con (?:trong|cho|lich)|tim|goi y|vai san|nhung san)\b/.test(text);
}
const validId = (id) => typeof id === "string" && validateObjectId(id);
const validMinute = (minute) => Number.isInteger(minute) && minute >= 0 && minute <= 1440 && minute % 30 === 0;

function addDays(date, days) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

function validDate(value) {
  try {
    validateDate(value);
    return true;
  } catch {
    return false;
  }
}

function parseDate(text, today) {
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (iso) return iso[0];
  if (/\b(?:ngay kia|ngay mot)\b|^mot$/.test(text)) return addDays(today, 2);
  if (/\b(?:ngay mai|toi mai|sang mai|trua mai|chieu mai|de mai|the mai|vao mai)\b|^mai\b/.test(text) ||
      /\b(?:san|gio) (?:do|ay|y|kia) mai\b/.test(text)) return addDays(today, 1);
  if (/\b(?:hom nay|hnay|toi nay|sang nay|chieu nay|trua nay)\b/.test(text)) return today;
  const local = text.match(/\b(?:ngay\s+)?(\d{1,2})([/.-])(\d{1,2})(?:[/.-](\d{4}))?\b/);
  if (local && (local[2] !== "-" || local[4] || local[0].startsWith("ngay "))) {
    const [, day, , month, year = today.slice(0, 4)] = local;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return "";
}

function parseTime(text, bare = false) {
  const input = text.replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/\.]\d{1,2}(?:[/\.]\d{4})?\b|\b\d{1,2}-\d{1,2}-\d{4}\b|\bngay\s+\d{1,2}-\d{1,2}\b/g, " ");
  const toMinutes = (hour, minutes, period) => {
    const hourOfDay = Number(hour);
    const offset = hourOfDay < 12 && /^(?:trua|chieu|toi)$/.test(period || "") ? 12 : 0;
    return minutes < 60 && hourOfDay <= 24 ? (hourOfDay + offset) * 60 + minutes : NaN;
  };
  const clock = /\b(\d{1,2})\s*(?:(?:[:h]|gio\s+)\s*(\d{1,2})|(?:h|gio)\s*(ruoi)\b|h\b|gio\b)(?!\w)(?:\s+(sang|trua|chieu|toi)(?!\s+\d)\b)?/g;
  const matches = [...input.matchAll(clock)].slice(0, 2);
  const clockValues = matches.map(([, hour, minute, half, period]) => toMinutes(hour, half ? 30 : Number(minute || 0), period));
  if (matches.length === 2 && !matches[0][4] && matches[1][4] &&
    /^\s*(?:-|–|den|toi)\s*$/.test(input.slice(matches[0].index + matches[0][0].length, matches[1].index)) &&
    clockValues[0] < 720 && clockValues[0] + 720 < clockValues[1]) {
    clockValues[0] += 720;
  }
  if (matches.length < 2) {
    const range = input.match(/\b(\d{1,2})\s*(?:h|gio)?\s*(?:-|–|den|toi)\s*(\d{1,2})\s*(?:h|gio)\b(?:\s+(sang|trua|chieu|toi)\b)?/);
    if (range) return [toMinutes(range[1], 0, range[3]), toMinutes(range[2], 0, range[3])];
  }
  if (!clockValues.length) {
    const fullHours = input.match(/\b(\d{1,2})\s*(?:-|–|den|toi)\s*(\d{1,2})(?:\s+(trua|chieu|toi)\b)?\b/);
    const periodHour = input.match(/\b(\d{1,2})\s+(trua|chieu|toi)\b/);
    if (fullHours) clockValues.push(toMinutes(fullHours[1], 0, fullHours[3]), toMinutes(fullHours[2], 0, fullHours[3]));
    else if (periodHour) clockValues.push(toMinutes(periodHour[1], 0, periodHour[2]));
    else if (bare && /^\s*(?:luc )?\d{2}\s*$/.test(input)) clockValues.push(Number(input.match(/\d{2}/)[0]) * 60);
  }
  return clockValues.slice(0, 2);
}

function stateFrom(value) {
  const state = value?.criteria;
  if (!state || typeof state !== "object" || Array.isArray(state)) return null;
  return {
    booking: state.booking === true,
    anySport: state.anySport === true,
    awaiting: ["sport", "date", "area"].includes(state.awaiting) ? state.awaiting : "",
    date: validDate(state.date) ? state.date : "",
    city: cleanPlace(state.city),
    area: cleanPlace(state.area),
    sport: SPORTS.includes(state.sport) ? state.sport : "",
    courtId: validId(state.courtId) ? state.courtId : "",
    startMinute: validMinute(state.startMinute) && state.startMinute < 1440 ? state.startMinute : null,
    endMinute: validMinute(state.endMinute) ? state.endMinute : null,
    shift: weekdayShift.has(state.shift) ? state.shift : "",
    subCourt: typeof state.subCourt === "string" && state.subCourt.length <= 40 ? state.subCourt : "",
  };
}

function rememberedCourts(context, date) {
  if (!Array.isArray(context?.courts)) return [];
  const courts = new Map();
  for (const court of context.courts.slice(0, maxResults)) {
    if (!validId(court?._id) || courts.has(court._id)) continue;
    const slots = Array.isArray(court.slots) ? court.slots.slice(0, 3).filter((slot) =>
      slot && date && (slot.date ?? date) === date && validMinute(slot.startMinute) &&
      validMinute(slot.endMinute) && slot.endMinute > slot.startMinute &&
      typeof slot.subCourt === "string" && slot.subCourt.trim() && slot.subCourt.length <= 40) : [];
    courts.set(court._id, { id: court._id, slots });
  }
  return [...courts.values()];
}

const formatTime = (minute) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

function explicitArea(text) {
  const leading = text.match(/^(.+?)\s+(?:co|con)\s+(?:(?:nhung|cac)\s+)?san\b/);
  const marked = text.match(/\b(?:o|tai|quanh|gan|khu vuc)\s+(.+)$/);
  for (const fragment of [marked?.[1], leading?.[1]]) {
    if (!fragment) continue;
    const candidate = fragment.replace(/^(?:o|tai|quanh|gan|khu vuc)\s+/, "")
      .split(/\s+(?:(?:co|con) (?:nhung |cac )?san\b|(?:ngay|hom|mai|luc|buoi|sang|chieu|toi|khung|choi|dat)\b|\d{1,2}(?:h|:))/)[0]
      .replace(/\b(?:nhi|nhe|a|vay|khong|k|ko|con|di)\s*$/g, "").trim();
    if (candidate && !/^(?:dau|do|gan day|day|minh|toi|san|phu hop)(?:\s|$)/.test(candidate) && candidate.split(" ").length <= 8) {
      return cleanPlace(candidate);
    }
  }
  return "";
}

function areaMatches(court, area) {
  const place = normalize(area).replace(/^(?:tp|thanh pho|tinh|quan|huyen|phuong|xa) /, "");
  const address = normalize(`${court.district} ${court.address} ${court.city}`);
  return cityKey(court.city) === cityKey(area) || contains(address, place) ||
    (place.includes(" ") && place.split(" ").every((word) => contains(address, word)));
}

function areaNames(courts) {
  const names = new Set();
  for (const court of courts) {
    names.add(court.city);
    names.add(court.district);
    for (const part of court.address?.split(",") || []) {
      const name = part.trim().replace(/^(?:đường|phố|phường|khu vực)\s+/iu, "");
      if (normalize(name).split(" ").length >= 2) {
        names.add(name);
        if (/^(?!quận|huyện|phường)\D+\s\d+$/iu.test(name)) names.add(name.replace(/\s\d+$/, ""));
      }
    }
  }
  return [...names].filter(cleanPlace).sort((a, b) => normalize(b).length - normalize(a).length);
}

function namesInText(courts, text) {
  const names = courts.filter((court) => contains(text, normalize(court.name)));
  const longest = Math.max(0, ...names.map((court) => normalize(court.name).length));
  return names.filter((court) => normalize(court.name).length === longest);
}

function ordinalOf(text) {
  const choice = text.match(/^(?:(?:chon|lay|dat|xem) )?(?:(?:san|lua chon|so)(?: so| thu)? )?([1-5])(?: di| nhe)?$/) ||
    text.match(/\b(?:san (?:so|thu)|lua chon(?: so| thu)?) ([1-5])\b/);
  if (choice) return Number(choice[1]) - 1;
  const word = text.match(/\b(?:san|lua chon) thu (nhat|hai|ba|tu|nam)\b/)?.[1];
  return word ? ["nhat", "hai", "ba", "tu", "nam"].indexOf(word) : -1;
}

function pickedSubCourt(text, court) {
  const normalizedName = normalize(court.name);
  const selection = text.replace(normalizedName, "");
  return court.subCourts?.find((name) => contains(selection, normalize(name))) || "";
}

function resultFor(reply, criteria, courts = []) {
  return { reply, discovery: { criteria, courts } };
}

function askForBookingCriteria(state, court, anyDate) {
  if (!state.sport && !state.anySport && !court) {
    return resultFor("Bạn muốn đặt sân môn nào?", { ...state, awaiting: "sport" });
  }
  if (!state.date && !anyDate) {
    return resultFor("Bạn muốn chơi ngày nào? Ví dụ hôm nay, ngày mai hoặc 12/12.", { ...state, awaiting: "date" });
  }
  if (!court && !state.area && !state.city) {
    return resultFor("Bạn muốn tìm sân ở quận hoặc thành phố nào?", { ...state, awaiting: "area" });
  }
  return null;
}

async function findOccupied(courts, date, now) {
  if (!courts.length) return new Map();
  const bookings = await Booking.find({
    court: { $in: courts.map((court) => court._id) }, date,
    ...occupiedBookingFilter(now),
  }).select("court subCourt startMinute").lean();
  const occupied = new Map();
  for (const { court, subCourt, startMinute } of bookings) {
    const id = String(court);
    if (!occupied.has(id)) occupied.set(id, new Set());
    occupied.get(id).add(`${subCourt || "Sân 1"}:${startMinute}`);
  }
  return occupied;
}

function courtOptions(court, criteria, blocked, hours, minimumStart, excludedStart) {
  let times;
  try { times = buildSlots(court.openMinute, court.closeMinute); }
  catch { return []; }
  const { date, subCourt, startMinute, endMinute, shift } = criteria;
  const [lower, upper] = weekdayShift.get(shift) || [0, 1440];
  const names = court.subCourts?.length ? court.subCourts : ["Sân 1"];
  const rows = names.filter((name) => !subCourt || name === subCourt)
    .map((name) => ({
      subCourt: name,
      slots: times.filter((minute) => minute >= Math.max(lower, minimumStart) && minute < upper && !blocked?.has(`${name}:${minute}`))
        .map((minute) => ({ startMinute: minute, available: true })),
    }));
  const explicitLength = startMinute !== null && endMinute !== null ? endMinute - startMinute : null;
  const optionsFor = (duration) => rows.flatMap((row) => {
    const free = new Set(row.slots.map((slot) => slot.startMinute));
    return row.slots.filter((slot) => (startMinute === null || slot.startMinute === startMinute) && slot.startMinute !== excludedStart &&
      Array.from({ length: duration / 30 }, (_, index) => free.has(slot.startMinute + index * 30)).every(Boolean))
      .map((slot) => ({ date, subCourt: row.subCourt, startMinute: slot.startMinute, endMinute: slot.startMinute + duration }));
  });
  const durations = explicitLength === null ? [60, 30] : [explicitLength];
  const assessed = assessWeatherSlots({ date, hours, slots: durations.flatMap(optionsFor) }).sort(compareSlots);
  const best = [];
  for (const slot of assessed) {
    if (best.some((other) => slot.subCourt === other.subCourt && slot.startMinute < other.endMinute && other.startMinute < slot.endMinute)) continue;
    best.push(slot);
    if (best.length === 3) break;
  }
  return best;
}

const weatherRank = { favorable: 0, unfavorable: 1, missing: 2 };
function compareSlots(a, b) {
  return weatherRank[a.weatherStatus] - weatherRank[b.weatherStatus] ||
    (a.score ?? Infinity) - (b.score ?? Infinity) ||
    (b.endMinute - b.startMinute) - (a.endMinute - a.startMinute) ||
    a.startMinute - b.startMinute;
}

async function fetchCandidateForecasts(courts, { area, courtId, date }, weatherContext, customer) {
  const byCity = Map.groupBy(courts, (court) => court.city);
  // A broad multi-city inquiry otherwise issues unrelated forecasts before a location is chosen.
  if (byCity.size > 3 || (!customer && byCity.size > 1)) return new Map();
  const forecasts = await Promise.all([...byCity].map(async ([city, atCity]) => {
    const district = atCity.every((court) => court.district === atCity[0].district) ? atCity[0].district : "";
    const coordinates = !area && !courtId && cityKey(city) === cityKey(weatherContext?.city) && !district
      ? weatherContext?.coordinates : undefined;
    const forecast = await forecastForAssistant({ city, district, coordinates, date }).catch(() => null);
    return [city, forecast?.hours];
  }));
  return new Map(forecasts);
}

function describeWeather(courts) {
  const scores = new Set(courts.flatMap(({ slots }) => slots.map(({ weatherStatus }) => weatherStatus)));
  if (scores.has("favorable")) return "Mình xếp trước các khung giờ có dự báo thuận lợi.";
  if (scores.has("unfavorable")) return scores.has("missing")
    ? "Các khung có dự báo hiện chưa thuận lợi; một số khung chưa đủ dữ liệu thời tiết."
    : "Dự báo khu vực chưa thuận lợi cho các khung giờ này. Bạn có thể cân nhắc sân trong nhà hoặc chọn giờ khác.";
  return "Chưa có dự báo theo giờ để đánh giá thời tiết cho các khung trống này.";
}

export async function findAssistantCourts({ message, history = [], discoveryContext, weatherContext, courtId, user, now = new Date() }) {
  const text = normalizeMessage(message).trim();
  const words = normalize(text);
  if (otherRequest.test(words) || bookingHelp.test(words)) return null;
  const previous = stateFrom(discoveryContext);
  const remembered = rememberedCourts(discoveryContext, previous?.date);
  const previousIds = remembered.map(({ id }) => id);
  const priorQuestion = history.findLast((line) => line?.role === "user" &&
    (discoveryRequest.test(normalize(line.content)) || nearbyCourtRequest.test(normalize(line.content))))?.content;
  const { today, currentMinute } = vietnamNowParts(now);
  const incomingDate = parseDate(text, today);
  const times = parseTime(text, Boolean(previous));
  const ordinal = ordinalOf(words);
  const anotherTime = /\b(?:con (?:khung|gio).*(?:nua|khac)|(?:khung(?: gio)?|gio) khac)\b/.test(words);
  const anotherCourt = /\bsan khac\b/.test(words);
  const requestedSport = assistantSportOf(words);
  const sportSearch = !user && isAssistantSportSearch(words, requestedSport);
  const anySport = /\bmon (?:nao|gi) cung (?:duoc|ok)\b/.test(words);
  const anyDate = /\bngay (?:nao|gi) cung (?:duoc|ok)\b/.test(words);
  const booking = !user && (bookingRequest.test(words) || previous?.booking === true);
  const acceptsAnySport = !requestedSport && (anySport || previous?.anySport === true);
  const requestedArea = explicitArea(words);
  const wantsNearby = !user && nearbyCourtRequest.test(words);
  const refersToPageCourt = !user && validId(courtId) && /\b(?:san nay|san dang mo|trang san hien tai)\b/.test(words) &&
    (bookingRequest.test(words) || discoveryRequest.test(words) || times.length > 0);
  const shift = /\bbuoi (sang|trua|chieu|toi)\b/.exec(words)?.[1] ||
    /\b(sang|trua|chieu) (?:nay|mai)\b/.exec(words)?.[1] || /\bmai (sang|trua|chieu)\b/.exec(words)?.[1] ||
    (/\b(?:toi nay|toi mai|chieu toi)\b/.test(words) ? "toi" : weekdayShift.has(words) ? words : "");
  const namedSearch = /\b(?:tim san|san .+ (?:con|trong)|san .+ o)\b/.test(words) && words.split(" ").length >= 4;
  const contextualSuggestion = /\b(?:nen|phu hop|goi y|gio dep)\b/.test(words) && /\b(?:san|choi)\b/.test(words) &&
    /\b(?:thoi tiet|o dau|choi san|gio dep|xem|goi y)\b/.test(words);
  const broadSearch = /\b(?:tim san|goi y san|dat cho khach|(?:co|con) (?:nhung |cac )?san(?: nao)?)\b/.test(words) || contextualSuggestion;
  const acknowledgement = isShortAcknowledgement(message);
  const refersToChoice = refersToCourtRecommendation(words);
  const continuingChoice = Boolean(previous && (acknowledgement || refersToChoice));
  const ordinalCourt = ordinal >= 0 && (!previous?.courtId || /\b(?:thu|lua chon)\b/.test(words));
  const priorSuggestion = !previous && (acknowledgement || refersToChoice) ? recentCourtRecommendation(history) : "";
  const priorSuggestionText = normalizeMessage(priorSuggestion);
  const priorTimes = priorSuggestion ? parseTime(priorSuggestionText) : [];
  const rememberedCourt = ordinalCourt ? remembered[ordinal] :
    remembered.length === 1 ? remembered[0] : remembered.find(({ id }) => id === previous?.courtId);
  const rememberedSlot = (continuingChoice || ordinalCourt) && !times.length && !shift && !requestedSport && !requestedArea && !anotherTime && !anotherCourt && !refersToPageCourt &&
    rememberedCourt?.slots.length === 1 ? rememberedCourt.slots[0] : null;
  if (continuingChoice && acknowledgement && remembered.length && !rememberedSlot) {
    return { reply: "Bạn chọn sân và giờ trong danh sách vừa gợi ý, rồi bấm Mở để tiếp tục nhé." };
  }
  if (continuingChoice && refersToChoice && !times.length && !requestedSport && !requestedArea && !anotherCourt && ordinal < 0 && remembered.length > 1 && !rememberedCourt) {
    return { reply: "Bạn muốn chọn sân nào trong danh sách vừa gợi ý? Bạn có thể gửi tên sân hoặc chọn khung giờ bên dưới sân đó." };
  }
  if (acknowledgement && !rememberedSlot && !priorSuggestion) {
    if (previous?.booking && previous.awaiting) return askForBookingCriteria(previous, previous.courtId, false);
    return null;
  }
  const hasTarget = requestedArea || requestedSport || incomingDate || times.length || previous || namedSearch || booking || (!user && validId(courtId)) ||
    (broadSearch && (user || cleanPlace(weatherContext?.city)));
  const followup = refersToPageCourt || previous && (continuingChoice || anotherTime || incomingDate || times.length || ordinal >= 0 || requestedSport || anySport || anyDate || requestedArea || shift ||
    /\b(?:san (?:nay|do|kia|[a-z0-9])|khung(?: gio)? (?:nao|nay|do)|ktra|kiem tra|con (?:gio|khung)|dat cho khach|gio khac|san khac|goi y (?:di|tiep))\b/.test(words));
  const possibleLocation = (previous || priorQuestion) && /^[a-z0-9 ]+$/.test(words) && (words.split(" ").length >= 2 || previous?.awaiting === "area" || /^(?:hn|hcm|tphcm)$/.test(words)) &&
    words.split(" ").length <= 4 && !/^(?:xin )?chao|^cam on\b/.test(words);
  const areaReply = previous?.awaiting === "area" && possibleLocation && !requestedSport && !incomingDate && !times.length && !shift
    && !/^(?:xem|tim|goi y|gio|san|thoi tiet|mai|hom nay)\b/.test(words) ? cleanPlace(message) : "";
  const freshSearch = wantsNearby || sportSearch || Boolean(priorSuggestion) ||
    ((discoveryRequest.test(words) || (!user && bookingRequest.test(words))) && hasTarget) || contextualSuggestion;
  if (!freshSearch && !followup && !(priorQuestion && (times.length || incomingDate || requestedSport)) && !possibleLocation) return null;

  const date = incomingDate || (anyDate ? today : previous?.date) || parseDate(priorSuggestionText, today) ||
    (priorQuestion ? parseDate(normalizeMessage(priorQuestion), today) : "") ||
    (validDate(weatherContext?.date) && (!booking || weatherContext.date !== today) ? weatherContext.date : booking ? "" : today);
  const state = {
    booking,
    anySport: acceptsAnySport,
    awaiting: "",
    date,
    city: previous?.city || cleanPlace(weatherContext?.city),
    area: requestedArea || previous?.area || (priorQuestion ? explicitArea(normalize(priorQuestion)) : ""),
    sport: acceptsAnySport ? "" : requestedSport || previous?.sport || (priorQuestion ? assistantSportOf(priorQuestion) : "") ||
      (SPORTS.includes(weatherContext?.sport) ? weatherContext.sport : ""),
    courtId: "",
    startMinute: times.length ? times[0] : anotherTime || shift ? null : rememberedSlot?.startMinute ?? previous?.startMinute ?? priorTimes[0] ?? null,
    endMinute: times.length ? times[1] ?? null : anotherTime || shift ? null : rememberedSlot?.endMinute ?? previous?.endMinute ?? priorTimes[1] ?? null,
    shift: times.length || rememberedSlot ? "" : (shift || previous?.shift || ""),
    subCourt: "",
  };
  if (date && (!validDate(date) || date < today)) {
    return resultFor("Ngày này không còn đặt được. Bạn muốn xem lịch ngày nào?", { ...state, date: previous?.date >= today ? previous.date : "", awaiting: "date" });
  }
  if ([state.startMinute, state.endMinute].some((minute) => minute !== null && !validMinute(minute)) ||
      state.startMinute === 1440 || (state.endMinute !== null && state.endMinute <= state.startMinute)) {
    return resultFor("Bạn chọn giờ theo bước 30 phút nhé. Ví dụ 18:00–19:30.", { ...state, startMinute: null, endMinute: null });
  }

  if (user && user.role !== "admin" && (user.role !== "owner" || !validId(String(user._id)))) return null;
  const scope = user?.role === "owner" ? { owner: user._id } : {};
  const maxCourts = user ? maxManagedCourts : maxPublicCourts;
  const filter = { ...scope, active: true, ...(user ? bookableCourt : customerBookableCourt) };
  const fields = "name sport city district address openMinute closeMinute subCourts directoryOnly acceptsBookingRequests pricePerHour";
  const hasBookingGrid = (court) => court && (!court.directoryOnly || (court.acceptsBookingRequests === true && hasCatalogSchedule(court)));
  const catalog = await Court.find(filter).sort({ _id: 1 }).limit(maxCourts + 1).select(fields).lean();
  const courtsById = new Map(catalog.slice(0, maxCourts).filter(hasBookingGrid).map((court) => [String(court._id), court]));
  const byName = namesInText([...courtsById.values()], words);
  if (priorSuggestion && !byName.length) {
    const named = [...courtsById.values()].filter((court) => contains(normalize(priorSuggestionText), normalize(court.name)));
    if (named.length !== 1) return { reply: "Bạn gửi giúp mình tên sân muốn chọn để mình kiểm tra đúng lịch nhé." };
    byName.push(named[0]);
  }
  const placeName = !byName.length ? areaNames([...courtsById.values()])
    .find((place) => requestedArea ? normalize(place) === normalize(requestedArea) || cityKey(place) === cityKey(requestedArea)
      : contains(words, normalize(place)) || cityKey(words) === cityKey(place)) : "";
  if (!freshSearch && !followup && !placeName && !areaReply && !byName.length && !(priorQuestion && (times.length || incomingDate || requestedSport))) return null;
  if (placeName || areaReply) state.area = placeName || areaReply;
  if (namedSearch && !byName.length && !state.area && !state.sport && !incomingDate && !times.length) {
    return resultFor("Mình chưa xác định được khu vực hoặc tên sân. Bạn gửi tên quận, thành phố hoặc tên đầy đủ của sân nhé.", state);
  }
  const sameArea = !requestedArea && !placeName || normalize(state.area) === normalize(previous?.area);
  const sameSport = !requestedSport || requestedSport === previous?.sport;
  const activeCourtId = byName.length === 1 ? String(byName[0]._id)
    : refersToPageCourt ? courtId
    : ordinalCourt && previousIds.length && sameArea && sameSport ? previousIds[ordinal]
    : sameArea && sameSport && !anotherCourt ? ((continuingChoice && rememberedCourt?.id) || previous?.courtId || (!user && !state.area && validId(courtId) ? courtId : ""))
    : "";
  if (ordinalCourt && !activeCourtId) return resultFor("Bạn chọn một sân trong danh sách vừa gợi ý hoặc gửi tên sân nhé.", state);
  let candidates = [...courtsById.values()];
  if (activeCourtId) {
    const selected = courtsById.get(activeCourtId) || await Court.findOne({ ...filter, _id: activeCourtId }).select(fields).lean();
    if (!hasBookingGrid(selected)) return resultFor("Sân này hiện không có trong phạm vi tìm kiếm. Bạn có thể chọn sân khác nhé.", state);
    candidates = [selected];
    state.courtId = String(selected._id);
    state.city = selected.city;
    state.sport = selected.sport;
    const subCourts = selected.subCourts?.length ? selected.subCourts : ["Sân 1"];
    const wantedSubCourt = rememberedCourt?.id === state.courtId ? rememberedSlot?.subCourt : "";
    if (wantedSubCourt && !subCourts.includes(wantedSubCourt)) {
      return resultFor("Sân con vừa chọn hiện không còn khả dụng. Bạn hãy chọn sân con hoặc giờ khác nhé.", state);
    }
    state.subCourt = pickedSubCourt(words, selected) || wantedSubCourt ||
      (previous?.courtId === state.courtId && subCourts.includes(previous.subCourt) ? previous.subCourt : "");
  } else {
    candidates = candidates.filter((court) => (!state.area ? !state.city || cityKey(court.city) === cityKey(state.city) : areaMatches(court, state.area)) &&
      (!state.sport || court.sport === state.sport) && (!anotherCourt || String(court._id) !== previous?.courtId));
  }
  if (booking) {
    const question = askForBookingCriteria(state, activeCourtId, anyDate);
    if (question) return question;
  }
  if (!state.area && !state.city && !activeCourtId && !user) {
    return resultFor("Bạn muốn tìm sân ở khu vực nào? Bạn có thể gửi tên quận, thành phố hoặc tên sân.", { ...state, awaiting: "area" });
  }

  const cities = new Set(candidates.map((court) => court.city));
  const weatherCity = cities.size === 1 ? [...cities][0] : "";
  if (state.area && candidates.length) state.city = weatherCity;
  const [occupied, forecasts] = await Promise.all([
    findOccupied(candidates, date, now),
    date <= addDays(today, 15) ? fetchCandidateForecasts(candidates, state, weatherContext, !user) : new Map(),
  ]);
  const minimumStart = date === today ? currentMinute + 1 : 0;
  const excludedStart = anotherTime && !times.length && date === previous?.date
    ? previous.startMinute ?? (rememberedCourt?.id === state.courtId ? rememberedCourt.slots[0]?.startMinute : null)
    : null;
  const results = candidates.map((court) => ({
    _id: String(court._id), name: court.name, sport: court.sport, address: court.address,
    slots: courtOptions(court, state, occupied.get(String(court._id)), forecasts.get(court.city), minimumStart, excludedStart),
  })).filter((court) => court.slots.length)
    .sort((a, b) => compareSlots(a.slots[0], b.slots[0]));
  const region = state.courtId ? "tại sân này" : state.area ? `ở khu vực ${state.area}` : state.city ? `ở ${state.city}`
    : user?.role === "owner" ? "trong các sân bạn quản lý" : "trong các sân đang hoạt động";
  const day = date.slice(8) + "/" + date.slice(5, 7);
  if (!results.length) {
    const summary = candidates.length ? `Mình chưa tìm thấy giờ còn trống ${region} ngày ${day} theo lựa chọn hiện tại.`
      : `Mình chưa tìm thấy sân ${region}${user?.role === "owner" ? " thuộc quyền quản lý của bạn" : ""}.`;
    return resultFor(`${summary} Bạn muốn thử khu vực, môn hoặc giờ khác không?`, state);
  }
  const subset = results.slice(0, maxResults);
  if ((rememberedSlot || priorSuggestion && state.startMinute !== null) && state.courtId && subset[0].slots.length === 1) {
    const slot = subset[0].slots[0];
    return resultFor(`Mình vừa kiểm tra ${subset[0].name}, ${slot.subCourt}, ${formatTime(slot.startMinute)}–${formatTime(slot.endMinute)} ngày ${day}. Bạn bấm Mở để tiếp tục đặt sân.`, state, subset);
  }
  const messagePrefix = state.courtId ? `Mình đã kiểm tra giờ trống tại ${subset[0].name} ngày ${day}.`
    : `Đây là các sân còn trống ${region} ngày ${day}.`;
  return resultFor(`${messagePrefix} ${describeWeather(subset)} Bạn có thể chọn một khung giờ để mở trang đặt sân đã điền sẵn.`, state, subset);
}
