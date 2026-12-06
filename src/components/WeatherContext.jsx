import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { today } from "../lib/format";
import { readCourtCities } from "../lib/court-catalog";
import { parseIpLocation } from "../lib/weather-location";
import LocationPrompt from "./LocationPrompt";

const fallback = { context: null, setContext: () => {}, locationStatus: "unavailable", locationError: "", requestLocation: () => {}, requestDeviceLocation: () => {} };
const WeatherContext = createContext(fallback);
const reverseGeocodeUrl = "https://api.bigdatacloud.net/data/reverse-geocode-client";
let ipLookup;

async function lookupIp(url, timeout) {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeout), credentials: "omit", referrerPolicy: "no-referrer",
    });
    if (response.ok && response.status !== 204) {
      const place = await response.json();
      if (parseIpLocation(place).status === "ready") return place;
    }
  } catch { /* The fallback can still resolve the area. */ }
  return null;
}

async function locateByIp() {
  return await lookupIp("/api/weather/location", 1500) || lookupIp(`${reverseGeocodeUrl}?localityLanguage=vi`, 2500);
}

export function WeatherProvider({ children }) {
  const [selection, setContext] = useState(() => ({ city: "", district: "", date: today(), courtId: "", courtName: "", sport: "" }));
  const [location, setLocation] = useState({ status: "locating", city: "", label: "", coordinates: null, source: "ip" });
  const [locationError, setLocationError] = useState("");
  const [dismissed, setDismissed] = useState(false);
  const sequence = useRef(0);
  const locationRef = useRef(location);
  locationRef.current = location;
  const requestLocation = useCallback(async ({ silent = false } = {}) => {
    const attempt = ++sequence.current;
    if (!silent) { setLocationError(""); setLocation((previous) => ({ ...previous, status: "locating", source: "ip" })); }
    ipLookup ??= locateByIp().finally(() => { ipLookup = undefined; });
    const place = await ipLookup;
    if (attempt !== sequence.current) return;
    const publish = (cities) => {
      if (attempt !== sequence.current) return;
      const next = { ...parseIpLocation(place, cities), source: "ip" };
      if (silent && next.status !== "ready" && locationRef.current.status === "ready") return;
      setLocation((previous) => previous.status === next.status && previous.source === next.source && previous.city === next.city && previous.label === next.label &&
        previous.coordinates?.latitude === next.coordinates?.latitude && previous.coordinates?.longitude === next.coordinates?.longitude
        ? previous : next);
    };
    if (!silent || !place) publish();
    // Resolve legacy catalog names after the location is available for weather.
    if (place) readCourtCities().then(publish).catch(() => { if (silent) publish(); });
  }, []);
  const requestDeviceLocation = useCallback(() => {
    const attempt = ++sequence.current;
    const failed = (error) => {
      if (attempt !== sequence.current) return;
      setLocationError(error?.code === 1 ? "Trình duyệt không được cấp quyền vị trí. Bạn có thể chọn thành phố ở mục Thời tiết." : "Chưa lấy được vị trí thiết bị. Bạn có thể chọn thành phố ở mục Thời tiết.");
      setLocation({ status: "unavailable", city: "", label: "", coordinates: null, source: "device" });
    };
    if (!navigator.geolocation?.getCurrentPosition) return failed();
    setLocationError("");
    setLocation((previous) => ({ ...previous, status: "locating", source: "device" }));
    const found = async ({ coords }) => {
      const latitude = Math.round(coords?.latitude * 100) / 100;
      const longitude = Math.round(coords?.longitude * 100) / 100;
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return failed();
      const coordinates = { latitude, longitude };
      const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), localityLanguage: "vi" });
      const [lookup, cities] = await Promise.allSettled([
        fetch(`${reverseGeocodeUrl}?${params}`, { signal: AbortSignal.timeout(8000), referrerPolicy: "no-referrer" })
          .then((response) => { if (!response.ok) throw new Error("Location unavailable"); return response.json(); }),
        readCourtCities(),
      ]);
      if (attempt !== sequence.current) return;
      const parsed = parseIpLocation({ ...(lookup.status === "fulfilled" ? lookup.value : {}), ...coordinates }, cities.status === "fulfilled" ? cities.value : []);
      setLocation({ ...parsed, status: "ready", coordinates, source: "device" });
    };
    try { navigator.geolocation.getCurrentPosition(found, failed, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }); }
    catch { failed(); }
  }, []);
  useEffect(() => {
    requestLocation();
    return () => { sequence.current += 1; };
  }, [requestLocation]);
  useEffect(() => {
    if (location.status !== "ready" || location.source !== "ip") return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") requestLocation({ silent: true });
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [location.status, location.source, requestLocation]);
  const context = useMemo(() => ({ ...selection,
    city: selection.city || location.city,
    coordinates: !selection.city && !selection.courtId ? location.coordinates : null,
    usingLocation: !selection.city && !selection.courtId && location.status === "ready",
    hasLocation: location.status === "ready",
    locationLabel: location.label,
    locationSource: location.source,
  }), [selection, location]);
  const value = useMemo(() => ({ context, setContext, locationStatus: location.status, locationError, requestLocation, requestDeviceLocation }), [context, location.status, locationError, requestLocation, requestDeviceLocation]);
  const showPrompt = !dismissed && !selection.city && !selection.courtId && (location.status === "unavailable" || (location.status === "locating" && location.source === "device"));
  return <WeatherContext.Provider value={value}>{children}{showPrompt && <LocationPrompt
    loading={location.status === "locating"} error={locationError} onLocate={requestDeviceLocation}
    onDismiss={() => setDismissed(true)} onCity={(city) => { if (city) setContext((current) => ({ ...current, city, district: "" })); }} />}</WeatherContext.Provider>;
}

export function useWeatherContext() {
  return useContext(WeatherContext);
}
