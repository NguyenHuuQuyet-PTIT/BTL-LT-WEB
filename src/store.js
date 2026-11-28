import { configureStore, createSlice } from "@reduxjs/toolkit";

const emptyCart = { court: null, date: "", items: [] };
let initialState = emptyCart;

function sortItems(items) {
  return [...items].sort(
    (a, b) =>
      a.subCourt.localeCompare(b.subCourt, "vi") ||
      a.startMinute - b.startMinute,
  );
}

try {
  const saved = JSON.parse(localStorage.getItem("san-nha-cart-v1") || "null");
  if (
    saved &&
    typeof saved.date === "string" &&
    saved.court &&
    typeof saved.court._id === "string"
  ) {
    if (Array.isArray(saved.items)) {
      const cleanItems = saved.items.filter(
        (item) =>
          item &&
          typeof item.subCourt === "string" &&
          item.subCourt.trim() &&
          Number.isInteger(item.startMinute) &&
          Number.isFinite(Number(item.price)),
      );
      if (cleanItems.length) {
        initialState = {
          court: saved.court,
          date: saved.date,
          items: sortItems(cleanItems),
        };
      }
    } else if (Array.isArray(saved.starts)) {
      const defaultSub = saved.court.subCourts?.[0] || "Sân 1";
      const fallbackPrice = Math.round((saved.court.pricePerHour || 0) / 2);
      const cleanItems = saved.starts
        .filter(Number.isInteger)
        .map((startMinute) => ({
          subCourt: defaultSub,
          startMinute,
          price: fallbackPrice,
        }));
      if (cleanItems.length) {
        initialState = {
          court: saved.court,
          date: saved.date,
          items: sortItems(cleanItems),
        };
      }
    }
  }
} catch {
  /* A damaged or unavailable local storage starts with an empty cart. */
}

const cart = createSlice({
  name: "cart",
  initialState,
  reducers: {
    setCart: (_state, action) => {
      const payload = action.payload || {};
      return {
        court: payload.court || null,
        date: payload.date || "",
        items: Array.isArray(payload.items) ? sortItems(payload.items) : [],
      };
    },
    removeSlot: (state, action) => {
      const target = action.payload;
      if (typeof target === "number") {
        state.items = state.items.filter((item) => item.startMinute !== target);
      } else if (target && typeof target === "object") {
        state.items = state.items.filter(
          (item) =>
            !(
              item.subCourt === target.subCourt &&
              item.startMinute === target.startMinute
            ),
        );
      }
      if (!state.items.length) {
        state.court = null;
        state.date = "";
      }
    },
    clearCart: () => emptyCart,
  },
});
export const { setCart, removeSlot, clearCart } = cart.actions;
export const store = configureStore({ reducer: { cart: cart.reducer } });
store.subscribe(() => {
  try {
    const serialized = JSON.stringify(store.getState().cart);
    if (localStorage.getItem("san-nha-cart-v1") !== serialized)
      localStorage.setItem("san-nha-cart-v1", serialized);
  } catch {
    /* The cart still works for the current session. */
  }
});

window.addEventListener("storage", (event) => {
  if (event.key !== "san-nha-cart-v1") return;
  try {
    const saved = JSON.parse(event.newValue || "null");
    if (!saved?.court || !Array.isArray(saved.items) || !saved.items.length) {
      if (store.getState().cart.items.length) store.dispatch(clearCart());
      return;
    }
    if (
      typeof saved.court._id === "string" &&
      typeof saved.date === "string" &&
      saved.items.every((item) => item && typeof item.subCourt === "string" &&
        Number.isInteger(item.startMinute) && Number.isFinite(Number(item.price))) &&
      JSON.stringify(saved) !== JSON.stringify(store.getState().cart)
    ) store.dispatch(setCart(saved));
  } catch {
    /* Ignore invalid data from another tab. */
  }
});
