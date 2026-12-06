import { api } from "./api";

export function fetchWeather({ city, district, coordinates }, signal) {
  if (coordinates) return api("/weather/nearby", { method: "POST", body: coordinates, signal });
  const query = new URLSearchParams({ city, district: district || "" });
  return api(`/weather?${query}`, { signal });
}
