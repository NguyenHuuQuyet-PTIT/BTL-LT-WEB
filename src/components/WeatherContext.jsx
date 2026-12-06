import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { today } from "../lib/format";
import { api } from "../lib/api";
import { parseIpLocation } from "../lib/weather-location";

const fallback = { context: null, setContext: () => {}, locationStatus: "unavailable", requestLocation: () => {} };
const WeatherContext = createContext(fallback);

export function WeatherProvider({ children }) {
  const [selection, setContext] = useState(() => ({ city: "", district: "", date: today(), courtId: "", courtName: "", sport: "" }));
  const [location, setLocation] = useState({ status: "locating", city: "", label: "", coordinates: null });
  const sequence = useRef(0);
  const locationRef = useRef(location);
  locationRef.current = location;
  const requestLocation = useCallback(async ({ silent = false } = {}) => {
    const attempt = ++sequence.current;
    if (!silent) setLocation((previous) => ({ ...previous, status: "locating" }));
    const [lookup, cities] = await Promise.allSettled([
      fetch("https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=vi", {
        signal: AbortSignal.timeout(8000), referrerPolicy: "no-referrer",
      }).then((response) => {
        if (!response.ok) throw new Error("IP location unavailable");
        return response.json();
      }),
      api("/courts/cities", { signal: AbortSignal.timeout(8000) }),
    ]);
    if (attempt !== sequence.current) return;
    const next = parseIpLocation(lookup.status === "fulfilled" ? lookup.value : null,
      cities.status === "fulfilled" ? cities.value?.cities : []);
    if (silent && next.status !== "ready" && locationRef.current.status === "ready") return;
    setLocation((previous) => previous.status === next.status && previous.city === next.city && previous.label === next.label &&
      previous.coordinates?.latitude === next.coordinates?.latitude && previous.coordinates?.longitude === next.coordinates?.longitude
      ? previous : next);
  }, []);
  useEffect(() => {
    requestLocation();
    return () => { sequence.current += 1; };
  }, [requestLocation]);
  useEffect(() => {
    if (location.status !== "ready") return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") requestLocation({ silent: true });
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [location.status, requestLocation]);
  const context = useMemo(() => ({ ...selection,
    city: selection.city || location.city,
    coordinates: !selection.city && !selection.courtId ? location.coordinates : null,
    usingLocation: !selection.city && !selection.courtId && location.status === "ready",
    hasLocation: location.status === "ready",
    locationLabel: location.label,
  }), [selection, location]);
  const value = useMemo(() => ({ context, setContext, locationStatus: location.status, requestLocation }), [context, location.status, requestLocation]);
  return <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>;
}

export function useWeatherContext() {
  return useContext(WeatherContext);
}
