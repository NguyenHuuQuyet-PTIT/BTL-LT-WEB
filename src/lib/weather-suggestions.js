import { isFutureSlot } from "./format.js";

function endHourKey(date, endMinute) {
  const end = new Date(`${date}T00:00:00Z`);
  end.setUTCMinutes(Math.ceil(endMinute / 60) * 60);
  return end.toISOString().slice(0, 13) + ":00";
}

export function recommendWeatherSlots({ date, hours, matrix, now = new Date(), durationMinutes = 60, minimumStart }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !Array.isArray(hours) || !hours.length || ![30, 60].includes(durationMinutes)) return { status: "missing", options: [] };
  const byHour = new Map(hours.filter((hour) => hour && typeof hour.time === "string").map((hour) => [hour.time, hour]));
  let candidates;
  if (Array.isArray(matrix)) {
    candidates = matrix.flatMap((row) => {
      const slots = new Set((row.slots || []).filter((slot) => slot.available === true).map((slot) => slot.startMinute));
      return [...slots].filter((minute) => durationMinutes === 30 || slots.has(minute + 30)).map((startMinute) => ({ startMinute, subCourt: row.subCourt }));
    });
    if (!candidates.length) return { status: "no-availability", options: [] };
  } else {
    candidates = Array.from({ length: 16 }, (_, index) => ({ startMinute: (6 + index) * 60 }));
  }
  let withForecast = 0;
  let missingForecast = false;
  const options = candidates.flatMap((candidate) => {
    if (!Number.isInteger(candidate.startMinute)) return [];
    if (minimumStart === undefined ? !isFutureSlot(date, candidate.startMinute, now) : candidate.startMinute < minimumStart) return [];
    const samples = Array.from({ length: durationMinutes / 30 }, (_, index) => byHour.get(endHourKey(date, candidate.startMinute + (index + 1) * 30)));
    if (samples.some((sample) => !sample || !Number.isFinite(sample.rain) || !Number.isFinite(sample.temperature) || !Number.isFinite(sample.code))) {
      missingForecast = true;
      return [];
    }
    withForecast++;
    const rain = Math.max(...samples.map((sample) => sample.rain));
    const temperature = Math.max(...samples.map((sample) => sample.temperature));
    const wind = samples.every((sample) => Number.isFinite(sample.wind)) ? Math.max(...samples.map((sample) => sample.wind)) : null;
    if (rain >= 60 || temperature >= 35 || (wind !== null && wind >= 35) || samples.some((sample) => sample.code >= 95 || [65, 67, 82].includes(sample.code))) return [];
    return [{ ...candidate, rain, temperature, score: rain * 2 + Math.abs(temperature - 26) + (wind || 0) * 0.2 }];
  });
  options.sort((a, b) => a.score - b.score || a.startMinute - b.startMinute);
  const best = [];
  for (const option of options) {
    if (best.every((other) => Math.abs(other.startMinute - option.startMinute) >= 60)) best.push(option);
    if (best.length === 3) break;
  }
  best.sort((a, b) => a.startMinute - b.startMinute);
  return { status: best.length ? "ok" : withForecast ? "unfavorable" : missingForecast ? "missing" : "no-availability", options: best, missingForecast };
}
