import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { requireAuth } from "../middleware/auth.js";
import { httpError, validateObjectId } from "../lib/http.js";
import { normalizePhone } from "../lib/verification.js";
import { vietnamNowParts } from "../lib/slots.js";
import { SPORTS, Court } from "../models/Court.js";
import { User } from "../models/User.js";
import { MatchPost } from "../models/MatchPost.js";
import { TeamGroup } from "../models/TeamGroup.js";
import { TeamMessage } from "../models/TeamMessage.js";
import { TeamExpense } from "../models/TeamExpense.js";

export const communityRouter = Router();
communityRouter.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
communityRouter.use(requireAuth, (req, _res, next) => {
  if (req.authPortal !== "customer" || req.user.role !== "customer") {
    return next(httpError(403, "Cộng đồng và đội nhóm dành cho tài khoản khách."));
  }
  next();
});

const matchLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 25,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn thao tác diễn đàn quá nhanh. Vui lòng thử lại sau." },
});
const chatLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 50,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Bạn gửi quá nhiều tin nhắn. Vui lòng chờ một lát." },
});
const idOf = (value) => String(value?._id || value || "");
const vietnamToday = () => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
const validDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const validTime = (value) => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const customerUser = (user) => user && user.role === "customer" && !user.deletedAt;

function publicPost(post) {
  return {
    ...post,
    playerCount: (post.players || []).length,
    replies: (post.replies || []).slice(-100),
  };
}

async function getMemberGroup(teamId, userId) {
  if (!validateObjectId(teamId)) throw httpError(404, "Không tìm thấy đội nhóm.");
  const group = await TeamGroup.findOne({ _id: teamId, members: userId });
  if (!group) throw httpError(404, "Không tìm thấy đội nhóm hoặc bạn không phải thành viên.");
  return group;
}

communityRouter.get("/matches", async (req, res) => {
  const query = { status: { $in: ["open", "full"] }, playDate: { $gte: vietnamToday() } };
  const sport = typeof req.query.sport === "string" ? req.query.sport.trim() : "";
  const city = typeof req.query.city === "string" ? req.query.city.trim().slice(0, 80) : "";
  if (SPORTS.includes(sport)) query.sport = sport;
  if (city) query.city = new RegExp(city.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/[{}]/g, "\\$&"), "i");
  const matches = await MatchPost.find(query)
    .select("-replies")
    .sort({ playDate: 1, startTime: 1, createdAt: -1 })
    .limit(60)
    .populate("creator", "name")
    .populate("players", "name")
    .lean();
  res.json({ matches: matches.map((post) => ({ ...post, playerCount: post.players.length })) });
});

communityRouter.post("/matches", matchLimit, async (req, res) => {
  if (!customerUser(req.user)) throw httpError(403, "Tính năng diễn đàn dành cho tài khoản khách.");
  const { title, sport, city, playDate, startTime, endTime, skillLevel = "any", maxPlayers, description = "" } = req.body ?? {};
  const maximum = Number(maxPlayers);
  if (typeof title !== "string" || title.trim().length < 4 || title.trim().length > 100 ||
      !SPORTS.includes(sport) || typeof city !== "string" || !city.trim() || city.trim().length > 80 ||
      !validDate(playDate) || !validTime(startTime) || !validTime(endTime) ||
      !["any", "beginner", "intermediate", "advanced"].includes(skillLevel) ||
      !Number.isInteger(maximum) || maximum < 2 || maximum > 20 ||
      typeof description !== "string" || description.length > 800) {
    throw httpError(400, "Vui lòng kiểm tra tên trận, môn thể thao, địa điểm, ngày giờ và số người.");
  }
  const start = new Date(playDate + "T" + startTime + ":00+07:00");
  const end = new Date(playDate + "T" + endTime + ":00+07:00");
  if (Number.isNaN(start.getTime()) || start <= new Date() || end <= start) {
    throw httpError(400, "Ngày giờ chơi phải hợp lệ và nằm trong tương lai.");
  }
  const post = await MatchPost.create({
    creator: req.user._id,
    title: title.trim(),
    sport,
    city: city.trim(),
    playDate,
    startTime,
    endTime,
    skillLevel,
    maxPlayers: maximum,
    players: [req.user._id],
    description: description.trim(),
    status: "open",
  });
  await post.populate("creator", "name");
  await post.populate("players", "name");
  res.status(201).json({ match: publicPost(post.toObject()) });
});

communityRouter.get("/matches/:id", async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy trận.");
  const post = await MatchPost.findById(req.params.id)
    .populate("creator", "name")
    .populate("players", "name")
    .populate("replies.user", "name")
    .lean();
  if (!post) throw httpError(404, "Không tìm thấy trận.");
  res.json({ match: publicPost(post) });
});

communityRouter.post("/matches/:id/join", matchLimit, async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy trận.");
  const current = await MatchPost.findById(req.params.id);
  if (!current) throw httpError(404, "Không tìm thấy trận.");
  const { today, currentMinute } = vietnamNowParts();
  const currentTime = `${String(Math.floor(currentMinute / 60)).padStart(2, "0")}:${String(currentMinute % 60).padStart(2, "0")}`;
  if (current.playDate < today || (current.playDate === today && current.startTime <= currentTime)) {
    throw httpError(409, "Trận đấu đã bắt đầu hoặc đã kết thúc.");
  }
  if (current.players.some((player) => idOf(player) === idOf(req.user._id))) {
    await current.populate("creator", "name");
    await current.populate("players", "name");
    return res.json({ match: publicPost(current.toObject()) });
  }
  if (current.status !== "open" || current.players.length >= current.maxPlayers) {
    throw httpError(409, "Trận đã đủ người hoặc đã đóng.");
  }
  const post = await MatchPost.findOneAndUpdate(
    { _id: current._id, status: "open", players: { $ne: req.user._id },
      $or: [{ playDate: { $gt: today } }, { playDate: today, startTime: { $gt: currentTime } }],
      $expr: { $lt: [{ $size: "$players" }, "$maxPlayers"] } },
    [
      { $set: { players: { $concatArrays: ["$players", [req.user._id]] } } },
      { $set: { status: { $cond: [{ $gte: [{ $size: "$players" }, "$maxPlayers"] }, "full", "open"] } } },
    ],
    { new: true },
  );
  if (!post) throw httpError(409, "Vừa có người tham gia đủ chỗ. Hãy tải lại danh sách.");
  await post.populate("creator", "name");
  await post.populate("players", "name");
  res.json({ match: publicPost(post.toObject()) });
});

communityRouter.delete("/matches/:id/join", matchLimit, async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy trận.");
  const current = await MatchPost.findById(req.params.id);
  if (!current) throw httpError(404, "Không tìm thấy trận.");
  if (idOf(current.creator) === idOf(req.user._id)) throw httpError(403, "Người tạo trận không thể rời trận; hãy đóng bài tìm người.");
  const post = await MatchPost.findOneAndUpdate(
    { _id: current._id, players: req.user._id },
    [
      { $set: { players: { $filter: { input: "$players", as: "player", cond: { $ne: ["$$player", req.user._id] } } } } },
      { $set: { status: { $cond: [{ $eq: ["$status", "full"] }, "open", "$status"] } } },
    ],
    { new: true },
  );
  if (!post) throw httpError(404, "Bạn không tham gia trận này.");
  await post.populate("creator", "name");
  await post.populate("players", "name");
  res.json({ match: publicPost(post.toObject()) });
});

communityRouter.post("/matches/:id/replies", matchLimit, async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy trận.");
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body || body.length > 500) throw httpError(400, "Bình luận cần có từ 1 đến 500 ký tự.");
  const post = await MatchPost.findById(req.params.id);
  if (!post || post.status === "cancelled") throw httpError(404, "Bài tìm người không còn hoạt động.");
  post.replies.push({ user: req.user._id, body });
  if (post.replies.length > 100) post.replies.splice(0, post.replies.length - 100);
  await post.save();
  const updated = await MatchPost.findById(post._id).populate("creator", "name").populate("players", "name").populate("replies.user", "name").lean();
  res.status(201).json({ match: publicPost(updated) });
});

communityRouter.post("/matches/:id/close", matchLimit, async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy trận.");
  const post = await MatchPost.findOneAndUpdate(
    { _id: req.params.id, creator: req.user._id, status: { $ne: "cancelled" } },
    { $set: { status: "cancelled" } },
    { new: true },
  );
  if (!post) throw httpError(404, "Không tìm thấy bài hoặc bạn không phải người tạo.");
  res.json({ ok: true });
});

communityRouter.get("/teams/invitations", async (req, res) => {
  const invitations = await TeamGroup.find({ "invitations.user": req.user._id })
    .select("name createdBy").populate("createdBy", "name").limit(30).lean();
  res.json({ invitations });
});

communityRouter.post("/teams/invitations/:id/accept", chatLimit, async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy lời mời.");
  const group = await TeamGroup.findOneAndUpdate(
    { _id: req.params.id, "invitations.user": req.user._id, members: { $ne: req.user._id },
      $expr: { $lt: [{ $size: { $ifNull: ["$members", []] } }, 20] } },
    { $addToSet: { members: req.user._id }, $push: { readStates: { user: req.user._id, readAt: new Date() } },
      $pull: { invitations: { user: req.user._id } } },
    { new: true },
  );
  if (!group) throw httpError(404, "Không tìm thấy lời mời hoặc nhóm đã đủ thành viên.");
  await TeamMessage.create({ team: group._id, sender: null, kind: "notice", body: req.user.name + " đã chấp nhận lời mời vào nhóm." });
  res.json({ ok: true });
});

communityRouter.post("/teams/invitations/:id/decline", chatLimit, async (req, res) => {
  if (!validateObjectId(req.params.id)) throw httpError(404, "Không tìm thấy lời mời.");
  const updated = await TeamGroup.updateOne({ _id: req.params.id, "invitations.user": req.user._id },
    { $pull: { invitations: { user: req.user._id } } });
  if (!updated.matchedCount) throw httpError(404, "Không tìm thấy lời mời.");
  res.json({ ok: true });
});

communityRouter.get("/teams", async (req, res) => {
  const groups = await TeamGroup.find({ members: req.user._id })
    .select("-invitations")
    .sort({ updatedAt: -1 })
    .limit(30)
    .populate("members", "name")
    .populate("createdBy", "name")
    .lean();
  const result = await Promise.all(groups.map(async (group) => {
    const state = (group.readStates || []).find((item) => idOf(item.user) === idOf(req.user._id));
    const unreadCount = await TeamMessage.countDocuments({
      team: group._id,
      sender: { $ne: req.user._id },
      createdAt: { $gt: state?.readAt || group.createdAt },
    });
    return { ...group, unreadCount };
  }));
  res.json({ teams: result });
});

communityRouter.post("/teams", matchLimit, async (req, res) => {
  if (!customerUser(req.user)) throw httpError(403, "Đội nhóm dành cho tài khoản khách.");
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (name.length < 2 || name.length > 70) throw httpError(400, "Tên nhóm cần có từ 2 đến 70 ký tự.");
  const group = await TeamGroup.create({
    name,
    createdBy: req.user._id,
    members: [req.user._id],
    readStates: [{ user: req.user._id, readAt: new Date() }],
  });
  await TeamMessage.create({ team: group._id, sender: null, kind: "notice", body: req.user.name + " đã tạo nhóm." });
  res.status(201).json({ team: group });
});

communityRouter.get("/teams/:id", async (req, res) => {
  const group = await getMemberGroup(req.params.id, req.user._id);
  const now = new Date();
  const readState = group.readStates.find((item) => idOf(item.user) === idOf(req.user._id));
  if (readState) {
    await TeamGroup.updateOne({ _id: group._id, "readStates.user": req.user._id }, { $set: { "readStates.$.readAt": now } });
  } else {
    await TeamGroup.updateOne({ _id: group._id }, { $push: { readStates: { user: req.user._id, readAt: now } } });
  }
  const [team, messages, expenses] = await Promise.all([
    TeamGroup.findById(group._id).select("-invitations").populate("members", "name").populate("createdBy", "name").lean(),
    TeamMessage.find({ team: group._id }).sort({ createdAt: -1 }).limit(100).populate("sender", "name").lean(),
    TeamExpense.find({ team: group._id }).sort({ createdAt: -1 }).limit(50).populate("createdBy", "name").populate("shares.member", "name").lean(),
  ]);
  res.json({ team, messages: messages.reverse(), expenses });
});

communityRouter.post("/teams/:id/invitations", chatLimit, async (req, res) => {
  const group = await getMemberGroup(req.params.id, req.user._id);
  if (idOf(group.createdBy) !== idOf(req.user._id)) throw httpError(403, "Chỉ người tạo nhóm mới có thể thêm thành viên.");
  const identity = typeof req.body?.identity === "string" ? req.body.identity.trim() : "";
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity);
  const phone = normalizePhone(identity);
  if (identity.length > 254 || (!isEmail && !phone)) throw httpError(400, "Hãy nhập email hoặc số điện thoại hợp lệ.");
  if (group.members.length >= 20) throw httpError(409, "Nhóm đã đủ thành viên.");
  const filter = isEmail ? { email: identity.toLowerCase() } : { phoneLogin: phone };
  const user = await User.findOne({ ...filter, role: "customer", deletedAt: null }).select("_id").lean();
  if (user) await TeamGroup.updateOne(
    { _id: group._id, createdBy: req.user._id, members: { $ne: user._id }, "invitations.user": { $ne: user._id },
      $expr: { $lt: [{ $size: { $ifNull: ["$invitations", []] } }, 40] } },
    { $push: { invitations: { user: user._id, invitedAt: new Date() } } },
  );
  res.json({ message: "Nếu tài khoản phù hợp, lời mời sẽ xuất hiện trong mục Đội nhóm của họ." });
});

communityRouter.post("/teams/:id/messages", chatLimit, async (req, res) => {
  const group = await getMemberGroup(req.params.id, req.user._id);
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body || body.length > 500) throw httpError(400, "Tin nhắn cần có từ 1 đến 500 ký tự.");
  const message = await TeamMessage.create({ team: group._id, sender: req.user._id, kind: "chat", body });
  group.updatedAt = new Date();
  await group.save();
  await message.populate("sender", "name");
  res.status(201).json({ message });
});

communityRouter.post("/teams/:id/expenses", matchLimit, async (req, res) => {
  const group = await getMemberGroup(req.params.id, req.user._id);
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const amount = Number(req.body?.amount);
  if (title.length < 2 || title.length > 100 || !Number.isSafeInteger(amount) || amount < 1 || amount > 1000000000) {
    throw httpError(400, "Nhập nội dung và tổng số tiền hợp lệ.");
  }
  const members = group.members;
  const base = Math.floor(amount / members.length);
  const remainder = amount - base * members.length;
  const shares = members.map((member, index) => ({
    member,
    amount: base + (index < remainder ? 1 : 0),
    status: "unpaid",
  }));
  const expense = await TeamExpense.create({ team: group._id, createdBy: req.user._id, title, amount, shares });
  await TeamMessage.create({
    team: group._id,
    sender: null,
    kind: "notice",
    body: req.user.name + " đã tạo khoản chia tiền \"" + title + "\" (" + amount.toLocaleString("vi-VN") + " đ).",
  });
  res.status(201).json({ expense });
});

communityRouter.patch("/teams/:id/expenses/:expenseId/report", chatLimit, async (req, res) => {
  const group = await getMemberGroup(req.params.id, req.user._id);
  if (!validateObjectId(req.params.expenseId)) throw httpError(404, "Không tìm thấy khoản chia tiền.");
  const expense = await TeamExpense.findOne({ _id: req.params.expenseId, team: group._id });
  if (!expense) throw httpError(404, "Không tìm thấy khoản chia tiền.");
  const share = expense.shares.find((item) => idOf(item.member) === idOf(req.user._id));
  if (!share) throw httpError(403, "Khoản chia tiền không thuộc về bạn.");
  if (share.status === "confirmed") throw httpError(409, "Khoản này đã được xác nhận.");
  share.status = "reported";
  share.reportedAt = new Date();
  await expense.save();
  await TeamMessage.create({ team: group._id, sender: null, kind: "notice", body: req.user.name + " báo đã chuyển phần " + share.amount.toLocaleString("vi-VN") + " đ cho \"" + expense.title + "\"." });
  res.json({ expense });
});

communityRouter.patch("/teams/:id/expenses/:expenseId/confirm", chatLimit, async (req, res) => {
  const group = await getMemberGroup(req.params.id, req.user._id);
  if (idOf(group.createdBy) !== idOf(req.user._id)) throw httpError(403, "Chỉ người tạo nhóm mới xác nhận khoản đã nhận.");
  const userId = req.body?.userId;
  if (!validateObjectId(req.params.expenseId) || !validateObjectId(userId)) throw httpError(400, "Thông tin xác nhận không hợp lệ.");
  const expense = await TeamExpense.findOne({ _id: req.params.expenseId, team: group._id });
  if (!expense) throw httpError(404, "Không tìm thấy khoản chia tiền.");
  const share = expense.shares.find((item) => idOf(item.member) === idOf(userId));
  if (!share || share.status !== "reported") throw httpError(409, "Thành viên chưa báo đã chuyển khoản.");
  share.status = "confirmed";
  share.confirmedAt = new Date();
  await expense.save();
  const paidBy = await User.findById(userId).select("name").lean();
  await TeamMessage.create({ team: group._id, sender: null, kind: "notice", body: req.user.name + " đã xác nhận nhận tiền từ " + (paidBy?.name || "thành viên") + "." });
  res.json({ expense });
});
