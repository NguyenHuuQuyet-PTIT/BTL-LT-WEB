import { configureStore, createSlice } from "@reduxjs/toolkit";
import { api } from "./lib/api";
import { cartFingerprint } from "./lib/pendingCheckout";

const GUEST_CART_KEY = "mandan-guest-cart-v2";
const CART_SIGNAL_KEY = "mandan-cart-change-v2";
const emptyCart = { court: null, date: "", items: [] };
const emptyState = { ...emptyCart, checkout: null, scope: null, ready: false, syncError: "", writeFailed: false };

function sortItems(items) {
  return [...items].sort((a, b) => a.subCourt.localeCompare(b.subCourt, "vi") || a.startMinute - b.startMinute);
}

function cleanCart(value) {
  if (!value?.court || typeof value.court._id !== "string" || typeof value.date !== "string" || !Array.isArray(value.items)) return { ...emptyCart };
  const items = value.items.filter((item) => item && typeof item.subCourt === "string" && item.subCourt.trim() &&
    Number.isInteger(item.startMinute) && Number.isFinite(Number(item.price)));
  return items.length ? { court: value.court, date: value.date, items: sortItems(items) } : { ...emptyCart };
}

function guestCart() {
  try { return cleanCart(JSON.parse(sessionStorage.getItem(GUEST_CART_KEY) || "null")); }
  catch { return { ...emptyCart }; }
}

function removeGuestCart() {
  try { sessionStorage.removeItem(GUEST_CART_KEY); } catch { /* Storage may be unavailable. */ }
}
export { removeGuestCart };

// The old keys had no trustworthy account boundary; pending bookings can be restored from the server.
try {
  localStorage.removeItem("san-nha-cart-v1");
  localStorage.removeItem("san-nha-pending-checkout-v1");
  sessionStorage.removeItem("san-nha-pending-checkout-v1");
} catch { /* Storage may be unavailable. */ }

const cartSlice = createSlice({
  name: "cart",
  initialState: emptyState,
  reducers: {
    setCart: (state, action) => {
      const next = cleanCart(action.payload);
      const same = cartFingerprint(state) === cartFingerprint(next);
      return { ...state, ...next, checkout: same ? state.checkout : null, syncError: "", writeFailed: false };
    },
    removeSlot: (state, action) => {
      const target = action.payload;
      state.items = state.items.filter((item) => typeof target === "number"
        ? item.startMinute !== target
        : !(item.subCourt === target?.subCourt && item.startMinute === target?.startMinute));
      state.checkout = null;
      state.syncError = "";
      state.writeFailed = false;
      if (!state.items.length) { state.court = null; state.date = ""; }
    },
    clearCart: (state) => ({ ...state, ...emptyCart, checkout: null, syncError: "", writeFailed: false }),
    setCheckout: (state, action) => {
      const checkout = action.payload;
      state.checkout = checkout && state.scope === checkout.userId && cartFingerprint(state) === checkout.fingerprint ? checkout : null;
    },
    hydrateCart: (_state, action) => {
      const { scope, cart, checkout, error = "" } = action.payload;
      const clean = cleanCart(cart);
      return { ...clean, scope, ready: true, syncError: error, writeFailed: false,
        checkout: checkout && scope === checkout.userId && cartFingerprint(clean) === checkout.fingerprint ? checkout : null };
    },
    suspendCart: () => ({ ...emptyState }),
    setSyncError: (state, action) => { state.syncError = action.payload.message; state.writeFailed = action.payload.writeFailed; },
  },
});

export const { setCart, removeSlot, clearCart, setCheckout } = cartSlice.actions;
export const store = configureStore({ reducer: { cart: cartSlice.reducer } });

let generation = 0;
let muted = false;
let lastSignature = "";
const queues = new Map();
const queuedCounts = new Map();

function snapshot(state) {
  return { court: state.court, date: state.date, items: state.items };
}

function signature(state) {
  return `${state.scope || ""}|${JSON.stringify(snapshot(state))}`;
}

function hydrate(scope, cart, checkout = null, error = "") {
  muted = true;
  store.dispatch(cartSlice.actions.hydrateCart({ scope, cart, checkout, error }));
  lastSignature = signature(store.getState().cart);
  muted = false;
}

export function suspendCartScope() {
  generation += 1;
  muted = true;
  store.dispatch(cartSlice.actions.suspendCart());
  lastSignature = "";
  muted = false;
}

function publishCartChange() {
  try { localStorage.setItem(CART_SIGNAL_KEY, `${Date.now()}-${Math.random()}`); } catch { /* Other tabs will refresh when opened. */ }
}
export { publishCartChange };

function persistUserCart(userId, cart) {
  const previous = queues.get(userId) || Promise.resolve();
  queuedCounts.set(userId, (queuedCounts.get(userId) || 0) + 1);
  const next = previous.catch(() => {}).then(async () => {
    const headers = { "X-Cart-User": userId };
    if (!cart.court || !cart.items.length) await api("/cart", { method: "DELETE", portal: "customer", headers });
    else await api("/cart", { method: "PUT", portal: "customer", headers, body: {
      courtId: cart.court._id, date: cart.date,
      items: cart.items.map(({ subCourt, startMinute }) => ({ subCourt, startMinute })),
    } });
    if (store.getState().cart.scope === userId) store.dispatch(cartSlice.actions.setSyncError({ message: "", writeFailed: false }));
    publishCartChange();
  });
  queues.set(userId, next);
  next.catch((error) => {
    if (store.getState().cart.scope === userId) store.dispatch(cartSlice.actions.setSyncError({ message: error.message || "Không thể lưu giỏ hàng.", writeFailed: true }));
  }).finally(() => {
    queuedCounts.set(userId, Math.max(0, (queuedCounts.get(userId) || 1) - 1));
    if (queues.get(userId) === next) queues.delete(userId);
  });
  return next;
}

store.subscribe(() => {
  if (muted) return;
  const state = store.getState().cart;
  if (!state.ready || !state.scope) return;
  const nextSignature = signature(state);
  if (nextSignature === lastSignature) return;
  lastSignature = nextSignature;
  const current = snapshot(state);
  if (state.scope === "guest") {
    try {
      if (current.items.length) sessionStorage.setItem(GUEST_CART_KEY, JSON.stringify(current));
      else sessionStorage.removeItem(GUEST_CART_KEY);
    } catch { /* The guest cart remains available in this tab. */ }
  } else persistUserCart(state.scope, current);
});

export function currentGuestCart() {
  const state = store.getState().cart;
  return state.ready && state.scope === "guest" ? snapshot(state) : guestCart();
}

export async function activateCartScope(userId, { transferGuest = false, guest = null, preserveGuest = false } = {}) {
  const token = ++generation;
  const selectedGuest = transferGuest ? cleanCart(guest || guestCart()) : { ...emptyCart };
  muted = true;
  store.dispatch(cartSlice.actions.suspendCart());
  lastSignature = "";
  muted = false;
  if (!userId) {
    hydrate("guest", guestCart());
    return;
  }
  if (!transferGuest && !preserveGuest) removeGuestCart();
  try {
    if (queues.has(userId)) await queues.get(userId).catch(() => {});
    if (token !== generation) return;
    const result = await api("/cart", { portal: "customer", headers: { "X-Cart-User": userId } });
    if (token !== generation) return;
    if (transferGuest && selectedGuest.items.length && !result.checkout) {
      removeGuestCart();
      hydrate(userId, selectedGuest);
      await persistUserCart(userId, selectedGuest).catch(() => {});
    } else {
      const message = transferGuest && selectedGuest.items.length && result.checkout
        ? "Bạn đang có đơn giữ chỗ. Hãy xử lý đơn này rồi chọn lại khung giờ mới." : "";
      if (transferGuest) removeGuestCart();
      hydrate(userId, result.cart, result.checkout, message);
    }
  } catch (error) {
    if (token !== generation) return;
    if (error.status === 409) throw error;
    if (transferGuest) removeGuestCart();
    hydrate(userId, transferGuest ? selectedGuest : null, null, error.message || "Không thể tải giỏ hàng.");
  }
}

export async function flushCart(userId) {
  let state = store.getState().cart;
  if (!userId || state.scope !== userId || !state.ready) throw new Error("Tài khoản đã thay đổi. Vui lòng thử lại.");
  if ((state.writeFailed || (state.syncError && state.court && state.items.length)) && !queues.has(userId)) await persistUserCart(userId, snapshot(state));
  if (queues.has(userId)) await queues.get(userId);
  state = store.getState().cart;
  if (state.scope !== userId || !state.ready) throw new Error("Tài khoản đã thay đổi. Vui lòng thử lại.");
}

export async function refreshCartScope(userId) {
  const state = store.getState().cart;
  if (!state.ready || state.scope !== userId || state.writeFailed || queuedCounts.get(userId)) return;
  const token = generation;
  const before = signature(state);
  const checkoutCode = state.checkout?.bookingCode;
  try {
    const result = await api("/cart", { portal: "customer", headers: { "X-Cart-User": userId } });
    const current = store.getState().cart;
    if (token !== generation || current.scope !== userId || signature(current) !== before ||
      current.checkout?.bookingCode !== checkoutCode || queuedCounts.get(userId)) return;
    hydrate(userId, result.cart, result.checkout);
  } catch { /* Keep the current cart until a later refresh. */ }
}

window.addEventListener("storage", (event) => {
  const state = store.getState().cart;
  if (event.key === CART_SIGNAL_KEY && state.ready && state.scope && state.scope !== "guest") refreshCartScope(state.scope);
});
