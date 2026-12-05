import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { requireAuth, requireManager, resolveAuthUser } from "../middleware/auth.js";
import { Booking } from "../models/Booking.js";
import { Court, bookableCourt } from "../models/Court.js";
import { Tournament } from "../models/Tournament.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { isFutureSlot, vietnamNowParts } from "../lib/slots.js";
import { footballPositions, maxTournamentPlayers } from "../../shared/tournament-roster.js";
import { drawBracket, reserveMatchSlots, updateMatchResult, validateMatchSchedule, validateScheduleOrder, validateTournamentDate, withTournamentTransaction } from "../lib/tournament-ops.js";

const publicProjection = "name sport venueName venueAddress court startDate registrationDeadline maxTeams teamSize status champion teams.status isDemo";
const publicDetailProjection = `${publicProjection} rules penaltyShootout matches teams._id teams.name teams.captain`;
const listedTournamentFilter = { status: { $ne: "cancelled" } };
const approvedTeams = (tournament) => tournament.teams.filter((team) => team.status === "approved");
const canRegister = (tournament) => !tournament.isDemo && tournament.status === "registration" &&
  tournament.registrationDeadline >= vietnamNowParts().today && approvedTeams(tournament).length < tournament.maxTeams &&
  tournament.teams.length < tournament.maxTeams * 4;
const summary = ({ _id, name, sport, venueName, venueAddress, court, startDate, registrationDeadline, maxTeams, teamSize, status, teams, isDemo }) => ({
  _id, name, sport, venueName, venueAddress, court, startDate, registrationDeadline, maxTeams, teamSize, status, isDemo: Boolean(isDemo),
  approvedCount: (teams ?? []).filter((team) => team.status === "approved").length,
});

function textField(value, label, max, { optional = false } = {}) {
  const clean = typeof value === "string" ? value.trim() : "";
  if ((!clean && !optional) || clean.length > max) throw httpError(400, `${label} phải hợp lệ và có tối đa ${max} ký tự.`);
  return clean;
}

function nameKey(name) {
  return name.normalize("NFC").replace(/\s+/gu, " ").toLocaleLowerCase("vi");
}

function readRoster(players, tournament) {
  if (!Array.isArray(players) || players.length < tournament.teamSize || players.length > maxTournamentPlayers)
    throw httpError(400, `Danh sách phải có từ ${tournament.teamSize} đến ${maxTournamentPlayers} cầu thủ.`);

  if (players.every((player) => typeof player === "string")) {
    return { players: players.map((name) => textField(name, "Tên cầu thủ", 80)) };
  }

  const shirtNumbers = new Set();
  const football = tournament.sport === "Bóng đá";
  const playerDetails = players.map((player, index) => {
    const label = `Cầu thủ ${index + 1}`;
    const name = textField(player?.name, `Tên ${label.toLowerCase()}`, 80);
    const { shirtNumber, position } = player;
    if (!Number.isInteger(shirtNumber) || shirtNumber < 1 || shirtNumber > 99)
      throw httpError(400, `${label} phải có số áo từ 1 đến 99.`);
    if (shirtNumbers.has(shirtNumber)) throw httpError(400, `Số áo ${shirtNumber} bị trùng trong đội.`);
    shirtNumbers.add(shirtNumber);
    if (football && (typeof position !== "string" || !Object.hasOwn(footballPositions, position)))
      throw httpError(400, `Vui lòng chọn vị trí cho ${label.toLowerCase()}.`);
    return { name, shirtNumber, position: football ? position : "" };
  });
  return { players: playerDetails.map(({ name }) => name), playerDetails };
}

async function loadTournament(id, session = null, projection = null) {
  if (!validateObjectId(id)) throw httpError(404, "Không tìm thấy giải đấu.");
  const tournament = await Tournament.findById(id).select(projection).session(session);
  if (!tournament) throw httpError(404, "Không tìm thấy giải đấu.");
  return tournament;
}

function findManagedCourt(filter, session) {
  // Write to the same court document as ownership transfers so a transaction retries after a concurrent change.
  const query = session
    ? Court.findOneAndUpdate(filter, { $inc: { __v: 1 } }, { session, timestamps: false })
    : Court.findOne(filter);
  return query.select("name active sport subCourts openMinute closeMinute address city").lean();
}

function managedCourtScope(user) {
  return user.role === "admin" ? {} : { owner: user._id };
}

export async function readManagedTournaments(user, { filter = "all", limit } = {}) {
  const courts = await Court.find({ ...managedCourtScope(user), ...bookableCourt })
    .select("name active sport subCourts openMinute closeMinute").sort({ name: 1 }).lean();
  const managedCourts = { court: { $in: courts.map((court) => court._id) } };
  const ownership = user.role === "admin" ? { $or: [managedCourts, { isDemo: true, court: null }] } : managedCourts;
  const query = { ...listedTournamentFilter, ...ownership };
  if (filter === "upcoming") {
    query.status = { $in: ["registration", "drafting", "scheduled"] };
    query.startDate = { $gte: vietnamNowParts().today };
  } else if (filter !== "all") {
    query.status = filter;
    if (filter === "registration") {
      query.isDemo = { $ne: true };
      query.registrationDeadline = { $gte: vietnamNowParts().today };
      const teams = { $ifNull: ["$teams", []] };
      const approved = { $filter: { input: teams, as: "team", cond: { $eq: ["$$team.status", "approved"] } } };
      query.$expr = { $and: [
        { $lt: [{ $size: approved }, "$maxTeams"] },
        { $lt: [{ $size: teams }, { $multiply: ["$maxTeams", 4] }] },
      ] };
    }
  }
  const results = Tournament.find(query).select(publicProjection)
    .sort({ startDate: filter === "upcoming" ? 1 : -1, _id: -1 });
  if (limit) results.limit(limit);
  const tournaments = await results.lean();
  return { tournaments: tournaments.map(summary), courts };
}

async function getManagedTournament(req, session = null) {
  const tournament = await loadTournament(req.params.id, session);
  if (!tournament.court) {
    if (tournament.isDemo && req.user.role === "admin") return { tournament, court: null };
    throw httpError(404, "Không tìm thấy giải đấu.");
  }
  const court = await findManagedCourt({ _id: tournament.court, ...managedCourtScope(req.user) }, session);
  if (!court) throw httpError(404, "Không tìm thấy giải đấu.");
  return { tournament, court };
}

function mutateManagedTournament(req, mutate, { allowWaiting = false } = {}) {
  return withTournamentTransaction(async (session) => {
    const { tournament, court } = await getManagedTournament(req, session);
    if (tournament.isDemo && !allowWaiting) throw httpError(409, "Hãy hoàn thiện thông tin giải trước khi thực hiện thao tác này.");
    await mutate(tournament, court, session);
    return tournament;
  });
}

function getMatch(tournament, key) {
  const match = tournament.matches.find((item) => item.key === key);
  if (!match) throw httpError(404, "Không tìm thấy trận đấu.");
  return match;
}

export const tournamentsRouter = Router();
const manage = Router();
tournamentsRouter.use("/manage", (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
}, requireAuth, requireManager, manage);

manage.get("/", async (req, res) => {
  res.json(await readManagedTournaments(req.user));
});

export function tournamentSettings(body = {}) {
  body = body ?? {};
  const { courtId, startDate, registrationDeadline, maxTeams, teamSize, penaltyShootout } = body;
  if (!validateObjectId(courtId)) throw httpError(400, "Vui lòng chọn sân.");
  validateTournamentDate(startDate);
  validateTournamentDate(registrationDeadline);
  if (registrationDeadline < vietnamNowParts().today || registrationDeadline > startDate)
    throw httpError(400, "Hạn đăng ký phải từ hôm nay đến ngày bắt đầu giải.");
  if (![2, 4, 8, 16, 32].includes(maxTeams) || !Number.isInteger(teamSize) || teamSize < 1 || teamSize > 25)
    throw httpError(400, "Chọn 2, 4, 8, 16 hoặc 32 đội và từ 1 đến 25 cầu thủ thi đấu mỗi đội.");
  const name = textField(body.name, "Tên giải", 100);
  const rules = textField(body.rules, "Điều lệ", 4000);
  return { courtId, startDate, registrationDeadline, maxTeams, teamSize, penaltyShootout: penaltyShootout === true, name, rules };
}

manage.post("/", async (req, res) => {
  const { courtId, ...settings } = tournamentSettings(req.body);
  const tournament = await withTournamentTransaction(async (session) => {
    const court = await findManagedCourt({ _id: courtId, active: true, ...managedCourtScope(req.user), ...bookableCourt }, session);
    if (!court) throw httpError(404, "Không tìm thấy sân đang hoạt động thuộc quyền quản lý của bạn.");
    const [created] = await Tournament.create([{
      court: court._id, sport: court.sport, venueName: court.name,
      venueAddress: [court.address, court.address?.includes(court.city) ? "" : court.city].filter(Boolean).join(", "),
      ...settings,
    }], { session });
    return created;
  });
  res.status(201).json({ tournament });
});

manage.post("/:id/complete", async (req, res) => {
  const { courtId, ...settings } = tournamentSettings(req.body);
  const tournament = await withTournamentTransaction(async (session) => {
    const { tournament } = await getManagedTournament(req, session);
    if (!tournament.isDemo) throw httpError(409, "Giải đấu đã được hoàn thiện.");
    const court = await findManagedCourt({ _id: courtId, active: true, sport: tournament.sport, ...managedCourtScope(req.user), ...bookableCourt }, session);
    if (!court) throw httpError(404, "Không tìm thấy sân đang hoạt động phù hợp với môn thể thao.");
    Object.assign(tournament, settings, { court: court._id, venueName: court.name,
      venueAddress: [court.address, court.address?.includes(court.city) ? "" : court.city].filter(Boolean).join(", "), isDemo: false });
    await tournament.save({ session });
    return tournament;
  });
  res.json({ tournament });
});

manage.get("/:id", async (req, res) => {
  const { tournament, court } = await getManagedTournament(req);
  if (!court) return res.json({ tournament, court: null });
  const { _id, name, active, subCourts, openMinute, closeMinute } = court;
  res.json({ tournament, court: { _id, name, active, subCourts, openMinute, closeMinute } });
});

manage.patch("/:id/teams/:teamId", async (req, res) => {
  const tournament = await mutateManagedTournament(req, async (tournament, _court, session) => {
    if (tournament.status !== "registration") throw httpError(409, "Giải đã chốt danh sách đội.");
    const team = validateObjectId(req.params.teamId) && tournament.teams.id(req.params.teamId);
    if (!team) throw httpError(404, "Không tìm thấy đơn đăng ký.");
    const status = req.body?.status;
    if (!["approved", "rejected"].includes(status)) throw httpError(400, "Trạng thái duyệt không hợp lệ.");
    if (team.status === status) return;
    if (team.status !== "pending") throw httpError(409, "Đơn đăng ký này đã được xử lý.");
    if (status === "approved" && approvedTeams(tournament).length >= tournament.maxTeams)
      throw httpError(409, "Giải đã đủ số đội được duyệt.");
    team.status = status;
    await tournament.save({ session });
  });
  res.json({ tournament });
});

manage.post("/:id/draw", async (req, res) => {
  const tournament = await mutateManagedTournament(req, async (tournament, _court, session) => {
    if (tournament.status !== "registration") throw httpError(409, "Giải đã bốc thăm.");
    const approved = approvedTeams(tournament);
    if (approved.length !== tournament.maxTeams) throw httpError(409, "Giải cần đủ số đội được duyệt mới có thể bốc thăm.");
    tournament.matches = drawBracket(approved.map((team) => team._id));
    for (const team of tournament.teams) if (team.status === "pending") team.status = "rejected";
    tournament.status = "drafting";
    await tournament.save({ session });
  });
  res.json({ tournament });
});

manage.patch("/:id/matches/:key/schedule", async (req, res) => {
  const tournament = await mutateManagedTournament(req, async (tournament, court, session) => {
    if (!court.active) throw httpError(409, "Sân đang ẩn. Hãy mở lại sân trước khi xếp lịch.");
    if (!["drafting", "scheduled"].includes(tournament.status)) throw httpError(409, "Chưa thể chỉnh lịch giải ở trạng thái hiện tại.");
    const match = getMatch(tournament, req.params.key);
    if (tournament.status === "scheduled" && match.winner) throw httpError(409, "Trận đã có kết quả.");
    match.schedule = validateMatchSchedule(req.body, tournament, court);
    validateScheduleOrder(tournament.matches);
    if (tournament.status === "scheduled") await reserveMatchSlots(tournament, [match], req.user._id, session);
    await tournament.save({ session });
  });
  res.json({ tournament });
});

manage.post("/:id/publish", async (req, res) => {
  const tournament = await mutateManagedTournament(req, async (tournament, court, session) => {
    if (tournament.status === "scheduled") return;
    if (tournament.status !== "drafting" || !tournament.matches.length || tournament.matches.some((match) => !match.schedule))
      throw httpError(409, "Hãy xếp sân và giờ cho tất cả các trận trước khi công bố.");
    if (!court.active) throw httpError(409, "Sân đang ẩn. Hãy mở lại sân trước khi công bố lịch.");
    for (const match of tournament.matches) validateMatchSchedule(match.schedule, tournament, court);
    validateScheduleOrder(tournament.matches);
    if (tournament.matches.some((match) => match.winner)) {
      if (req.body?.clearDraftResults !== true)
        throw httpError(409, "Giải có kết quả thử. Hãy xác nhận xóa kết quả thử khi công bố lịch.", "TOURNAMENT_VERSION_CONFLICT");
      for (const match of tournament.matches) {
        match.winner = undefined;
        match.score = undefined;
        if (match.homeFrom) match.homeTeam = undefined;
        if (match.awayFrom) match.awayTeam = undefined;
      }
      tournament.champion = undefined;
    }
    await reserveMatchSlots(tournament, tournament.matches, req.user._id, session);
    tournament.status = "scheduled";
    await tournament.save({ session });
  });
  res.json({ tournament });
});

manage.post("/:id/cancel", async (req, res) => {
  await mutateManagedTournament(req, async (tournament, _court, session) => {
    if (tournament.status === "completed") throw httpError(409, "Giải đã kết thúc.");
    await tournament.deleteOne({ session });
    await Booking.deleteMany({ tournament: tournament._id, source: "tournament" }, { session });
  }, { allowWaiting: true });
  res.sendStatus(204);
});

const saveResult = (editing) => async (req, res) => {
  const tournament = await mutateManagedTournament(req, async (tournament, _court, session) => {
    const draft = tournament.status === "drafting";
    if (!draft && tournament.status !== "scheduled" && !(editing && tournament.status === "completed"))
      throw httpError(409, "Hãy bốc thăm cặp đấu trước khi cập nhật kết quả.");
    if (req.body?.expectedVersion !== undefined && req.body.expectedVersion !== tournament.__v)
      throw httpError(409, "Giải đấu vừa được cập nhật. Hãy kiểm tra lại trận đấu rồi thử lại.", "TOURNAMENT_VERSION_CONFLICT");
    const match = getMatch(tournament, req.params.key);
    if (!match.homeTeam || !match.awayTeam) throw httpError(409, "Trận chưa xác định đủ hai đội.");
    if (Boolean(match.winner) !== editing)
      throw httpError(409, editing ? "Trận chưa có kết quả để sửa." : "Trận đã có kết quả.");
    if (!draft && !editing && (!match.schedule || isFutureSlot(match.schedule.date, match.schedule.endMinute)))
      throw httpError(409, "Chỉ xác nhận kết quả sau khi trận đấu kết thúc.");
    updateMatchResult(tournament, match, req.body);
    await tournament.save({ session });
  });
  res.json({ tournament });
};

manage.post("/:id/matches/:key/result", saveResult(false));
manage.patch("/:id/matches/:key/result", saveResult(true));

tournamentsRouter.get("/", async (req, res) => {
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
  const size = 12;
  const [items, total] = await Promise.all([
    Tournament.find(listedTournamentFilter).select(publicProjection).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * size).limit(size).lean(),
    Tournament.countDocuments(listedTournamentFilter),
  ]);
  res.json({ tournaments: items.map(summary), page, pages: Math.ceil(total / size) });
});

tournamentsRouter.get("/:id", async (req, res) => {
  const [tournament, { user, portal }] = await Promise.all([
    loadTournament(req.params.id, null, publicDetailProjection), resolveAuthUser(req),
  ]);
  if (tournament.status === "cancelled") throw httpError(404, "Không tìm thấy giải đấu.");
  const draft = tournament.status === "drafting";
  const published = ["scheduled", "completed"].includes(tournament.status);
  const matches = draft || published ? tournament.matches.map((match) => {
    const { key, round, label, homeFrom, awayFrom, homeTeam, awayTeam, winner, score, schedule } = match;
    return { key, round, label, homeFrom, awayFrom, homeTeam, awayTeam, winner,
      score: score && { home: score.home, away: score.away, penaltyHome: score.penaltyHome, penaltyAway: score.penaltyAway },
      schedule: published && schedule ? { date: schedule.date, subCourt: schedule.subCourt, startMinute: schedule.startMinute, endMinute: schedule.endMinute } : undefined,
    };
  }) : [];
  const own = portal === "customer" && tournament.teams.find((team) => team.captain.equals(user._id));
  res.set("Cache-Control", "private, no-store").json({ tournament: {
    ...summary(tournament), rules: tournament.rules, penaltyShootout: tournament.penaltyShootout, canRegister: canRegister(tournament),
    teams: approvedTeams(tournament).map(({ _id, name }) => ({ _id, name })),
    matches,
    champion: (draft || tournament.status === "completed") ? tournament.champion : undefined,
    myTeam: own ? { _id: own._id, name: own.name, status: own.status } : null,
  } });
});

const applicationLimit = rateLimit({
  windowMs: 60_000,
  limit: 12,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau." },
});

tournamentsRouter.post("/:id/teams", requireAuth, applicationLimit, async (req, res) => {
  if (req.authPortal !== "customer") throw httpError(403, "Hãy đăng nhập ở trang khách để đăng ký thi đấu.");
  const tournament = await loadTournament(req.params.id);
  if (tournament.teams.some((team) => team.captain.equals(req.user._id))) throw httpError(409, "Bạn đã gửi đơn đăng ký giải này.");
  if (!canRegister(tournament)) throw httpError(409, "Giải đã hết suất hoặc đã đóng đăng ký.");
  const { name, contactName, contactPhone, email, players } = req.body ?? {};
  const teamName = textField(name, "Tên đội", 80);
  if (tournament.teams.some((team) => team.status !== "rejected" && nameKey(team.name) === nameKey(teamName)))
    throw httpError(409, "Tên đội đã được sử dụng trong giải.");
  const phone = textField(contactPhone, "Số điện thoại", 25);
  if (!/^\+?[\d ().-]+$/.test(phone) || phone.replace(/\D/g, "").length < 8 || phone.replace(/\D/g, "").length > 15)
    throw httpError(400, "Số điện thoại liên hệ không hợp lệ.");
  const contactEmail = textField(email, "Email", 120, { optional: true });
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw httpError(400, "Email liên hệ không hợp lệ.");
  const roster = readRoster(players, tournament);
  tournament.teams.push({ captain: req.user._id, name: teamName, contactName: textField(contactName, "Tên liên hệ", 80), contactPhone: phone, email: contactEmail, ...roster });
  const team = tournament.teams.at(-1);
  await tournament.save();
  res.status(201).json({ team: { _id: team._id, name: team.name, status: team.status } });
});

tournamentsRouter.use((error, _req, _res, next) => {
  if (error.name === "VersionError")
    return next(httpError(409, "Giải đấu vừa được cập nhật. Hãy tải lại trang và thử lại.", "TOURNAMENT_VERSION_CONFLICT"));
  next(error);
});
