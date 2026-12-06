import { createHmac } from "node:crypto";
import jwt from "jsonwebtoken";
import { chatHistory, isClearlyOutsideWebsite, isShortAcknowledgement, normalizeMessage } from "./assistant-topics.js";
import { validateDate, vietnamNowParts } from "./slots.js";

const audience = "mandan-management-assistant";
const maxMemoryLength = 8192;
const memoryLifetimeSeconds = 30 * 60;
const managementTopic = /\b(?:san|lich dat|lich trong|lich khoa|lich van hanh|gio trong|gio nao|khung gio|khoa gio|quan ly|quan tri|bao cao|doanh thu|thong ke|thanh toan|giai dau|tai khoan|thong bao|thoi tiet|du bao|nhiet do|goi y|giup gi|tro ly|man dan|xin chao|chao|hello|helo|he lo|hi)\b/;
const followupTopic = /^(?:\d+ ngay|(?:hom|tuan|thang) (?:nay|truoc)|tu ngay|tat ca|toan he thong|cua toi|xem tiep|kiem tra|cai (?:do|ay)|muc do)\b/;
const rangeFollowups = [
  [/^(?:7 ?d|7 ngay(?: gan day| qua)?|tuan nay|mot tuan qua)$/, "7d"],
  [/^(?:30 ?d|30 ngay(?: gan day| qua)?|mot thang qua)$/, "30d"],
  [/^thang nay$/, "month"],
  [/^(?:tat ca|toan bo|tu truoc toi nay)$/, "all"],
];
const allCourtsFollowup = /^(?:tat ca san|ca cac san|toan bo san|toan he thong)$/;
const bookedByQuestion = /^(?:nhung |co )?ai (?:da |vua )?dat(?: (?:san|lich|gio|cho))?$/;
const bookedByList = /^(?:danh sach|ten) (?:(?:khach|nguoi) (?:da )?dat(?: (?:san|lich|gio|cho))?|(?:don|luot) dat)$/;

function memoryKey(req) {
  const secret = process.env.JWT_SECRET;
  if (!secret || !req.authTokenId || req.authPortal !== "management") return null;
  const context = [audience, String(req.user._id), req.authTokenId, req.user.role, req.user.sessionVersion ?? 0];
  return createHmac("sha256", secret).update(JSON.stringify(context)).digest();
}

export function readManagementMemory(req, token) {
  if (typeof token !== "string" || token.length > maxMemoryLength) return null;
  const key = memoryKey(req);
  if (!key) return null;
  try {
    return jwt.verify(token, key, { algorithms: ["HS256"], audience }).state ?? null;
  } catch {
    return null;
  }
}

export function writeManagementMemory(req, state) {
  if (!state) return null;
  const key = memoryKey(req);
  if (!key) return null;
  const token = jwt.sign({ state }, key, { algorithm: "HS256", audience, expiresIn: memoryLifetimeSeconds });
  return token.length <= maxMemoryLength ? token : null;
}

export function discoveryMemory(discovery) {
  return {
    kind: "discovery",
    context: {
      criteria: discovery.criteria,
      courts: discovery.courts.slice(0, 5).map(({ _id, slots }) => ({
        _id, slots: slots.slice(0, 3).map(({ date, subCourt, startMinute, endMinute }) => ({ date, subCourt, startMinute, endMinute })),
      })),
    },
  };
}

function followupDate(message, today) {
  const text = normalizeMessage(message).trim().replace(/\s+/g, " ").replace(/[?!.,]+$/u, "")
    .replace(/^(?:the |con )?(?:xem )?(?:(?:lich|gio trong) )?(?:ngay )?/, "")
    .replace(/ (?:thi sao|con (?:gio )?trong(?: khong)?|trong khong)?(?: ?(?:nhe|nha|di|a))?$/, "");
  const relative = new Map([["hom nay", 0], ["hnay", 0], ["mai", 1], ["hom sau", 1], ["kia", 2], ["hom qua", -1]]).get(text);
  if (Number.isInteger(relative)) {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + relative);
    return date.toISOString().slice(0, 10);
  }
  const dateParts = text.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/);
  if (!dateParts && !/^\d{4}-\d{2}-\d{2}$/.test(text)) return undefined;
  const date = dateParts ? `${dateParts[3] || today.slice(0, 4)}-${dateParts[2].padStart(2, "0")}-${dateParts[1].padStart(2, "0")}` : text;
  try {
    validateDate(date);
    return date;
  } catch {
    return null;
  }
}

export function classifyManagementTurn({ message, history, memory, today = vietnamNowParts().today }) {
  if (isClearlyOutsideWebsite(message)) return { kind: "outside" };
  const text = normalizeMessage(message);
  const words = text.replace(/[^a-z0-9]+/g, " ").trim();
  if (isShortAcknowledgement(message) || /^(?:(?:toi|minh) )?(?:xac nhan(?: thuc hien)?|dong y thuc hien|thuc hien di)$/.test(words)) {
    return { kind: "ack" };
  }
  const subjectReference = words.replace(/^(?:xem|kiem tra|nhac)(?: lai)? /, "").replace(/ (?:di|nhe|nha)$/, "");
  const sameSubject = /^(?:(?:cai|muc) (?:do|ay)|xem tiep)$/.test(subjectReference) || /^(?:xem|kiem tra) lai$/.test(words);
  const proposalReference = /^(?:thao tac|de xuat) (?:do|ay)$/.test(subjectReference);
  const reportReference = /^(?:bao cao|doanh thu) (?:do|ay)$/.test(subjectReference);
  const scheduleReference = /^(?:lich|lich trong) (?:do|ay)$/.test(subjectReference);
  const bookingQuestion = words.replace(/^(?:cho (?:toi|minh) )?(?:xem|liet ke|kiem tra) /, "")
    .replace(/ (?:v|vay|the|roi|a|nhe|nha)$/, "");
  if (bookedByQuestion.test(bookingQuestion) || bookedByList.test(bookingQuestion)) {
    return memory?.kind === "report"
      ? { kind: "bookingDetails", args: { range: memory.range, courtName: memory.courtName }, courtId: memory.courtId }
      : { kind: "bookingDetailsNeedsReport" };
  }
  if (memory?.kind === "proposal" && (sameSubject || proposalReference)) return { kind: "ack" };
  if (memory?.kind === "report") {
    const period = words.replace(/^(?:the |con )?(?:xem )?(?:bao cao |doanh thu )?/, "").replace(/ (?:thi sao|nhe|nha|di)$/, "");
    if (allCourtsFollowup.test(period)) return { kind: "report", args: { range: memory.range, courtName: "" } };
    const range = rangeFollowups.find(([pattern]) => pattern.test(period))?.[1];
    if (range || sameSubject || reportReference) return {
      kind: "report", args: { range: range ?? memory.range, courtName: memory.courtName }, courtId: memory.courtId,
    };
  }
  if (memory?.kind === "availability") {
    const date = sameSubject || scheduleReference ? memory.date : followupDate(message, today);
    if (date === null) return { kind: "invalidDate" };
    if (date) return { kind: "availability", args: { courtName: memory.courtName, date }, courtId: memory.courtId };
  }
  const weatherQuestion = /\b(?:thoi tiet|du bao|troi mua|mua khong|kha nang mua|nhiet do)\b/.test(text) || /\bmưa\b/iu.test(message);
  const previousQuestion = chatHistory(history).findLast(({ role }) => role === "user")?.content;
  const continueTopic = (memory || managementTopic.test(normalizeMessage(previousQuestion))) && followupTopic.test(words);
  return { kind: "model", weatherQuestion, relevant: Boolean(weatherQuestion || managementTopic.test(text) || continueTopic) };
}
