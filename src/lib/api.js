import { portalForPath } from "./portal";
import { notifyBookingChange } from "./bookingChanges";

export async function api(path, { body, portal = portalForPath(window.location.pathname), ...options } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      credentials: "include",
      ...options,
      headers: {
        "X-SanNha-Portal": portal,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error("Không thể kết nối máy chủ. Vui lòng thử lại.");
  }
  const bookingChanged = path !== "/bookings/quote" && (/^(?:\/bookings|\/(?:admin|owner)\/bookings)(?:\/|\?|$)/.test(path)
    || /^\/tournaments\/manage\/[^/]+\/(?:publish|cancel|matches\/[^/]+\/schedule)$/.test(path)
    || /^\/management\/assistant\/proposals\/[^/]+\/confirm$/.test(path))
    && !["GET", "HEAD", "OPTIONS"].includes(String(options.method || "GET").toUpperCase());
  if (response.status === 204) {
    if (bookingChanged) notifyBookingChange();
    return null;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      data.message || "Không thể xử lý yêu cầu. Vui lòng thử lại.",
    );
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  if (bookingChanged) notifyBookingChange();
  return data;
}
