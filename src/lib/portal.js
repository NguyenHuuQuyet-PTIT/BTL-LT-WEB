export const APP_PORTAL = __APP_PORTAL__;

export function portalForPath() {
  return APP_PORTAL;
}

export function portalUrl(portal, path = "/") {
  const configured = portal === "management"
    ? import.meta.env.VITE_MANAGEMENT_ORIGIN
    : import.meta.env.VITE_CUSTOMER_ORIGIN;
  const fallback = import.meta.env.DEV
    ? portal === "management" ? "http://localhost:5175" : "http://127.0.0.1:5173"
    : "";
  try {
    const origin = new URL(configured || fallback);
    if (!/^https?:$/.test(origin.protocol) || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) return "";
    if (import.meta.env.PROD && origin.protocol !== "https:") return "";
    return new URL(path, origin.origin).href;
  } catch {
    return "";
  }
}
