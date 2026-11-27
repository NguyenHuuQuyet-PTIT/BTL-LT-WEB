import { configureStore, createSlice } from "@reduxjs/toolkit";

const emptyCart = { court: null, date: "", starts: [] };
let initialState = emptyCart;
try {
  const saved = JSON.parse(localStorage.getItem("san-nha-cart-v1") || "null");
  if (
    saved &&
    typeof saved.date === "string" &&
    Array.isArray(saved.starts) &&
    saved.court &&
    typeof saved.court._id === "string"
  )
    initialState = {
      court: saved.court,
      date: saved.date,
      starts: saved.starts.filter(Number.isInteger),
    };
} catch {
  /* A damaged or unavailable local storage starts with an empty cart. */
}

const cart = createSlice({
  name: "cart",
  initialState,
  reducers: {
    setCart: (_state, action) => action.payload,
    removeSlot: (state, action) => {
      state.starts = state.starts.filter((start) => start !== action.payload);
      if (!state.starts.length) return emptyCart;
    },
    clearCart: () => emptyCart,
  },
});
export const { setCart, removeSlot, clearCart } = cart.actions;
export const store = configureStore({ reducer: { cart: cart.reducer } });
store.subscribe(() => {
  try {
    localStorage.setItem(
      "san-nha-cart-v1",
      JSON.stringify(store.getState().cart),
    );
  } catch {
    /* The cart still works for the current session. */
  }
});
