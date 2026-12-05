import { useEffect, useState } from "react";
import { api } from "./api";
import { BOOKING_CHANGE_EVENT, BOOKING_CHANGE_STORAGE_KEY } from "./bookingChanges";

export function useLiveData(path, revision = 0, customerId) {
  const [state, setState] = useState({ data: null, error: "" });

  useEffect(() => {
    if (!path) {
      setState({ data: null, error: "" });
      return;
    }
    let active = true;
    let loading = false;
    let refreshPending = false;

    function refresh() {
      if (!active) return;
      if (loading) {
        refreshPending = true;
        return;
      }
      loading = true;
      api(path, customerId ? { headers: { "X-Cart-User": customerId } } : undefined)
        .then((data) => {
          if (active) setState({ data, error: "" });
        })
        .catch((error) => {
          if (active) setState((current) => ({ ...current, error: error.message }));
        })
        .finally(() => {
          loading = false;
          if (active && refreshPending) {
            refreshPending = false;
            refresh();
          }
        });
    }

    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onStorage = (event) => {
      if (event.key === BOOKING_CHANGE_STORAGE_KEY) refreshIfVisible();
    };

    setState({ data: null, error: "" });
    refresh();
    const timer = window.setInterval(refreshIfVisible, 5000);
    window.addEventListener(BOOKING_CHANGE_EVENT, refreshIfVisible);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(BOOKING_CHANGE_EVENT, refreshIfVisible);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [path, revision, customerId]);

  return state;
}

export const useLiveRevenue = useLiveData;
