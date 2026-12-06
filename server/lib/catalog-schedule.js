import { createHash } from "node:crypto";
import { buildCourtPriceTable } from "./slots.js";

const profiles = {
  "Cầu lông": { minimum: 65000, step: 5000, subCourts: 6 },
  "Bóng đá": { minimum: 160000, step: 10000, subCourts: 4 },
  Tennis: { minimum: 120000, step: 10000, subCourts: 4 },
  Pickleball: { minimum: 100000, step: 5000, subCourts: 6 },
  "Bóng rổ": { minimum: 135000, step: 10000, subCourts: 4 },
};

export function makeCatalogSchedule(seedKey, sport) {
  const bytes = createHash("sha256").update(seedKey).digest();
  const profile = profiles[sport];
  const openMinute = 300 + 30 * (bytes[0] % 5);
  const closeMinute = 1350 + 30 * (bytes[1] % 4);
  const peakMinute = 990 + 30 * (bytes[2] % 4);
  const nightMinute = 1230 + 30 * (bytes[3] % 3);
  const pricePerHour = profile.minimum + profile.step * (bytes[4] % 20);
  const peakIncrease = profile.step * (4 + bytes[5] % 5);
  const nightIncrease = peakIncrease + profile.step * (1 + bytes[6] % 4);
  const weekendIncrease = profile.step * (1 + bytes[7] % 4);
  const subCourts = Array.from({ length: 2 + bytes[8] % (profile.subCourts - 1) }, (_, index) => `Sân ${index + 1}`);
  const priceRules = ["weekday", "weekend"].flatMap((dayType) => {
    const base = pricePerHour + (dayType === "weekend" ? weekendIncrease : 0);
    return [
      { label: "Giờ thường", dayType, startMinute: openMinute, endMinute: peakMinute, pricePerHour: base },
      { label: "Cao điểm", dayType, startMinute: peakMinute, endMinute: nightMinute, pricePerHour: base + peakIncrease },
      { label: "Giờ đêm", dayType, startMinute: nightMinute, endMinute: closeMinute, pricePerHour: base + nightIncrease },
    ];
  });
  return { openMinute, closeMinute, subCourts, pricePerHour, priceRules };
}

export function hasCatalogSchedule(court) {
  return court.directoryOnly && Number.isInteger(court.openMinute) && Number.isInteger(court.closeMinute) &&
    court.closeMinute > court.openMinute && court.pricePerHour > 0 && court.subCourts?.length > 0;
}

export function catalogSchedule(court) {
  const { openMinute, closeMinute, subCourts } = court;
  return { openMinute, closeMinute, subCourts, priceTable: buildCourtPriceTable(court) };
}
