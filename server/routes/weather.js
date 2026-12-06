import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { httpError } from "../lib/http.js";
import { validateDate, vietnamNowParts } from "../lib/slots.js";
import { weatherProvinceFor } from "../../shared/weather-provinces.js";

const geocodingUrl = "https://geocoding-api.open-meteo.com/v1/search";
const forecastUrl = "https://api.open-meteo.com/v1/forecast";
const ensembleUrl = "https://ensemble-api.open-meteo.com/v1/ensemble";
const cacheDuration = 10 * 60 * 1000;
const negativeCacheDuration = 2 * 60 * 1000;
const maxCacheEntries = 128;
const maxInFlightFetches = 15;
const shortForecastDays = 16;
const totalForecastDays = 30;
const minimumEnsembleMembers = 16;
const measurableRainMm = 1;
const validLocationChars = /^[\p{L}\p{N}\s.,'/-]+$/u;
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const aliases = { hcm: "hochiminh", saigon: "hochiminh", playcu: "pleiku" };
const placeNames = {
  hochiminh: "Hồ Chí Minh",
  pleiku: "Pleiku",
  gialai: "Pleiku",
  khanhhoa: "Nha Trang",
  kiengiang: "Rạch Giá",
};

function placeKey(value) {
  if (typeof value !== "string") return "";
  const key = value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/đ/g, "d").replace(/[^a-z0-9 ]/g, " ").trim()
    .replace(/^(?:thanh pho|tp|tinh|thi xa|huyen|quan|phuong|xa)\s+/, "")
    .replace(/\s/g, "");
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
}

async function fetchWeather(url, params, signal) {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`, { signal, redirect: "error" });
  if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
  return response.json();
}

async function findPlaces(name, signal) {
  const { results = [] } = await fetchWeather(geocodingUrl, {
    name, countryCode: "VN", language: "vi", count: "20",
  }, signal);
  const key = placeKey(name);
  return results.filter((place) => place.country_code === "VN" && placeKey(place.name) === key);
}

async function resolvePlace(city, district, signal) {
  const cityKey = placeKey(city);
  const province = weatherProvinceFor(city);
  if (district && placeKey(district) && placeKey(district) !== cityKey) {
    const matches = await findPlaces(district, signal);
    const match = matches.find((place) => placeKey(place.admin1) === cityKey ||
      (province && weatherProvinceFor(place.admin1)?.name === province.name));
    if (match) return match;
  }

  const isProvince = province && placeKey(province.name) === cityKey;
  const name = Object.hasOwn(placeNames, cityKey) ? placeNames[cityKey] : isProvince ? province.locality : city;
  const matches = await findPlaces(name, signal);
  return matches.find((place) => placeKey(place.admin1) === cityKey) || matches[0] ||
    (isProvince ? { name: province.locality, latitude: province.latitude, longitude: province.longitude } : undefined);
}

function offsetDate(date, days) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

function daylight(value) {
  return value === 0 || value === 1 ? { isDay: value === 1 } : {};
}

function addEnsembleDays(days, daily) {
  if (!Array.isArray(daily?.time)) return;
  const members = Object.keys(daily)
    .filter((key) => /^rain_sum(?:_member\d+)?$/.test(key))
    .map((key) => key.slice("rain_sum".length));

  daily.time.forEach((date, index) => {
    if (typeof date !== "string" || !isoDatePattern.test(date) || Object.hasOwn(days, date)) return;
    const samples = members.map((member) => ({
      min: daily[`temperature_2m_min${member}`]?.[index],
      max: daily[`temperature_2m_max${member}`]?.[index],
      rain: daily[`rain_sum${member}`]?.[index],
      cloud: daily[`cloud_cover_mean${member}`]?.[index],
    })).filter((sample) => Object.values(sample).every(Number.isFinite));
    if (samples.length < minimumEnsembleMembers) return;
    const average = (key) => samples.reduce((total, sample) => total + sample[key], 0) / samples.length;
    days[date] = {
      extended: true,
      min: average("min"),
      max: average("max"),
      rain: Math.round(samples.filter((sample) => sample.rain >= measurableRainMm).length / samples.length * 100),
      cloud: average("cloud"),
    };
  });
}

async function loadForecast(city, district, today, providedPlace) {
  const signal = AbortSignal.timeout(8000);
  let place;
  let forecast;
  let ensemble;
  try {
    place = providedPlace || await resolvePlace(city, district, signal);
  } catch {
    throw httpError(503, "Chưa tải được dự báo thời tiết.", "WEATHER_UNAVAILABLE");
  }
  if (!place) throw httpError(404, "Không tìm thấy địa điểm dự báo.", "WEATHER_LOCATION_NOT_FOUND");
  if (!Number.isFinite(place.latitude) || place.latitude < -90 || place.latitude > 90 ||
      !Number.isFinite(place.longitude) || place.longitude < -180 || place.longitude > 180) {
    throw httpError(503, "Chưa tải được dự báo thời tiết.", "WEATHER_UNAVAILABLE");
  }
  const coordinates = {
    latitude: place.latitude,
    longitude: place.longitude,
    timezone: "Asia/Ho_Chi_Minh",
  };
  try {
    [forecast, ensemble] = await Promise.all([
      fetchWeather(forecastUrl, {
        ...coordinates,
        forecast_days: shortForecastDays,
        daily: "weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max",
        hourly: "weather_code,temperature_2m,precipitation_probability,wind_speed_10m,is_day",
        current: "temperature_2m,weather_code,wind_speed_10m,is_day",
      }, signal),
      fetchWeather(ensembleUrl, {
        ...coordinates,
        models: "gfs05",
        start_date: offsetDate(today, shortForecastDays),
        end_date: offsetDate(today, totalForecastDays - 1),
        daily: "temperature_2m_min,temperature_2m_max,rain_sum,cloud_cover_mean",
      }, signal).catch(() => null),
    ]);
  } catch {
    throw httpError(503, "Chưa tải được dự báo thời tiết.", "WEATHER_UNAVAILABLE");
  }
  const daily = forecast?.daily;
  if (!Array.isArray(daily?.time) || !daily.time.length)
    throw httpError(503, "Chưa tải được dự báo thời tiết.", "WEATHER_UNAVAILABLE");

  const days = Object.create(null);
  daily.time.forEach((date, index) => {
    if (typeof date !== "string" || !isoDatePattern.test(date)) return;
    const day = {
      code: daily.weather_code?.[index],
      min: daily.temperature_2m_min?.[index],
      max: daily.temperature_2m_max?.[index],
      rain: daily.precipitation_probability_max?.[index],
    };
    if (Object.values(day).every(Number.isFinite)) days[date] = day;
  });
  addEnsembleDays(days, ensemble?.daily);
  const hourly = forecast?.hourly;
  const hours = Array.isArray(hourly?.time) ? hourly.time.slice(0, shortForecastDays * 24).flatMap((time, index) => {
    if (typeof time !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00$/.test(time)) return [];
    const code = hourly.weather_code?.[index];
    const temperature = hourly.temperature_2m?.[index];
    const rain = hourly.precipitation_probability?.[index];
    const wind = hourly.wind_speed_10m?.[index];
    if (![code, temperature, rain].every(Number.isFinite) || rain < 0 || rain > 100) return [];
    return [{ time, code, temperature, rain, wind: Number.isFinite(wind) ? wind : null, ...daylight(hourly.is_day?.[index]) }];
  }) : [];
  const reading = forecast?.current;
  const current = typeof reading?.time === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(reading.time)
    && Number.isFinite(reading.temperature_2m) && Number.isFinite(reading.weather_code)
    ? { time: reading.time, temperature: reading.temperature_2m, code: reading.weather_code,
        wind: Number.isFinite(reading.wind_speed_10m) ? reading.wind_speed_10m : null, ...daylight(reading.is_day) }
    : null;
  return { location: place.name, days, hours, current, updatedAt: new Date().toISOString() };
}

// Fetch directly from the provider; the assistant must not trust weather supplied by a client.
export async function forecastForAssistant(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const city = typeof input.city === "string" ? input.city.trim() : "";
  const district = typeof input.district === "string" ? input.district.trim() : "";
  if (city.length > 80 || district.length > 80 || (city && !validLocationChars.test(city)) ||
      (district && !validLocationChars.test(district))) return null;
  const coords = input.coordinates;
  let place;
  if (coords && typeof coords === "object" && typeof coords.latitude === "number" && Number.isFinite(coords.latitude) &&
      coords.latitude >= -90 && coords.latitude <= 90 && typeof coords.longitude === "number" && Number.isFinite(coords.longitude) &&
      coords.longitude >= -180 && coords.longitude <= 180) {
    place = { name: "Vị trí gần bạn", latitude: Math.round(coords.latitude * 100) / 100, longitude: Math.round(coords.longitude * 100) / 100 };
  }
  if (!place && !city) return null;
  const { today } = vietnamNowParts();
  const date = typeof input.date === "string" && isoDatePattern.test(input.date) ? input.date : today;
  try { validateDate(date); } catch { return null; }
  const nextMidnight = `${offsetDate(date, 1)}T00:00`;
  const forecast = await loadForecast(city, district, today, place);
  return { location: forecast.location, date, timeZone: "Asia/Ho_Chi_Minh",
    units: { temperature: "°C", rain: "%", wind: "km/h" }, current: forecast.current,
    day: forecast.days[date] || null, hours: forecast.hours.filter((hour) => hour.time.startsWith(`${date}T`) || hour.time === nextMidnight).slice(0, 25),
    updatedAt: forecast.updatedAt };
}

export function createWeatherRouter() {
  const router = Router();
  const forecastCache = new Map();
  let inFlight = 0;

  router.get("/location", (req, res) => {
    res.set("Cache-Control", "private, no-store");
    if (req.get("Sec-Fetch-Site") === "cross-site") throw httpError(403, "Yêu cầu không hợp lệ.");
    if (process.env.VERCEL !== "1" || req.get("x-vercel-ip-country") !== "VN") return res.status(204).end();

    let city = "";
    try { city = decodeURIComponent(req.get("x-vercel-ip-city") || "").trim(); }
    catch { /* Coordinates may still be available. */ }
    if (city.length > 80 || !validLocationChars.test(city)) city = "";

    const latitude = Number(req.get("x-vercel-ip-latitude")?.trim() || NaN);
    const longitude = Number(req.get("x-vercel-ip-longitude")?.trim() || NaN);
    const hasCoordinates = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
      Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 && (latitude !== 0 || longitude !== 0);
    if (!hasCoordinates && !weatherProvinceFor(city)) return res.status(204).end();

    return res.json({
      countryCode: "VN",
      city,
      ...(hasCoordinates ? { latitude: Math.round(latitude * 100) / 100, longitude: Math.round(longitude * 100) / 100 } : {}),
    });
  });

  router.post("/nearby", rateLimit({
    windowMs: 60_000, limit: 15, standardHeaders: "draft-8", legacyHeaders: false,
    message: { message: "Chưa tải được dự báo thời tiết." },
  }), async (req, res) => {
    const { latitude, longitude } = req.body || {};
    if (typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw httpError(400, "Vị trí không hợp lệ.", "WEATHER_LOCATION_INVALID");
    }
    if (inFlight >= maxInFlightFetches) throw httpError(503, "Chưa tải được dự báo thời tiết.", "WEATHER_UNAVAILABLE");
    inFlight += 1;
    try {
      const place = { name: "Vị trí gần bạn", latitude: Math.round(latitude * 100) / 100, longitude: Math.round(longitude * 100) / 100 };
      const data = await loadForecast("", "", vietnamNowParts().today, place);
      res.set("Cache-Control", "no-store").json(data);
    } finally {
      inFlight -= 1;
    }
  });

  router.get("/", rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Chưa tải được dự báo thời tiết." },
  }), async (req, res) => {
    if (req.get("Sec-Fetch-Site") === "cross-site") {
      throw httpError(403, "Yêu cầu không hợp lệ.");
    }
    const { city, district = "" } = req.query;
    const trimmedCity = typeof city === "string" ? city.trim() : "";
    const trimmedDistrict = typeof district === "string" ? district.trim() : "";
    if (!trimmedCity || city.length > 80 || !validLocationChars.test(trimmedCity) || !placeKey(trimmedCity) ||
        typeof district !== "string" || district.length > 80 ||
        (trimmedDistrict && !validLocationChars.test(trimmedDistrict))) {
      throw httpError(400, "Địa điểm dự báo không hợp lệ.", "WEATHER_LOCATION_INVALID");
    }

    const { today } = vietnamNowParts();
    const key = `${today}:${placeKey(trimmedCity)}:${placeKey(trimmedDistrict)}`;
    const now = Date.now();
    let entry = forecastCache.get(key);
    if (!entry || entry.expires <= now) {
      for (const [cachedKey, cached] of forecastCache) {
        if (cached.expires <= now) forecastCache.delete(cachedKey);
      }
      if (forecastCache.size >= maxCacheEntries) {
        forecastCache.delete(forecastCache.keys().next().value);
      }
      if (inFlight >= maxInFlightFetches) {
        throw httpError(503, "Chưa tải được dự báo thời tiết.", "WEATHER_UNAVAILABLE");
      }
      inFlight += 1;
      const promise = loadForecast(trimmedCity, trimmedDistrict, today).finally(() => {
        inFlight -= 1;
      });
      entry = { expires: now + cacheDuration, forecast: promise };
      forecastCache.set(key, entry);
    }
    if (entry.notFound) {
      throw httpError(404, "Không tìm thấy địa điểm dự báo.", "WEATHER_LOCATION_NOT_FOUND");
    }
    try {
      const data = await entry.forecast;
      res.set("Cache-Control", "private, max-age=300");
      res.json(data);
    } catch (error) {
      if (forecastCache.get(key) === entry) {
        if (error?.code === "WEATHER_LOCATION_NOT_FOUND") {
          forecastCache.set(key, { expires: Date.now() + negativeCacheDuration, notFound: true });
        } else {
          forecastCache.delete(key);
        }
      }
      throw error;
    }
  });

  return router;
}

export const weatherRouter = createWeatherRouter();
