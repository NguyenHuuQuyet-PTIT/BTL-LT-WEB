import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { today } from "../lib/format";
import { api } from "../lib/api";
import { nearestKnownCity } from "../lib/weather-location";

const fallback = { context: null, setContext: () => {}, locationStatus: "unavailable", requestLocation: () => {} };
const WeatherContext = createContext(fallback);

export function WeatherProvider({ children }) {
  const [selection, setContext] = useState(() => ({ city: "", district: "", date: today(), courtId: "", courtName: "", sport: "" }));
  const [location, setLocation] = useState({ status: "locating", city: "", label: "", coordinates: null });
  const sequence = useRef(0);
  const locationRef = useRef(location);
  locationRef.current = location;
  const requestLocation = useCallback(({ silent = false } = {}) => {
    const attempt = ++sequence.current;
    if (!navigator.geolocation) {
      setLocation({ status: "unavailable", city: "", label: "", coordinates: null });
      return;
    }
    if (!silent) setLocation((previous) => ({ ...previous, status: "locating" }));
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const coordinates = { latitude: Math.round(coords.latitude * 100) / 100, longitude: Math.round(coords.longitude * 100) / 100 };
      if (silent && coordinates.latitude === locationRef.current.coordinates?.latitude &&
          coordinates.longitude === locationRef.current.coordinates?.longitude) return;
      const query = new URLSearchParams({ ...coordinates, localityLanguage: "vi" });
      let city = "";
      let label = "";
      try {
        const [response, result] = await Promise.all([
          fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${query}`, { signal: AbortSignal.timeout(8000), referrerPolicy: "no-referrer" }),
          api("/courts/cities", { signal: AbortSignal.timeout(8000) }),
        ]);
        if (response.ok) {
          const place = await response.json();
          city = nearestKnownCity(place, result.cities);
          if (place.countryCode === "VN") {
            const parts = [place.locality, place.principalSubdivision]
              .filter((part) => typeof part === "string" && part.trim() && part.length <= 80)
              .map((part) => part.trim());
            label = [...new Set(parts)].join(", ");
          }
        }
      } catch { /* Weather still works at the approximate coordinates. */ }
      if (attempt === sequence.current) setLocation({ status: "ready", city, label, coordinates });
    }, (error) => {
      if (attempt === sequence.current && (!silent || error.code === 1)) setLocation({ status: error.code === 1 ? "denied" : "unavailable", city: "", label: "", coordinates: null });
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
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
    usingLocation: !selection.city && !selection.courtId && Boolean(location.coordinates),
    hasLocation: Boolean(location.coordinates),
    locationLabel: location.label,
  }), [selection, location]);
  const value = useMemo(() => ({ context, setContext, locationStatus: location.status, requestLocation }), [context, location.status, requestLocation]);
  return <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>;
}

export function useWeatherContext() {
  return useContext(WeatherContext);
}
