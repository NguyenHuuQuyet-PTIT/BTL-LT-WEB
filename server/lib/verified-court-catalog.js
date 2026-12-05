import { access, readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { Court } from "../models/Court.js";
import { User } from "../models/User.js";
import { hasCatalogSchedule, makeCatalogSchedule } from "./catalog-schedule.js";

const manifestPath = new URL("../data/verified-court-catalog.json", import.meta.url);
const retiredDemo = /^venue-(?:0[1-9]|[1-5][0-9]|60)$/;
const directoryKey = /^hanoi-directory:/;
const imagePathPattern = /^\/images\/courts\/verified-[a-f0-9]{16}\.webp$/;
const entryKeyPattern = /^(?:hanoi-directory|verified-site):[a-z0-9-]+$/;

async function readVerifiedVenues() {
  const venues = JSON.parse(await readFile(manifestPath, "utf8"));
  const keys = new Set();
  const images = new Set();
  if (!Array.isArray(venues) || !venues.length) throw new Error("Danh mục sân trống.");
  for (const venue of venues) {
    if (!entryKeyPattern.test(venue.seedKey) || !imagePathPattern.test(venue.imageUrl) || keys.has(venue.seedKey) || images.has(venue.imageUrl)) {
      throw new Error("Hồ sơ có mã sân hoặc ảnh không hợp lệ.");
    }
    keys.add(venue.seedKey);
    images.add(venue.imageUrl);
  }
  await Promise.all([...images].map((path) => access(new URL(`../../public${path}`, import.meta.url))));
  return venues;
}

async function planUpdate(venues, session) {
  const keys = venues.map(({ seedKey }) => seedKey);
  const managers = await User.find({ role: { $in: ["admin", "owner"] }, deletedAt: null })
    .select("_id").sort({ role: 1, _id: 1 }).session(session).lean();
  if (!managers.length) throw new Error("Danh mục cần tài khoản quản lý còn hoạt động.");
  const courts = await Court.find({ seedKey: { $in: [...keys, retiredDemo, directoryKey] } }).session(session).lean();
  const byKey = new Map(courts.map((court) => [court.seedKey, court]));
  const workloads = new Map(managers.map(({ _id }) => [String(_id), 0]));
  for (const seedKey of keys) {
    const owner = String(byKey.get(seedKey)?.owner);
    if (workloads.has(owner)) workloads.set(owner, workloads.get(owner) + 1);
  }
  function selectOwner(existing) {
    if (workloads.has(String(existing?.owner))) return existing.owner;
    const manager = managers.reduce((first, second) => workloads.get(String(first._id)) <= workloads.get(String(second._id)) ? first : second);
    const key = String(manager._id);
    workloads.set(key, workloads.get(key) + 1);
    return manager._id;
  }

  const operations = [];
  const now = new Date();
  const totals = { venues: venues.length, managers: managers.length, added: 0, updated: 0, archivedDemo: 0, archivedDirectory: 0 };
  for (const venue of venues) {
    const { seedKey, name, sport, city, district, address, imageUrl } = venue;
    const existing = byKey.get(seedKey);
    if (existing && !existing.directoryOnly) throw new Error("Hồ sơ nhập trùng với sân đang nhận lịch đặt.");
    const schedule = hasCatalogSchedule(existing ?? {})
      ? Object.fromEntries(["openMinute", "closeMinute", "subCourts", "pricePerHour", "priceRules"].map((key) => [key, existing[key]]))
      : makeCatalogSchedule(seedKey, sport);
    const gallery = [imageUrl];
    const active = existing && hasCatalogSchedule(existing) ? existing.active : true;
    const values = { name, sport, city, district, address, imageUrl, owner: selectOwner(existing), active, gallery,
      directoryOnly: true, acceptsBookingRequests: true, ...schedule };
    if (existing && Object.entries(values).every(([key, value]) => isDeepStrictEqual(existing[key], value))) continue;
    const court = new Court({ seedKey, ...values });
    await court.validate();
    operations.push(existing ? {
      updateOne: { filter: { _id: existing._id }, update: { $set: { ...values, updatedAt: now } }, timestamps: false },
    } : {
      insertOne: { document: { ...court.toObject(), createdAt: now, updatedAt: now }, timestamps: false },
    });
    totals[existing ? "updated" : "added"]++;
  }

  const included = new Set(keys);
  const archived = courts.filter((court) => court.active && !included.has(court.seedKey) &&
    (retiredDemo.test(court.seedKey) || (court.directoryOnly && directoryKey.test(court.seedKey))));
  if (archived.length) {
    operations.push({ updateMany: {
      filter: { _id: { $in: archived.map((court) => court._id) } },
      update: { $set: { active: false, updatedAt: now } }, timestamps: false,
    } });
    totals.archivedDemo = archived.filter((court) => retiredDemo.test(court.seedKey)).length;
    totals.archivedDirectory = archived.length - totals.archivedDemo;
  }
  return { totals, operations };
}

export async function publishVerifiedCourtCatalog({ apply = false } = {}) {
  const venues = await readVerifiedVenues();
  if (!apply) return (await planUpdate(venues, null)).totals;
  await Court.createIndexes();
  return Court.db.transaction(async (session) => {
    const { totals, operations } = await planUpdate(venues, session);
    if (operations.length) await Court.bulkWrite(operations, { session });
    return totals;
  });
}
