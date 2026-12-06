import { weatherAreaKey, weatherProvinceFor } from "../../shared/weather-provinces.js";

function cityKey(value) {
  const key = weatherAreaKey(value);
  return ["saigon", "hcm", "tphcm"].includes(key) ? "hochiminh" : key;
}

function locationNames(location) {
  const administrative = Array.isArray(location.localityInfo?.administrative) ? location.localityInfo.administrative : [];
  return [location.principalSubdivision, location.city, ...administrative.map((item) => item?.name)];
}

export function nearestKnownCity(location, cities) {
  if (location?.countryCode !== "VN" || !Array.isArray(cities)) return "";
  const candidates = locationNames(location).map(cityKey).filter(Boolean);
  return cities.find((city) => candidates.includes(cityKey(city))) || "";
}

export function parseIpLocation(place, cities) {
  const unavailable = { status: "unavailable", city: "", label: "", coordinates: null };
  if (place?.countryCode !== "VN") return unavailable;
  const province = locationNames(place).map(weatherProvinceFor).find(Boolean);
  const city = nearestKnownCity(place, cities) || province?.name || "";
  const validCoordinates = Number.isFinite(place.latitude) && place.latitude >= -90 && place.latitude <= 90 &&
    Number.isFinite(place.longitude) && place.longitude >= -180 && place.longitude <= 180 &&
    (place.latitude !== 0 || place.longitude !== 0);
  const coordinates = validCoordinates ? {
    latitude: Math.round(place.latitude * 100) / 100,
    longitude: Math.round(place.longitude * 100) / 100,
  } : null;
  if (!city && !coordinates) return unavailable;
  const labels = [place.city, place.principalSubdivision]
    .filter((value) => typeof value === "string" && value.trim() && value.length <= 80)
    .map((value) => value.trim());
  const seen = new Set();
  const label = labels.filter((value) => {
    const key = cityKey(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(", ");
  return { status: "ready", city, label, coordinates };
}
