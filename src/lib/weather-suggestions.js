import { isFutureSlot } from "./format.js";

function endHourKey(date, endMinute) {
  const end = new Date(`${date}T00:00:00Z`);
  end.setUTCMinutes(Math.ceil(endMinute / 60) * 60);
  return end.toISOString().slice(0, 13) + ":00";
}

export function assessWeatherSlots({ date, hours, slots }) {
  const byHour = new Map((hours ?? []).filter((hour) => typeof hour?.time === "string").map((hour) => [hour.time, hour]));
  return slots.map((slot) => {
    const samples = [];
    for (let endMinute = slot.startMinute + 30; endMinute <= slot.endMinute; endMinute += 30) {
      samples.push(byHour.get(endHourKey(date, endMinute)));
    }
    if (!samples.length || samples.some((sample) => !sample || !Number.isFinite(sample.rain) || !Number.isFinite(sample.temperature) || !Number.isFinite(sample.code))) {
      return { ...slot, weatherStatus: "missing" };
    }
    const rain = Math.max(...samples.map((sample) => sample.rain));
    const temperature = Math.max(...samples.map((sample) => sample.temperature));
    const wind = samples.every((sample) => Number.isFinite(sample.wind)) ? Math.max(...samples.map((sample) => sample.wind)) : null;
    const unfavorable = rain >= 60 || temperature >= 35 || (wind !== null && wind >= 35)
      || samples.some((sample) => sample.code >= 95 || [65, 67, 82].includes(sample.code));
    return { ...slot, rain, temperature, score: rain * 2 + Math.abs(temperature - 26) + (wind || 0) * 0.2,
      weatherStatus: unfavorable ? "unfavorable" : "favorable" };
  });
}

export function recommendWeatherSlots({ date, hours, matrix, now = new Date(), durationMinutes = 60, minimumStart }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !Array.isArray(hours) || !hours.length || ![30, 60].includes(durationMinutes)) return { status: "missing", options: [] };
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
  const slots = candidates.filter(({ startMinute }) => Number.isInteger(startMinute)
    && (minimumStart === undefined ? isFutureSlot(date, startMinute, now) : startMinute >= minimumStart))
    .map((candidate) => ({ ...candidate, endMinute: candidate.startMinute + durationMinutes }));
  const assessed = assessWeatherSlots({ date, hours, slots });
  const missingForecast = assessed.some(({ weatherStatus }) => weatherStatus === "missing");
  const withForecast = assessed.some(({ weatherStatus }) => weatherStatus !== "missing");
  const options = assessed.filter(({ weatherStatus }) => weatherStatus === "favorable")
    .map(({ startMinute, subCourt, rain, temperature, score }) => ({ startMinute, subCourt, rain, temperature, score }));
  options.sort((a, b) => a.score - b.score || a.startMinute - b.startMinute);
  const best = [];
  for (const option of options) {
    if (best.every((other) => Math.abs(other.startMinute - option.startMinute) >= 60)) best.push(option);
    if (best.length === 3) break;
  }
  best.sort((a, b) => a.startMinute - b.startMinute);
  return { status: best.length ? "ok" : withForecast ? "unfavorable" : missingForecast ? "missing" : "no-availability", options: best, missingForecast };
}
