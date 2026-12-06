import { Booking } from "../models/Booking.js";
import { httpError, validateObjectId } from "./http.js";

export async function restrictToBookingGroup(filter, bookingId) {
  if (!bookingId) return filter;
  if (!validateObjectId(bookingId)) throw httpError(400, "Lịch đặt không hợp lệ.");
  const booking = await Booking.findOne({ ...filter, _id: bookingId }).select("court user bookingCode").lean();
  if (!booking) return { ...filter, _id: bookingId };
  return booking.bookingCode
    ? { ...filter, court: booking.court, user: booking.user, bookingCode: booking.bookingCode }
    : { ...filter, _id: bookingId };
}

// Paginate orders rather than their individual 30-minute slots.
export async function listBookingGroups(filter, page = 1, limit = 20) {
  const [result] = await Booking.aggregate([
    { $match: filter },
    {
      $group: {
        _id: {
          code: { $cond: [{ $ne: [{ $ifNull: ["$bookingCode", ""] }, ""] }, "$bookingCode", { $toString: "$_id" }] },
          court: "$court",
          user: "$user",
        },
        ids: { $push: "$_id" },
        latest: { $max: "$createdAt" },
        pendingCancellation: { $max: { $cond: [
          { $and: [
            { $ne: [{ $ifNull: ["$cancellationRequestedAt", null] }, null] },
            { $in: ["$status", ["confirmed", "pending_payment"]] },
          ] }, 1, 0,
        ] } },
      },
    },
    { $sort: { pendingCancellation: -1, latest: -1, "_id.code": 1, "_id.court": 1, "_id.user": 1 } },
    { $facet: {
      page: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      count: [{ $count: "total" }],
    } },
  ]);
  const ids = result.page.flatMap((group) => group.ids);
  const groupById = new Map(result.page.flatMap((group) =>
    group.ids.map((id) => [String(id), String(group.ids[0])])));
  const rankById = new Map(result.page.flatMap((group, rank) =>
    group.ids.map((id) => [String(id), rank])));
  const bookings = await Booking.find({ _id: { $in: ids } })
    .populate("court", "name sport")
    .populate("user", "name email phone")
    .sort({ createdAt: -1, date: -1, startMinute: -1 })
    .lean();
  bookings.sort((a, b) => rankById.get(String(a._id)) - rankById.get(String(b._id)));
  const total = result.count[0]?.total || 0;
  return {
    bookings: bookings.map((booking) => ({ ...booking, orderGroupId: groupById.get(String(booking._id)) })),
    total, page, pages: Math.ceil(total / limit),
  };
}
