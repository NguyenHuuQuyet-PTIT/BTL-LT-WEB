import { Booking } from "../models/Booking.js";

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
      },
    },
    { $sort: { latest: -1, "_id.code": 1, "_id.court": 1, "_id.user": 1 } },
    { $facet: {
      page: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      count: [{ $count: "total" }],
    } },
  ]);
  const ids = result.page.flatMap((group) => group.ids);
  const bookings = await Booking.find({ _id: { $in: ids } })
    .populate("court", "name sport")
    .populate("user", "name email phone")
    .sort({ createdAt: -1, date: -1, startMinute: -1 })
    .lean();
  const total = result.count[0]?.total || 0;
  return { bookings, total, page, pages: Math.ceil(total / limit) };
}
