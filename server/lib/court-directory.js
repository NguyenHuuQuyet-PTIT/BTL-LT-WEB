import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Court, directoryIllustrationUrl } from "../models/Court.js";
import { User } from "../models/User.js";
import badmintonVenues from "../data/hanoi-badminton-directory.json" with { type: "json" };
import additionalVenues from "../data/hanoi-court-additions.json" with { type: "json" };
import venuePhotos from "../data/hanoi-court-photos.json" with { type: "json" };

const city = "Hà Nội";
const venues = [...badmintonVenues.map((venue) => ({ ...venue, sport: "Cầu lông" })), ...additionalVenues];
const photos = new Map(venuePhotos.map((photo) => [photo.seedKey, photo]));
const comparable = (value) => String(value || "").normalize("NFD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
const nameKey = ({ name, district, sport }) => `${sport}:${comparable(name).replace(/^(?:(?:san|clb) )?(?:cau long|badminton) /, "")}:${comparable(district)}`;
const addressKey = ({ sport, address }) => `${sport}:${comparable(address)}`;

export async function importCourtDirectory({ apply = false } = {}) {
  for (const photo of venuePhotos) {
    if (!/^\/images\/courts\/verified-[a-f0-9]{16}\.webp$/.test(photo.imageUrl)) throw new Error("Đường dẫn ảnh sân không hợp lệ.");
  }
  await Promise.all([directoryIllustrationUrl, ...venuePhotos.map((photo) => photo.imageUrl)]
    .map((imageUrl) => access(fileURLToPath(new URL(`../../public${imageUrl}`, import.meta.url)))));
  const managers = await User.find({ role: { $in: ["admin", "owner"] }, deletedAt: null })
    .select("_id").sort({ role: 1, _id: 1 }).lean();
  if (!managers.length) throw new Error("Danh mục cần ít nhất một tài khoản quản lý còn hoạt động.");

  const existing = await Court.find({ city }).select("seedKey name district address sport active imageUrl gallery updatedAt").lean();
  const keys = new Set(existing.map((court) => court.seedKey));
  const names = new Set(existing.map(nameKey));
  const addresses = new Set(existing.map(addressKey));
  const candidates = [];
  const importedAt = new Date();
  for (const [index, venue] of venues.entries()) {
    const seedKey = `hanoi-directory:${venue.key}`;
    if (keys.has(seedKey) || names.has(nameKey(venue)) || addresses.has(addressKey(venue))) continue;
    const imageUrl = photos.get(seedKey)?.imageUrl ?? directoryIllustrationUrl;
    const doc = new Court({
      seedKey, owner: managers[index % managers.length]._id,
      name: venue.name, district: venue.district, address: venue.address,
      city, sport: venue.sport, imageUrl, gallery: [imageUrl], subCourts: [], directoryOnly: true,
      createdAt: importedAt, updatedAt: importedAt,
    });
    await doc.validate();
    candidates.push(doc.toObject({ versionKey: false }));
    keys.add(seedKey);
    names.add(nameKey(venue));
    addresses.add(addressKey(venue));
  }

  const photoUpdates = existing.flatMap((court) => {
    const photo = photos.get(court.seedKey);
    if (!court.active || !photo?.replaceImageUrl || photo.replaceImageUrl !== court.imageUrl || photo.imageUrl === court.imageUrl ||
        comparable(photo.expectedName) !== comparable(court.name) || comparable(photo.expectedAddress) !== comparable(court.address)) return [];
    const gallery = [...new Set([photo.imageUrl, ...(court.gallery || []).filter((image) => image !== photo.replaceImageUrl)])].slice(0, 8);
    return [{ updateOne: {
      filter: { _id: court._id, active: true, imageUrl: court.imageUrl, updatedAt: court.updatedAt ?? null },
      update: { $set: { imageUrl: photo.imageUrl, gallery } },
    } }];
  });

  let added = 0;
  let photosUpdated = 0;
  if (apply && (candidates.length || photoUpdates.length)) {
    await Court.createIndexes();
    ({ added, photosUpdated } = await Court.db.transaction(async (session) => {
      const result = await Court.bulkWrite(candidates.map((doc) => ({
        updateOne: { filter: { seedKey: doc.seedKey }, update: { $setOnInsert: doc }, upsert: true, timestamps: false },
      })), { session });
      const refresh = await Court.bulkWrite(photoUpdates, { session });
      return { added: result.upsertedCount, photosUpdated: refresh.modifiedCount };
    }));
  }
  return {
    verifiedListings: venues.length, candidates: candidates.length, alreadyPresent: venues.length - candidates.length,
    managers: managers.length, added, imagesMatched: photos.size, photoUpdates: photoUpdates.length, photosUpdated,
  };
}
