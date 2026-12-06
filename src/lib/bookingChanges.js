export const BOOKING_CHANGE_EVENT = "mandan:booking-change";
export const BOOKING_CHANGE_STORAGE_KEY = "mandan:booking-change";

export function notifyBookingChange() {
  window.dispatchEvent(new Event(BOOKING_CHANGE_EVENT));
  try {
    // Only a change marker is shared; booking and account details stay on the server.
    window.localStorage.setItem(
      BOOKING_CHANGE_STORAGE_KEY,
      `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
  } catch {
    // Focus and periodic refresh still work when local storage is unavailable.
  }
}
