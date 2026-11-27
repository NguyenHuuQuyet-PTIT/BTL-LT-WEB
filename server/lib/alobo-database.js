import { Court } from "../models/Court.js";

export async function savePublishedCourts(courts) {
  const entries = [];
  for (const court of courts) {
    if (court.source?.provider !== "alobo" || !court.source.key)
      throw new Error("Thiếu thông tin nguồn của sân ALOBO.");
    const candidate = new Court({
      ...court,
      district: "",
      pricePerHour: null,
      openMinute: null,
      closeMinute: null,
      source: { ...court.source, observedAt: new Date() },
    });
    await candidate.validate();
    entries.push({
      name: candidate.name,
      sport: candidate.sport,
      city: candidate.city,
      address: candidate.address,
      district: candidate.district,
      pricePerHour: candidate.pricePerHour,
      openMinute: candidate.openMinute,
      closeMinute: candidate.closeMinute,
      source: candidate.source.toObject(),
      imageUrl: candidate.imageUrl,
    });
  }

  let added = 0;
  let updated = 0;
  for (const entry of entries) {
    const result = await Court.updateOne(
      { "source.provider": "alobo", "source.key": entry.source.key },
      { $set: entry, $setOnInsert: { active: true } },
      { upsert: true, setDefaultsOnInsert: false },
    );
    added += result.upsertedCount;
    updated += result.matchedCount;
  }
  return { added, updated };
}
