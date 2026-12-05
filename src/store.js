import { configureStore, createSlice } from "@reduxjs/toolkit";
import { api } from "./lib/api";
import { cartFingerprint } from "./lib/pendingCheckout";

const GUEST_CART_KEY = "mandan-guest-cart-v2";
const GUEST_TRANSFER_KEY = "mandan-guest-cart-transfer";
const CART_SIGNAL_KEY = "mandan-cart-change-v2";
const maxDrafts = 12;
const emptyCart = { court: null, date: "", items: [], checkout: null };
const emptyState = { ...emptyCart, groups: [], activeKey: "", scope: null, ready: false, syncError: "", writeFailed: false };

function cleanCart(value) {
  if (!value?.court || typeof value.court._id !== "string" || typeof value.date !== "string" || !Array.isArray(value.items)) return null;
  const items = value.items.filter((item) => item && typeof item.subCourt === "string" && item.subCourt.trim() &&
    Number.isInteger(item.startMinute) && Number.isFinite(Number(item.price)));
  items.sort((a, b) => a.subCourt.localeCompare(b.subCourt, "vi") || a.startMinute - b.startMinute);
  return items.length ? { court: value.court, date: value.date, items } : null;
}

function slotKey(item) {
  return JSON.stringify([item.subCourt, item.startMinute]);
}

function makeGroup(cart, checkout = null) {
  const key = checkout ? "hold:" + checkout.bookingCode : "draft:" + cart.court._id + "|" + cart.date;
  return { ...cart, checkout, key };
}

function readGroups(value, scope) {
  const groups = [];
  for (const entry of value?.groups ?? (value ? [value] : [])) {
    const cart = cleanCart(entry.cart ?? entry);
    if (!cart) continue;
    const checkout = scope && entry.checkout?.userId === scope && entry.checkout.fingerprint === cartFingerprint(cart) ? entry.checkout : null;
    groups.push(makeGroup(cart, checkout));
  }
  return groups;
}

function guestCart() {
  try { return { groups: readGroups(JSON.parse(sessionStorage.getItem(GUEST_CART_KEY) || "null")) }; }
  catch { return { groups: [] }; }
}

function readGuestTransfer() {
  try { return JSON.parse(sessionStorage.getItem(GUEST_TRANSFER_KEY) || "null"); }
  catch { return null; }
}

function setGuestTransfer(value) {
  try {
    if (value) sessionStorage.setItem(GUEST_TRANSFER_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(GUEST_TRANSFER_KEY);
  } catch { /* The transfer can still complete in this tab. */ }
}

function finishTransferredDraft(userId, transferId, fingerprint) {
  const transfer = readGuestTransfer();
  if (transfer?.userId !== userId || transfer.id !== transferId) return;
  const groups = transfer.groups.filter((group) => cartFingerprint(group) !== fingerprint);
  setGuestTransfer(groups.length ? { ...transfer, groups } : null);
}

function applyActive(state, key = state.activeKey) {
  const active = state.groups.find((group) => group.key === key) || state.groups[0];
  state.activeKey = active?.key || "";
  Object.assign(state, active ? { court: active.court, date: active.date, items: active.items, checkout: active.checkout } : emptyCart);
}

function addDraft(state, cart) {
  const group = makeGroup(cart);
  const index = state.groups.findIndex((entry) => entry.key === group.key);
  const previous = state.groups[index];
  if (previous) {
    const items = [...new Map([...previous.items, ...cart.items].map((item) => [slotKey(item), item])).values()];
    state.groups[index] = makeGroup(cleanCart({ ...cart, items }));
  } else state.groups.push(group);
  applyActive(state, group.key);
}

function removeGuestCart() {
  try { sessionStorage.removeItem(GUEST_CART_KEY); } catch { /* Storage may be unavailable. */ }
}
export { removeGuestCart };

try {
  localStorage.removeItem("san-nha-cart-v1");
  localStorage.removeItem("san-nha-pending-checkout-v1");
  sessionStorage.removeItem("san-nha-pending-checkout-v1");
} catch { /* Storage may be unavailable. */ }

const cartSlice = createSlice({
  name: "cart",
  initialState: emptyState,
  reducers: {
    addDraft: (state, { payload }) => addDraft(state, payload),
    chooseCartGroup: (state, action) => applyActive(state, action.payload),
    removeDraftSlot: (state, { payload }) => {
      const draft = state.groups.find((entry) => entry.key === payload.key && !entry.checkout);
      if (!draft) return;
      draft.items = draft.items.filter((item) => slotKey(item) !== slotKey(payload));
      if (!draft.items.length) state.groups = state.groups.filter((group) => group.key !== draft.key);
      applyActive(state);
    },
    dropGroup: (state, action) => {
      state.groups = state.groups.filter((group) => group.key !== action.payload);
      applyActive(state);
    },
    setCheckout: (state, { payload: checkout }) => {
      if (!checkout || state.scope !== checkout.userId) return;
      const draft = state.groups.find((group) => !group.checkout && cartFingerprint(group) === checkout.fingerprint);
      if (!draft) return;
      const held = makeGroup(draft, checkout);
      state.groups = state.groups.filter((group) => group.key !== draft.key && group.key !== held.key);
      state.groups.push(held);
      applyActive(state, held.key);
    },
    hydrateCart: (state, { payload }) => {
      state.groups = payload.groups;
      applyActive(state, payload.activeKey);
      state.scope = payload.scope;
      state.ready = true;
      state.syncError = payload.error;
      state.writeFailed = false;
    },
    suspendCart: () => ({ ...emptyState, groups: [] }),
    setSyncError: (state, action) => { state.syncError = action.payload.message; state.writeFailed = action.payload.writeFailed; },
  },
});

export const { chooseCartGroup, setCheckout } = cartSlice.actions;
export const store = configureStore({ reducer: { cart: cartSlice.reducer } });

let generation = 0;
const outboxes = new Map();

function saveGuest() {
  const { groups } = store.getState().cart;
  try {
    if (groups.length) sessionStorage.setItem(GUEST_CART_KEY, JSON.stringify({ groups }));
    else removeGuestCart();
  } catch { /* The guest cart remains available in this tab. */ }
}

function hydrate(scope, result, error = "", activeKey = "") {
  store.dispatch(cartSlice.actions.hydrateCart({ scope, groups: readGroups(result, scope), error, activeKey }));
}

export function suspendCartScope() {
  generation += 1;
  store.dispatch(cartSlice.actions.suspendCart());
}

export function publishCartChange() {
  try { localStorage.setItem(CART_SIGNAL_KEY, String(Date.now()) + "-" + Math.random()); } catch { /* Other tabs will refresh when opened. */ }
}

function paintError(userId, message, writeFailed) {
  if (store.getState().cart.scope === userId) store.dispatch(cartSlice.actions.setSyncError({ message, writeFailed }));
}

function drainOutbox(userId, outbox) {
  if (outbox.running) return outbox.running;
  outbox.running = (async () => {
    let rejected = null;
    while (outboxes.get(userId) === outbox && outbox.actions.length) {
      const operation = outbox.actions[0];
      try {
        await api(operation.path, { ...operation.request, portal: "customer", headers: { "X-Cart-User": userId } });
        operation.onSaved?.();
      } catch (error) {
        if (![400, 404].includes(error.status)) throw error;
        rejected = error;
      }
      outbox.actions.shift();
      publishCartChange();
    }
    paintError(userId, "", false);
    if (rejected) {
      refreshCartScope(userId, rejected.message);
      throw rejected;
    }
  })().catch((error) => {
    paintError(userId, error.message || "Không thể lưu giỏ hàng.", ![400, 404].includes(error.status));
    throw error;
  }).finally(() => {
    outbox.running = null;
    if (!outbox.actions.length && outboxes.get(userId) === outbox) outboxes.delete(userId);
  });
  return outbox.running;
}

function enqueue(userId, path, request, optimistic, onSaved) {
  if (userId === "guest") {
    saveGuest();
    return Promise.resolve();
  }
  const outbox = outboxes.get(userId) || { actions: [], running: null };
  outbox.actions.push({ path, request, optimistic, onSaved });
  outboxes.set(userId, outbox);
  return drainOutbox(userId, outbox);
}

function addRequest(cart) {
  return { method: "PUT", body: {
    courtId: cart.court._id, date: cart.date, merge: true,
    items: cart.items.map(({ subCourt, startMinute }) => ({ subCourt, startMinute })),
  } };
}

export const setCart = (input, onSaved) => (dispatch, getState) => {
  const cart = cleanCart(input);
  const state = getState().cart;
  if (!cart || !state.ready || !state.scope) return false;
  const drafts = state.groups.filter((group) => !group.checkout);
  const previous = drafts.find((group) => group.key === makeGroup(cart).key);
  const count = new Set([...(previous?.items ?? []), ...cart.items].map(slotKey)).size;
  if ((!previous && drafts.length >= maxDrafts) || count > 48) {
    dispatch(cartSlice.actions.setSyncError({ message: "Giỏ hỗ trợ tối đa 12 nhóm sân/ngày và 48 khung trong mỗi nhóm.", writeFailed: false }));
    return false;
  }
  const optimistic = cartSlice.actions.addDraft(cart);
  dispatch(optimistic);
  enqueue(state.scope, "/cart", addRequest(cart), optimistic, onSaved).catch(() => {});
  return true;
};

export const removeSlot = ({ subCourt, startMinute }) => (dispatch, getState) => {
  const state = getState().cart;
  if (!state.scope || !state.court || state.checkout) return;
  const optimistic = cartSlice.actions.removeDraftSlot({ key: state.activeKey, subCourt, startMinute });
  dispatch(optimistic);
  const params = new URLSearchParams({ courtId: state.court._id, date: state.date, subCourt, startMinute });
  enqueue(state.scope, "/cart?" + params, { method: "DELETE" }, optimistic).catch(() => {});
};

export const discardCheckout = (code) => cartSlice.actions.dropGroup("hold:" + code);
export const clearCart = () => (dispatch, getState) => dispatch(cartSlice.actions.dropGroup(getState().cart.activeKey));

export function currentGuestCart() {
  const state = store.getState().cart;
  return state.ready && state.scope === "guest" ? { groups: state.groups } : guestCart();
}

export async function activateCartScope(userId, { transferGuest = false, guest = null, preserveGuest = false } = {}) {
  const token = ++generation;
  const lastState = store.getState().cart;
  const activeKey = lastState.scope === userId ? lastState.activeKey : "";
  const selectedGuest = transferGuest ? readGroups(guest || guestCart()) : [];
  store.dispatch(cartSlice.actions.suspendCart());
  if (!userId) {
    setGuestTransfer(null);
    hydrate("guest", guestCart());
    return;
  }
  for (const otherUser of outboxes.keys()) if (otherUser !== userId) outboxes.delete(otherUser);
  let transfer = readGuestTransfer();
  if (transfer?.userId !== userId) {
    setGuestTransfer(null);
    transfer = null;
  }
  if (selectedGuest.length) {
    transfer = { userId, id: Date.now(), groups: [...readGroups(transfer), ...selectedGuest] };
    setGuestTransfer(transfer);
    removeGuestCart();
  }
  if (!transferGuest && !preserveGuest) removeGuestCart();
  function queueGuestTransfer() {
    if (!transfer) return;
    for (const cart of readGroups(transfer)) {
      store.dispatch(setCart(cart, () => finishTransferredDraft(userId, transfer.id, cartFingerprint(cart))));
    }
  }
  try {
    const outbox = outboxes.get(userId);
    if (outbox?.running) await outbox.running.catch(() => {});
    if (token !== generation) return;
    const result = await api("/cart", { portal: "customer", headers: { "X-Cart-User": userId } });
    if (token !== generation) return;
    hydrate(userId, result, "", activeKey);
    if (outbox?.actions.length) {
      outbox.actions.forEach(({ optimistic }) => store.dispatch(optimistic));
      drainOutbox(userId, outbox).catch(() => {});
    }
    if (!outbox?.actions.length) queueGuestTransfer();
  } catch (error) {
    if (token !== generation) return;
    if (error.status === 409) throw error;
    hydrate(userId, null, error.message || "Không thể tải giỏ hàng.");
    queueGuestTransfer();
  }
}

export async function flushCart(userId) {
  const state = store.getState().cart;
  if (!userId || state.scope !== userId || !state.ready) throw new Error("Tài khoản đã thay đổi. Vui lòng thử lại.");
  const outbox = outboxes.get(userId);
  if (outbox) await drainOutbox(userId, outbox);
  const current = store.getState().cart;
  if (current.scope !== userId || !current.ready) throw new Error("Tài khoản đã thay đổi. Vui lòng thử lại.");
}

export async function refreshCartScope(userId, error = "") {
  const state = store.getState().cart;
  if (!state.ready || state.scope !== userId || outboxes.get(userId)?.actions.length) return;
  const token = generation;
  try {
    const result = await api("/cart", { portal: "customer", headers: { "X-Cart-User": userId } });
    const current = store.getState().cart;
    if (token !== generation || current.scope !== userId || current.groups !== state.groups || outboxes.get(userId)?.actions.length) return;
    hydrate(userId, result, error, current.activeKey);
  } catch { /* Keep the current cart until a later refresh. */ }
}

window.addEventListener("storage", (event) => {
  const state = store.getState().cart;
  if (event.key === CART_SIGNAL_KEY && state.ready && state.scope && state.scope !== "guest") refreshCartScope(state.scope);
});
