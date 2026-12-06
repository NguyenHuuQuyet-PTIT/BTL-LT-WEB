import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { today } from "../lib/format";
import { provinceFromLocation } from "../lib/weather-location";
import { weatherProvinceFor } from "../../shared/weather-provinces.js";
import LocationPrompt from "./LocationPrompt";

const fallback = { context: null, setContext: () => {}, chooseProvince: () => {}, locationStatus: "unavailable", locationError: "", requestLocation: () => {}, requestDeviceLocation: () => {} };
const WeatherContext = createContext(fallback);
const reverseGeocodeUrl = "https://api.bigdatacloud.net/data/reverse-geocode-client";
let ipLookup;
const preferenceKey = "mandan-weather-province";
const refreshInterval = 5 * 60 * 1000;

function savedProvince() {
  try { return weatherProvinceFor(localStorage.getItem(preferenceKey))?.name || ""; }
  catch { return ""; }
}

async function locateByIp() {
  try {
    const response = await fetch("/api/weather/location", {
      signal: AbortSignal.timeout(3500), credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
    });
    if (response.ok && response.status !== 204) return await response.json();
  } catch { /* The user can select a province or request the device location. */ }
  return null;
}

export function WeatherProvider({ children }) {
  const [selection, setContext] = useState(() => ({ city: "", district: "", date: today(), courtId: "", courtName: "", sport: "" }));
  const [location, setLocation] = useState({ status: "locating", city: "", label: "", coordinates: null, source: "ip" });
  const [locationError, setLocationError] = useState("");
  const [manualCity, setManualCity] = useState(savedProvince);
  const [devicePending, setDevicePending] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const sequence = useRef(0);
  const lastIpAttempt = useRef(0);
  const rememberProvince = useCallback((city) => {
    setManualCity(city);
    try {
      if (city) localStorage.setItem(preferenceKey, city);
      else localStorage.removeItem(preferenceKey);
    } catch { /* The choice still applies to the open page. */ }
  }, []);
  const chooseProvince = useCallback((city) => {
    const province = weatherProvinceFor(city);
    if (!province) return;
    sequence.current++;
    setDevicePending(false);
    rememberProvince(province.name);
    setLocationError("");
    setContext((current) => ({ ...current, city: "", district: "" }));
  }, [rememberProvince]);
  const requestLocation = useCallback(async ({ silent = false } = {}) => {
    const attempt = ++sequence.current;
    lastIpAttempt.current = Date.now();
    setDevicePending(false);
    if (!silent) {
      setLocationError("");
      setLocation({ status: "locating", city: "", label: "", coordinates: null, source: "ip" });
    }
    ipLookup ??= locateByIp().finally(() => { ipLookup = undefined; });
    const city = provinceFromLocation(await ipLookup);
    if (attempt !== sequence.current) return;
    const next = { status: city ? "ready" : "unavailable", city, label: city, coordinates: null, source: "ip" };
    setLocation((previous) => previous.status === next.status && previous.source === "ip" && previous.city === city
      ? previous : next);
  }, []);
  const useIp = useCallback(() => {
    rememberProvince("");
    setContext((current) => ({ ...current, city: "", district: "" }));
    setDismissed(false);
    requestLocation();
  }, [rememberProvince, requestLocation]);
  const requestDeviceLocation = useCallback(() => {
    const attempt = ++sequence.current;
    const failed = (error) => {
      if (attempt !== sequence.current) return;
      setDevicePending(false);
      setLocationError(error?.code === 1 ? "Trình duyệt không được cấp quyền vị trí. Bạn có thể chọn thành phố ở mục Thời tiết." : "Chưa lấy được vị trí thiết bị. Bạn có thể chọn thành phố ở mục Thời tiết.");
      setLocation((previous) => previous.status === "ready" ? previous : { status: "unavailable", city: "", label: "", coordinates: null, source: "device" });
    };
    if (!navigator.geolocation?.getCurrentPosition) return failed();
    setLocationError("");
    setDevicePending(true);
    const found = async ({ coords }) => {
      if (attempt !== sequence.current) return;
      const latitude = Math.round(coords?.latitude * 100) / 100;
      const longitude = Math.round(coords?.longitude * 100) / 100;
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return failed();
      const coordinates = { latitude, longitude };
      const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), localityLanguage: "vi" });
      let place;
      try {
        const response = await fetch(`${reverseGeocodeUrl}?${params}`, { signal: AbortSignal.timeout(6000), credentials: "omit", referrerPolicy: "no-referrer" });
        if (response.ok) place = await response.json();
      } catch { /* The device coordinates still identify the forecast location. */ }
      if (attempt !== sequence.current) return;
      setDevicePending(false);
      rememberProvince("");
      setContext((current) => current.courtId ? current : { ...current, city: "", district: "" });
      const city = provinceFromLocation(place);
      setLocation({ status: "ready", city, label: city, coordinates, source: "device" });
    };
    try { navigator.geolocation.getCurrentPosition(found, failed, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }); }
    catch { failed(); }
  }, [rememberProvince]);
  useEffect(() => {
    if (!savedProvince()) requestLocation();
    return () => { sequence.current += 1; };
  }, [requestLocation]);
  useEffect(() => {
    if (manualCity || devicePending || location.source !== "ip") return undefined;
    const refresh = () => {
      if (document.visibilityState === "visible" && Date.now() - lastIpAttempt.current >= refreshInterval) requestLocation({ silent: true });
    };
    const onNetworkChange = () => requestLocation({ silent: true });
    const timer = window.setInterval(refresh, refreshInterval);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", onNetworkChange);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); window.removeEventListener("online", onNetworkChange); };
  }, [manualCity, devicePending, location.source, requestLocation]);
  const selectedCity = selection.city || manualCity;
  const context = useMemo(() => ({ ...selection,
    city: selectedCity || location.city,
    coordinates: !selectedCity && !selection.courtId ? location.coordinates : null,
    usingLocation: !selectedCity && !selection.courtId && location.status === "ready",
    hasLocation: location.status === "ready",
    locationLabel: location.label,
    locationSource: selection.city ? "selected" : manualCity ? "manual" : location.source,
  }), [selection, selectedCity, manualCity, location]);
  const locationStatus = devicePending ? "locating" : location.status;
  const value = useMemo(() => ({ context, setContext, chooseProvince, locationStatus, locationError, devicePending, requestLocation: useIp, requestDeviceLocation }), [context, chooseProvince, locationStatus, locationError, devicePending, useIp, requestDeviceLocation]);
  const showPrompt = !dismissed && !selectedCity && !selection.courtId && location.status === "unavailable";
  return <WeatherContext.Provider value={value}>{children}{showPrompt && <LocationPrompt
    loading={devicePending} error={locationError} onLocate={requestDeviceLocation}
    onDismiss={() => setDismissed(true)} onCity={chooseProvince} />}</WeatherContext.Provider>;
}

export function useWeatherContext() {
  return useContext(WeatherContext);
}
