import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { httpError } from "../lib/http.js";
import { vietnamNowParts } from "../lib/slots.js";

const geocodingUrl = "https://geocoding-api.open-meteo.com/v1/search";
const forecastUrl = "https://api.open-meteo.com/v1/forecast";
const ensembleUrl = "https://ensemble-api.open-meteo.com/v1/ensemble";
const forecastCache = new Map();
const cacheDuration = 10 * 60 * 1000;
const shortForecastDays = 16;
const totalForecastDays = 30;
const minimumEnsembleMembers = 16;
const measurableRainMm = 1;
const aliases = { hcm: "hochiminh", saigon: "hochiminh", playcu: "pleiku" };
const placeNames = {
  hochiminh: "Hồ Chí Minh",
  pleiku: "Pleiku",
  gialai: "Pleiku",
  khanhhoa: "Nha Trang",
  kiengiang: "Rạch Giá",
};

function placeKey(value = "") {
  const key = value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/đ/g, "d").replace(/[^a-z0-9 ]/g, " ").trim()
    .replace(/^(?:thanh pho|tp|tinh|thi xa|huyen|quan|phuong|xa)\s+/, "")
    .replace(/\s/g, "");
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
}

async function fetchWeather(url, params, signal) {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`, { signal });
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
  if (district && placeKey(district) && placeKey(district) !== cityKey) {
    const matches = await findPlaces(district, signal);
    const match = matches.find((place) => placeKey(place.admin1) === cityKey);
    if (match) return match;
  }

  const name = Object.hasOwn(placeNames, cityKey) ? placeNames[cityKey] : city;
  const matches = await findPlaces(name, signal);
  return matches.find((place) => placeKey(place.admin1) === cityKey) || matches[0];
}

function offsetDate(date, days) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

function addEnsembleDays(days, daily) {
  if (!Array.isArray(daily?.time)) return;
  const members = Object.keys(daily)
    .filter((key) => /^rain_sum(?:_member\d+)?$/.test(key))
    .map((key) => key.slice("rain_sum".length));

  daily.time.forEach((date, index) => {
    if (Object.hasOwn(days, date)) return;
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

async function loadForecast(city, district, today) {
  const signal = AbortSignal.timeout(8000);
  let place;
  let forecast;
  let ensemble;
  try {
    place = await resolvePlace(city, district, signal);
    if (place) {
      const coordinates = {
        latitude: place.latitude,
        longitude: place.longitude,
        timezone: "Asia/Ho_Chi_Minh",
      };
      [forecast, ensemble] = await Promise.all([
        fetchWeather(forecastUrl, {
          ...coordinates,
          forecast_days: shortForecastDays,
          daily: "weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max",
        }, signal),
        fetchWeather(ensembleUrl, {
          ...coordinates,
          models: "gfs05",
          start_date: offsetDate(today, shortForecastDays),
          end_date: offsetDate(today, totalForecastDays - 1),
          daily: "temperature_2m_min,temperature_2m_max,rain_sum,cloud_cover_mean",
        }, signal).catch(() => null),
      ]);
    }
  } catch {
    throw httpError(503, "Chưa tải được dự báo thời tiết.", "WEATHER_UNAVAILABLE");
  }
  if (!place) throw httpError(404, "Không tìm thấy địa điểm dự báo.", "WEATHER_LOCATION_NOT_FOUND");
  const daily = forecast?.daily;
  if (!Array.isArray(daily?.time) || !daily.time.length)
    throw httpError(503, "Chưa tải được dự báo thời tiết.", "WEATHER_UNAVAILABLE");

  const days = Object.fromEntries(daily.time.map((date, index) => [date, {
    code: daily.weather_code?.[index],
    min: daily.temperature_2m_min?.[index],
    max: daily.temperature_2m_max?.[index],
    rain: daily.precipitation_probability_max?.[index],
  }]).filter(([, day]) => Object.values(day).every(Number.isFinite)));
  addEnsembleDays(days, ensemble?.daily);
  return { location: place.name, days };
}

export const weatherRouter = Router();

weatherRouter.get("/", rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Chưa tải được dự báo thời tiết." },
}), async (req, res) => {
  const { city, district = "" } = req.query;
  if (typeof city !== "string" || !placeKey(city) || city.length > 80 ||
      typeof district !== "string" || district.length > 80) {
    throw httpError(400, "Địa điểm dự báo không hợp lệ.", "WEATHER_LOCATION_INVALID");
  }

  const { today } = vietnamNowParts();
  const key = `${today}:${placeKey(city)}:${placeKey(district)}`;
  let entry = forecastCache.get(key);
  if (!entry || entry.expires <= Date.now()) {
    if (forecastCache.size >= 128) forecastCache.delete(forecastCache.keys().next().value);
    entry = { expires: Date.now() + cacheDuration, forecast: loadForecast(city.trim(), district.trim(), today) };
    forecastCache.set(key, entry);
  }
  try {
    res.json(await entry.forecast);
  } catch (error) {
    if (forecastCache.get(key) === entry) forecastCache.delete(key);
    throw error;
  }
});
