import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Court } from "../models/Court.js";
import { User } from "../models/User.js";
import venues from "../data/hanoi-badminton-directory.json" with { type: "json" };

const imageUrl = "/images/courts/badminton-directory.jpg";
const city = "Hà Nội";
const sport = "Cầu lông";
const comparable = (value) => String(value || "").normalize("NFD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
const nameKey = ({ name, district }) => `${comparable(name).replace(/^(?:(?:san|clb) )?(?:cau long|badminton) /, "")}:${comparable(district)}`;

export async function importCourtDirectory({ apply = false } = {}) {
  await access(fileURLToPath(new URL(`../../public${imageUrl}`, import.meta.url)));
  const managers = await User.find({ role: { $in: ["admin", "owner"] }, deletedAt: null })
    .select("_id").sort({ role: 1, _id: 1 }).lean();
  if (!managers.length) throw new Error("Danh mục cần ít nhất một tài khoản quản lý còn hoạt động.");

  const existing = await Court.find({ city, sport }).select("seedKey name district address").lean();
  const keys = new Set(existing.map((court) => court.seedKey));
  const names = new Set(existing.map(nameKey));
  const addresses = new Set(existing.map((court) => comparable(court.address)));
  const candidates = [];
  const importedAt = new Date();
  for (const [index, venue] of venues.entries()) {
    const seedKey = `hanoi-directory:${venue.key}`;
    if (keys.has(seedKey) || names.has(nameKey(venue)) || addresses.has(comparable(venue.address))) continue;
    const doc = new Court({
      seedKey, owner: managers[index % managers.length]._id,
      name: venue.name, district: venue.district, address: venue.address,
      city, sport, imageUrl, gallery: [imageUrl], subCourts: [], directoryOnly: true,
      createdAt: importedAt, updatedAt: importedAt,
    });
    await doc.validate();
    candidates.push(doc.toObject({ versionKey: false }));
    keys.add(seedKey);
    names.add(nameKey(venue));
    addresses.add(comparable(venue.address));
  }

  let added = 0;
  if (apply && candidates.length) {
    await Court.createIndexes();
    added = await Court.db.transaction(async (session) => {
      const result = await Court.bulkWrite(candidates.map((doc) => ({
        updateOne: { filter: { seedKey: doc.seedKey }, update: { $setOnInsert: doc }, upsert: true, timestamps: false },
      })), { session });
      return result.upsertedCount;
    });
  }
  return { verifiedListings: venues.length, candidates: candidates.length, alreadyPresent: venues.length - candidates.length, managers: managers.length, added };
}
