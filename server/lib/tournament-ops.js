import { randomInt } from "node:crypto";
import mongoose from "mongoose";
import { buildKnockoutBracket } from "../../shared/tournament-bracket.js";
import { Booking, releaseExpiredPendingBookings } from "../models/Booking.js";
import { httpError } from "./http.js";
import { buildSlots, isFutureSlot, validateDate } from "./slots.js";

export function drawBracket(teamIds) {
  const shuffled = [...teamIds];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return buildKnockoutBracket(shuffled.length, shuffled);
}

export function validateTournamentDate(value) {
  try { validateDate(value); }
  catch { throw httpError(400, "Ngày không hợp lệ."); }
}

export function validateMatchSchedule(schedule, tournament, court, { future = true } = {}) {
  const { date, subCourt, startMinute, endMinute } = schedule || {};
  validateTournamentDate(date);
  if (date < tournament.startDate) throw httpError(400, "Ngày của trận phải từ ngày bắt đầu giải trở đi.");
  const subCourts = court.subCourts?.length ? court.subCourts : ["Sân 1"];
  if (!subCourts.includes(subCourt)) throw httpError(400, "Vui lòng chọn sân con hợp lệ.");
  try { buildSlots(startMinute, endMinute); }
  catch { throw httpError(400, "Giờ bắt đầu và kết thúc phải theo khung 30 phút."); }
  if (startMinute < court.openMinute || endMinute > court.closeMinute)
    throw httpError(400, "Trận phải nằm trong giờ hoạt động của sân.");
  if (future && !isFutureSlot(date, startMinute)) throw httpError(400, "Hãy chọn một khung giờ trong tương lai.");
  return { date, subCourt, startMinute, endMinute };
}

const slotKey = ({ date, subCourt, startMinute }) => JSON.stringify([date, subCourt, startMinute]);

function matchSlots(match) {
  const { date, subCourt, startMinute, endMinute } = match.schedule;
  return buildSlots(startMinute, endMinute).map((start) => ({ date, subCourt, startMinute: start, tournamentMatch: match.key }));
}

export function validateScheduleOrder(matches) {
  const byKey = new Map(matches.map((match) => [match.key, match]));
  const seen = new Set();
  for (const match of matches) {
    if (!match.schedule) continue;
    for (const slot of matchSlots(match)) {
      const key = slotKey(slot);
      if (seen.has(key)) throw httpError(409, `${match.label} trùng sân và giờ với trận khác trong giải.`);
      seen.add(key);
    }
    for (const source of [match.homeFrom, match.awayFrom]) {
      const previous = byKey.get(source);
      if (previous?.schedule && (match.schedule.date < previous.schedule.date ||
        (match.schedule.date === previous.schedule.date && match.schedule.startMinute < previous.schedule.endMinute))) {
        throw httpError(400, `${match.label} phải diễn ra sau khi ${previous.label.toLowerCase()} kết thúc.`);
      }
    }
  }
}

export async function withTournamentTransaction(work) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session));
  } catch (error) {
    if (error.code === 11000) throw httpError(409, "Khung giờ đã có lịch đặt hoặc trận đấu khác. Hãy chọn giờ khác.");
    throw error;
  } finally {
    await session.endSession();
  }
}

export async function reserveMatchSlots(tournament, matches, owner, session) {
  const scope = { tournament: tournament._id, tournamentMatch: { $in: matches.map((match) => match.key) }, source: "tournament" };
  const slots = matches.flatMap(matchSlots);
  const current = await Booking.find(scope).select("date subCourt startMinute tournamentMatch").session(session).lean();
  const desired = new Map(slots.map((slot) => [slotKey(slot), slot]));
  const existing = new Set(current.map(slotKey));
  const additions = slots.filter((slot) => !existing.has(slotKey(slot)));
  if (additions.length) {
    const court = tournament.court;
    await releaseExpiredPendingBookings({ court, date: { $in: [...new Set(additions.map((slot) => slot.date))] } }, { session });
    await Booking.insertMany(additions.map((slot) => ({
      ...slot, court, tournament: tournament._id, user: owner, source: "tournament",
      status: "confirmed", price: 0, note: "Đã dành cho giải đấu",
    })), { session, ordered: true });
  }
  const obsolete = current.filter((slot) => !desired.has(slotKey(slot))).map((slot) => slot._id);
  if (obsolete.length) await Booking.deleteMany({ ...scope, _id: { $in: obsolete } }, { session });
}

export function resolveScore(input, penaltyShootout) {
  const { home, away, penaltyHome, penaltyAway } = input || {};
  const valid = (value) => Number.isInteger(value) && value >= 0 && value <= 999;
  if (!valid(home) || !valid(away)) throw httpError(400, "Tỷ số phải là số nguyên từ 0 đến 999.");
  if (home !== away) return { score: { home, away }, homeWins: home > away };
  if (!penaltyShootout) throw httpError(400, "Vòng loại trực tiếp cần có đội thắng theo điều lệ giải.");
  if (!valid(penaltyHome) || !valid(penaltyAway) || penaltyHome === penaltyAway)
    throw httpError(400, "Hãy nhập tỷ số luân lưu để xác định đội thắng.");
  return { score: { home, away, penaltyHome, penaltyAway }, homeWins: penaltyHome > penaltyAway };
}

function resolveMatchResult(input, match, penaltyShootout) {
  if (input?.winner === undefined) {
    const { score, homeWins } = resolveScore(input, penaltyShootout);
    return { score, winner: homeWins ? match.homeTeam : match.awayTeam };
  }
  if (["home", "away", "penaltyHome", "penaltyAway"].some((key) => Object.hasOwn(input, key)))
    throw httpError(400, "Hãy chọn đội thắng hoặc nhập tỷ số.");
  const winner = [match.homeTeam, match.awayTeam].find((team) => String(team) === input.winner);
  if (!winner) throw httpError(400, "Đội thắng phải là một trong hai đội của trận.");
  return { winner };
}

export function updateMatchResult(tournament, match, input) {
  const { score, winner } = resolveMatchResult(input, match, tournament.penaltyShootout);
  const nextMatch = (key) => tournament.matches.find(({ homeFrom, awayFrom }) => homeFrom === key || awayFrom === key);
  const winnerChanged = !winner.equals(match.winner);
  if (winnerChanged && nextMatch(match.key)?.winner && input?.resetFollowingResults !== true)
    throw httpError(409, "Đổi đội thắng sẽ xóa kết quả của các trận sau bị ảnh hưởng. Hãy xác nhận để tiếp tục.");

  match.score = score;
  match.winner = winner;
  if (!winnerChanged) return;

  let source = match;
  let advancing = winner;
  while (true) {
    const next = nextMatch(source.key);
    if (!next) {
      tournament.champion = advancing;
      if (tournament.status !== "drafting") tournament.status = advancing ? "completed" : "scheduled";
      return;
    }
    next[next.homeFrom === source.key ? "homeTeam" : "awayTeam"] = advancing;
    if (!next.winner) return;
    next.score = undefined;
    next.winner = undefined;
    source = next;
    advancing = undefined;
  }
}
