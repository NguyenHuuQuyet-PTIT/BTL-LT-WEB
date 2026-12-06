import mongoose from "mongoose";
import { AssistantProposal } from "../models/AssistantProposal.js";
import { Booking, releaseExpiredPendingBookings } from "../models/Booking.js";
import { Court } from "../models/Court.js";
import { Tournament } from "../models/Tournament.js";
import { User } from "../models/User.js";
import { createOwnerLocks, deleteOwnerLock } from "./management-ops.js";
import { buildSlots, isFutureSlot, validateDate } from "./slots.js";
import { tournamentSettings } from "../routes/tournaments.js";
import { httpError, validateObjectId } from "./http.js";

const TEN_MINUTES = 10 * 60 * 1000;
const AUDIT_RETENTION = 30 * 24 * 60 * 60 * 1000;
const noMatch = "Mình chưa xác định được sân thuộc quyền quản lý. Bạn hãy cho biết chính xác tên sân nhé.";
const courtScope = (user) => user.role === "admin" ? {} : { owner: user._id };
const normalize = (value) => value.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("vi");
const missing = (message) => ({ reply: message });

async function courtForName(user, name) {
  if (typeof name !== "string" || !name.trim() || name.length > 100) return null;
  const courts = await Court.find(courtScope(user)).select("name active sport city address subCourts openMinute closeMinute directoryOnly").lean();
  const matches = courts.filter((court) => normalize(court.name) === normalize(name));
  return matches.length === 1 ? matches[0] : null;
}

async function saveProposal(req, court, action, payload, preview) {
  const proposal = await AssistantProposal.create({ user: req.user._id, sessionId: req.authTokenId, court: court._id, action, payload, preview, expiresAt: new Date(Date.now() + TEN_MINUTES) });
  return { reply: "Bạn hãy kiểm tra chi tiết và xác nhận nếu muốn thực hiện.", proposal: { id: String(proposal._id), action, court: court.name, preview, expiresAt: proposal.expiresAt } };
}

function minute(value) {
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [hour, minutes] = value.split(":").map(Number);
  if (hour > 24 || minutes > 59 || (hour === 24 && minutes !== 0) || minutes % 30) return null;
  return hour * 60 + minutes;
}

export async function proposeAction(req, kind, args) {
  const court = await courtForName(req.user, args.courtName);
  if (!court) return missing(noMatch);
  if (kind === "propose_court_visibility") {
    if (typeof args.visible !== "boolean") return missing("Bạn muốn ẩn hay hiện sân? Hãy nói rõ để mình chuẩn bị nhé.");
    if (court.active === args.visible) return missing(args.visible ? "Sân này đã đang hiển thị." : "Sân này đã đang ẩn.");
    return saveProposal(req, court, "visibility", { visible: args.visible }, { visible: args.visible });
  }
  if (court.directoryOnly) return missing("Sân tra cứu chưa mở lịch đặt trên hệ thống.");
  if (kind === "propose_tournament") {
    let settings;
    try { settings = tournamentSettings({ ...args, courtId: String(court._id) }); }
    catch { return missing("Để tạo giải, hãy cung cấp tên giải, ngày bắt đầu, hạn đăng ký, số đội, số người mỗi đội và điều lệ hợp lệ."); }
    if (!court.active) return missing("Sân đang ẩn. Hãy mở sân trước khi tạo giải.");
    return saveProposal(req, court, "tournament", settings, { name: settings.name, startDate: settings.startDate, registrationDeadline: settings.registrationDeadline, maxTeams: settings.maxTeams, teamSize: settings.teamSize, rules: settings.rules, penaltyShootout: settings.penaltyShootout });
  }
  if (kind !== "propose_slot_action" || !["lock", "unlock"].includes(args.action) || typeof args.allDay !== "boolean" || typeof args.subCourt !== "string") return missing("Hãy cho biết rõ sân, ngày, sân con và khoảng giờ cần khóa hoặc mở.");
  try { validateDate(args.date); } catch { return missing("Hãy cho biết ngày hợp lệ theo dạng ngày/tháng/năm."); }
  const subCourts = court.subCourts?.length ? court.subCourts : ["Sân 1"];
  const selected = args.subCourt.trim() ? subCourts.filter((sub) => normalize(sub) === normalize(args.subCourt)) : subCourts;
  if (selected.length !== 1 && args.subCourt.trim()) return missing("Sân con không hợp lệ. Hãy cho biết chính xác tên sân con.");
  const start = args.allDay ? court.openMinute : minute(args.startTime);
  const end = args.allDay ? court.closeMinute : minute(args.endTime);
  if (start === null || end === null || start < court.openMinute || end > court.closeMinute || start >= end) return missing("Hãy chọn khoảng giờ hợp lệ trong giờ mở cửa, theo bước 30 phút.");
  let times;
  try { times = buildSlots(start, end); } catch { return missing("Giờ sân không hợp lệ hoặc không theo bước 30 phút."); }
  if (times.length * selected.length > 500) return missing("Có quá nhiều khung giờ. Hãy chọn ít sân con hơn hoặc chia nhỏ khoảng giờ.");
  const bookings = await Booking.find({ court: court._id, date: args.date, status: { $in: ["confirmed", "pending_payment"] } }).select("subCourt startMinute source status holdExpiresAt").lean();
  const map = new Map(bookings.filter((item) => item.status !== "pending_payment" || !item.holdExpiresAt || item.holdExpiresAt > new Date()).map((item) => [`${item.subCourt}:${item.startMinute}`, item]));
  const slots = [], skipped = [], lockIds = [];
  for (const subCourt of selected) for (const startMinute of times) {
    const booking = map.get(`${subCourt}:${startMinute}`);
    const past = !isFutureSlot(args.date, startMinute);
    const canChange = !past && (args.action === "lock" ? !booking : booking?.source === "owner_lock");
    if (canChange) {
      slots.push({ subCourt, startMinute });
      if (args.action === "unlock") lockIds.push(String(booking._id));
    } else skipped.push({ subCourt, startMinute, reason: past ? "Đã qua" : booking ? booking.source === "owner_lock" ? "Đã khóa" : "Đã có lịch" : "Chưa khóa" });
  }
  if (!slots.length) return missing(args.action === "lock" ? "Không có khung giờ trống trong phạm vi này để khóa." : "Không có khung giờ khóa trong phạm vi này để mở.");
  return saveProposal(req, court, args.action, { date: args.date, slots, lockIds }, { date: args.date, slots, skipped });
}

export async function confirmAction(req, id) {
  if (!validateObjectId(id)) throw httpError(404, "Không tìm thấy đề xuất.");
  const filter = { _id: id, user: req.user._id, sessionId: req.authTokenId };
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const proposal = await AssistantProposal.findOne(filter).session(session);
      if (!proposal) throw httpError(404, "Không tìm thấy đề xuất.");
      if (proposal.status !== "pending" || proposal.expiresAt <= new Date()) throw httpError(409, "Đề xuất đã hết hạn hoặc đã được xử lý.");
      const version = req.user.sessionVersion ?? 0;
      const user = await User.findOneAndUpdate(
        { _id: req.user._id, deletedAt: null, role: req.user.role, sessionVersion: version === 0 ? { $in: [0, null] } : version },
        { $inc: { courtWriteVersion: 1 } },
        { session, timestamps: false },
      ).lean();
      if (!user || !["owner", "admin"].includes(user.role)) throw httpError(403, "Quyền quản lý đã thay đổi. Vui lòng đăng nhập lại.");
      const court = await Court.findOneAndUpdate({ _id: proposal.court, ...courtScope(user) }, { $inc: { __v: 1 } }, { session, timestamps: false }).lean();
      if (!court) throw httpError(404, "Không tìm thấy sân thuộc quyền quản lý.");
      if (court.directoryOnly && proposal.action !== "visibility") throw httpError(409, "Sân tra cứu chưa mở lịch đặt trên hệ thống.");
      const data = proposal.payload;
      if (proposal.action === "visibility") {
        if (court.active === data.visible) throw httpError(409, "Trạng thái sân đã thay đổi. Hãy tạo đề xuất mới.");
        await Court.updateOne({ _id: court._id }, { $set: { active: data.visible } }, { session });
      } else if (proposal.action === "lock") {
        if (data.slots.some((slot) => !isFutureSlot(data.date, slot.startMinute))) throw httpError(409, "Một khung giờ đã qua. Hãy tạo đề xuất mới.");
        await releaseExpiredPendingBookings({ court: court._id, date: data.date }, { session });
        for (let i = 0; i < data.slots.length; i += 48) await createOwnerLocks({ court, userId: req.user._id, date: data.date, items: data.slots.slice(i, i + 48), note: "Khóa qua trợ lý quản lý", session });
      } else if (proposal.action === "unlock") {
        if (data.slots.some((slot) => !isFutureSlot(data.date, slot.startMinute))) throw httpError(409, "Một khung giờ đã qua. Hãy tạo đề xuất mới.");
        for (const [index, lockId] of data.lockIds.entries()) await deleteOwnerLock({ lockId, allowedCourtIds: [court._id], session, expected: { date: data.date, ...data.slots[index] } });
      } else if (proposal.action === "tournament") {
        if (!court.active) throw httpError(409, "Sân đang ẩn. Hãy mở sân trước khi tạo giải.");
        const { courtId: _courtId, ...settings } = tournamentSettings(data);
        const [created] = await Tournament.create([{ court: court._id, sport: court.sport, venueName: court.name, venueAddress: [court.address, court.address?.includes(court.city) ? "" : court.city].filter(Boolean).join(", "), ...settings }], { session });
        result = { tournamentId: String(created._id) };
      } else throw httpError(400, "Thao tác không được hỗ trợ.");
      proposal.status = "completed";
      proposal.completedAt = new Date();
      proposal.expiresAt = new Date(Date.now() + AUDIT_RETENTION);
      await proposal.save({ session });
    });
  } catch (error) {
    if (error?.code === 11000) throw httpError(409, "Khung giờ vừa có lịch khác. Hãy kiểm tra lại và tạo đề xuất mới.");
    throw error;
  } finally { await session.endSession(); }
  return { completed: true, ...(result || {}) };
}
