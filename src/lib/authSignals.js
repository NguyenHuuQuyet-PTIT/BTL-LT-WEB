export const AUTH_SIGNAL_KEY = "mandan-auth-change-v2";
const GOOGLE_LOGIN_KEY = "mandan-google-login-v2";

export function publishAuthChange() {
  try { localStorage.setItem(AUTH_SIGNAL_KEY, `${Date.now()}-${Math.random()}`); } catch { /* Other tabs can refresh their session. */ }
}

export function markGoogleLogin(fromGuest) {
  try { sessionStorage.setItem(GOOGLE_LOGIN_KEY, fromGuest ? "guest" : "account"); } catch { /* Login still works when storage is unavailable. */ }
}

export function consumeGoogleLogin() {
  try {
    const marker = sessionStorage.getItem(GOOGLE_LOGIN_KEY);
    sessionStorage.removeItem(GOOGLE_LOGIN_KEY);
    return marker;
  } catch { return null; }
}
