import { api } from "./api";

export function isOrderPaid(payment) {
  return payment?.status === "confirmed" && payment.paymentStatus === "paid";
}

export function isPaymentUnavailable(error) {
  return [401, 403, 404, 409, 410].includes(error.status);
}

export function readOrderPayment(code, userId, { withQr = false, signal } = {}) {
  return api(`/bookings/group/${encodeURIComponent(code)}/payment${withQr ? "" : "/status"}`, {
    portal: "customer",
    ...(userId && { headers: { "X-Cart-User": userId } }),
    signal,
  });
}

export function watchOrderPayment(code, userId, { onStatus, onError }) {
  const controller = new AbortController();
  let stopped = false;
  let running = false;

  function stop() {
    stopped = true;
    controller.abort();
    clearInterval(timer);
    window.removeEventListener("focus", refreshWhenVisible);
    document.removeEventListener("visibilitychange", refreshWhenVisible);
  }

  async function refresh() {
    if (stopped || running) return;
    running = true;
    try {
      const data = await readOrderPayment(code, userId, { signal: controller.signal });
      if (stopped) return;
      if (isOrderPaid(data)) stop();
      onStatus(data);
    } catch (error) {
      if (stopped) return;
      if (isPaymentUnavailable(error)) stop();
      onError?.(error);
    } finally {
      running = false;
    }
  }

  function refreshWhenVisible() {
    if (document.visibilityState === "visible") refresh();
  }

  const timer = setInterval(refreshWhenVisible, 3000);
  window.addEventListener("focus", refreshWhenVisible);
  document.addEventListener("visibilitychange", refreshWhenVisible);
  refresh();
  return { stop, refresh };
}
