import { weatherProvinceFor } from "../../shared/weather-provinces.js";

export function provinceFromLocation(place) {
  if (place?.countryCode !== "VN") return "";
  const province = weatherProvinceFor(place.principalSubdivision) ?? weatherProvinceFor(place.city);
  return province?.name ?? "";
}
