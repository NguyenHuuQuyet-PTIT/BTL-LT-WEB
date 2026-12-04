function cityKey(value) {
  if (typeof value !== "string") return "";
  let key = value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d")
    .replace(/[^a-z0-9 ]/g, " ").trim()
    .replace(/^(?:thanh pho|tp|tinh)\s+/, "").replace(/\s+city$/, "").replace(/\s+/g, "");
  if (key === "saigon" || key === "hcm") key = "hochiminh";
  return key;
}

export function nearestKnownCity(location, cities) {
  if (location?.countryCode !== "VN" || !Array.isArray(cities)) return "";
  const administrative = Array.isArray(location.localityInfo?.administrative) ? location.localityInfo.administrative : [];
  const candidates = [location.principalSubdivision, location.city, ...administrative.map((item) => item?.name)]
    .map(cityKey).filter(Boolean);
  return cities.find((city) => candidates.includes(cityKey(city))) || "";
}
