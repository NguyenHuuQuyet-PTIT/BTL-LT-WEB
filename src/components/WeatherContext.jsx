import { createContext, useContext, useMemo, useState } from "react";
import { today } from "../lib/format";

const fallback = { context: null, setContext: () => {} };
const WeatherContext = createContext(fallback);

export function WeatherProvider({ children }) {
  const [context, setContext] = useState(() => ({ city: "", district: "", date: today(), courtId: "", courtName: "" }));
  const value = useMemo(() => ({ context, setContext }), [context]);
  return <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>;
}

export function useWeatherContext() {
  return useContext(WeatherContext);
}
