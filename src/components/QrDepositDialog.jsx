import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, Check, CheckCircle2, Clock3, Copy, Loader2, QrCode, ShieldCheck, X } from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime, money } from "../lib/format";
import { isOrderPaid, isPaymentUnavailable, readOrderPayment, watchOrderPayment } from "../lib/orderPayment";
import { ErrorNotice } from "./Common";
import "../pages/Checkout.css";

const holdDurationMs = 15 * 60 * 1000;

function paymentClock(payment, receivedAt, previous) {
  const expiresAt = Date.parse(payment.holdExpiresAt);
  const serverNow = Date.parse(payment.serverNow);
  if (!Number.isFinite(expiresAt) || !Number.isFinite(serverNow)) return null;
  const deadline = receivedAt + Math.max(0, expiresAt - serverNow);
  return previous?.status.holdExpiresAt === payment.holdExpiresAt && previous.deadline !== null
    ? Math.min(previous.deadline, deadline)
    : deadline;
}

export function QrDepositDialog({ open, order, ...props }) {
  if (!open || !order?.bookingCode) return null;
  return <PaymentDialog key={`${order.userId ?? "customer"}:${order.bookingCode}`} order={order} {...props} />;
}

function PaymentDialog({
  order,
  onClose,
  onClaimed,
  mode = "bookings",
  initialPayment,
  onPaid,
  onViewBooking,
  onCancelHold,
  onUnavailable,
  cancellingHold = false,
  cancelError = "",
}) {
  const { bookingCode: code, userId } = order;
  const dialogRef = useRef(null);
  const watcherRef = useRef(null);
  const openingQuote = useRef(initialPayment);
  const callbacks = useRef({ onPaid, onUnavailable });
  callbacks.current = { onPaid, onUnavailable };
  const titleId = useId();
  const [observation, setObservation] = useState(null);
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimSent, setClaimSent] = useState(false);
  const [copiedField, setCopiedField] = useState("");
  const [nowMs, setNowMs] = useState(() => performance.now());
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let bankDetails = openingQuote.current?.bookingCode === code ? openingQuote.current : null;
    let loadingQuote = false;
    let latest = null;
    let failures = 0;

    function onError(reason) {
      if (controller.signal.aborted) return;
      if (isPaymentUnavailable(reason)) {
        setUnavailable(true);
        setQuote(null);
        controller.abort();
        watcherRef.current?.stop();
        callbacks.current.onUnavailable?.(code, reason);
      }
      failures += 1;
      if (!latest || failures >= 3 || isPaymentUnavailable(reason)) setError(reason.message);
    }

    async function onStatus(next) {
      if (controller.signal.aborted) return;
      latest = next;
      failures = 0;
      const receivedAt = performance.now();
      setNowMs(receivedAt);
      setObservation((previous) => ({ status: next, deadline: paymentClock(next, receivedAt, previous) }));
      setError("");
      if (isOrderPaid(next)) {
        callbacks.current.onPaid?.(code);
        return;
      }
      if (next.paymentStatus !== "unpaid" || loadingQuote) return;
      if (bankDetails?.amount === next.amount) {
        setQuote(bankDetails);
        return;
      }
      setQuote(null);
      loadingQuote = true;
      try {
        const nextQuote = await readOrderPayment(code, userId, { withQr: true, signal: controller.signal });
        if (controller.signal.aborted) return;
        if (isOrderPaid(nextQuote) || nextQuote.paymentStatus !== "unpaid") {
          watcherRef.current?.refresh();
        } else if (latest.paymentStatus === "unpaid" && latest.amount === nextQuote.amount) {
          bankDetails = nextQuote;
          setQuote(nextQuote);
        }
      } catch (reason) {
        if (isPaymentUnavailable(reason)) onError(reason);
        else if (!controller.signal.aborted) setError(reason.message);
      } finally {
        loadingQuote = false;
      }
    }

    watcherRef.current = watchOrderPayment(code, userId, { onStatus, onError });
    return () => {
      controller.abort();
      watcherRef.current?.stop();
      watcherRef.current = null;
    };
  }, [code, userId, retry]);

  const status = observation?.status;
  const paid = isOrderPaid(status);
  const deadline = observation?.deadline;
  const remaining = Number.isFinite(deadline) ? Math.max(0, deadline - nowMs) : null;
  const expired = remaining !== null && remaining <= 0;
  const secondsLeft = remaining === null ? null : Math.ceil(remaining / 1000);
  const countdown = secondsLeft === null ? null : `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;
  const showCountdown = Boolean(countdown && !paid && !unavailable);
  const timerSoon = showCountdown && secondsLeft <= 120;
  const amount = status?.amount ?? order.totalPrice;
  const discount = status?.discount ?? order.discount ?? 0;
  const couponCode = status?.couponCode ?? order.couponCode;
  const reviewing = !paid && (status?.paymentStatus === "pending_review" || claimSent);
  const currentQuote = quote?.amount === status?.amount ? quote : null;
  const showQr = Boolean(!unavailable && !expired && !paid && !reviewing && status?.paymentStatus === "unpaid" && currentQuote?.configured && currentQuote.qrDataUrl);
  const canCancelHold = mode === "cart" && onCancelHold && !unavailable && !expired &&
    status?.status === "pending_payment" && ["unpaid", "pending_review"].includes(status.paymentStatus);

  useEffect(() => {
    if (!Number.isFinite(deadline) || paid || unavailable) return;
    const tick = () => setNowMs(performance.now());
    const onPageShow = () => {
      tick();
      watcherRef.current?.refresh();
    };
    const timer = setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [deadline, paid, unavailable]);

  useEffect(() => {
    if (expired && !unavailable) watcherRef.current?.refresh();
  }, [expired, unavailable]);

  useEffect(() => {
    if (!copiedField) return;
    const timer = setTimeout(() => setCopiedField(""), 1800);
    return () => clearTimeout(timer);
  }, [copiedField]);

  async function copyText(field, value) {
    try {
      await navigator.clipboard.writeText(String(value));
      setCopiedField(field);
    } catch {
      setError("Không thể sao chép tự động. Bạn có thể sao chép thông tin hiển thị trên màn hình.");
    }
  }

  async function claimPayment() {
    if (!showQr || claiming) return;
    setClaiming(true);
    setError("");
    try {
      await api(`/bookings/group/${encodeURIComponent(code)}/deposit-claim`, {
        method: "PATCH",
        ...(userId && { headers: { "X-Cart-User": userId } }),
      });
      setClaimSent(true);
      onClaimed?.();
      watcherRef.current?.refresh();
    } catch (reason) {
      setError(reason.message);
      watcherRef.current?.refresh();
    } finally {
      setClaiming(false);
    }
  }

  const retryPayment = () => { setError(""); setUnavailable(false); setRetry((value) => value + 1); };
  let details;
  if (paid) {
    details = <div className="checkout-payment-message is-paid" role="status">
      <CheckCircle2 size={30} aria-hidden="true" />
      <div><strong>Lịch đặt đã được xác nhận</strong>
        <p>Đã nhận đủ {money(amount)} cho đơn {code}.{status.paidAt && <> Đối soát lúc {formatDateTime(status.paidAt)}.</>}</p>
      </div>
    </div>;
  } else if (unavailable) {
    details = <div className="checkout-payment-message is-unavailable" role="status">
      <Clock3 size={23} aria-hidden="true" />
      <div><strong>Phiên này không thể nhận thêm thanh toán</strong><p>Nếu đã chuyển khoản, gửi mã đơn {code} cho bộ phận hỗ trợ để đối soát.</p></div>
    </div>;
  } else if (status?.paymentStatus === "partial") {
    details = <div className="checkout-payment-message is-unavailable" role="status">
      <ShieldCheck size={23} aria-hidden="true" />
      <div><strong>Đơn đã thanh toán một phần</strong><p>Liên hệ sân để đối soát trước khi chuyển khoản thêm.</p></div>
    </div>;
  } else if (reviewing) {
    details = <div className="checkout-payment-message is-waiting" role="status">
      <ShieldCheck size={24} aria-hidden="true" />
      <div><strong>Đã gửi báo chuyển khoản</strong><p>Hệ thống đang đối soát giao dịch. Kiểm tra kết quả tại đây hoặc trong lịch đặt.</p></div>
    </div>;
  } else if (showQr) {
    details = <>
      <div className="qr-card-box">
        <div className="qr-svg-wrap checkout-qr-code">
          <img src={currentQuote.qrDataUrl} alt={`Mã VietQR thanh toán đơn ${code}`} width="184" height="184" />
          <span className="qr-brand-tag"><QrCode size={14} aria-hidden="true" /> VietQR · NAPAS247</span>
        </div>
        <dl className="qr-bank-details">
          <div className="qr-bank-row"><dt>Ngân hàng</dt><dd>{currentQuote.bankName}</dd></div>
          <div className="qr-bank-row"><dt>Số tài khoản</dt><dd className="qr-val-copy">
            <strong className="rev-num">{currentQuote.accountNo}</strong>
            <button type="button" className="qr-mini-copy" aria-label="Sao chép số tài khoản" onClick={() => copyText("account", currentQuote.accountNo)}>
              {copiedField === "account" ? <Check size={13} /> : <Copy size={13} />} {copiedField === "account" ? "Đã chép" : "Sao chép"}
            </button>
          </dd></div>
          {currentQuote.accountName && <div className="qr-bank-row"><dt>Chủ tài khoản</dt><dd>{currentQuote.accountName}</dd></div>}
          <div className="qr-bank-row is-last"><dt>Nội dung</dt><dd className="qr-val-copy">
            <strong className="qr-code-tag">{code}</strong>
            <button type="button" className="qr-mini-copy" aria-label="Sao chép nội dung chuyển khoản" onClick={() => copyText("code", code)}>
              {copiedField === "code" ? <Check size={13} /> : <Copy size={13} />} {copiedField === "code" ? "Đã chép" : "Sao chép"}
            </button>
          </dd></div>
        </dl>
      </div>
      <div className="checkout-payment-message is-waiting" role="status">
        <Loader2 size={18} className="spin" aria-hidden="true" />
        <div><strong>Đang chờ chuyển khoản</strong><p>{currentQuote.webhookEnabled ? "Kết quả tự cập nhật khi hệ thống nhận được đúng số tiền và nội dung." : "Sau khi chuyển đúng số tiền và nội dung, báo chuyển khoản để chủ sân đối soát."}</p></div>
      </div>
    </>;
  } else if (currentQuote && !currentQuote.configured) {
    details = <div className="checkout-payment-message is-unavailable" role="status">
      <ShieldCheck size={23} aria-hidden="true" />
      <div><strong>VietQR hiện chưa khả dụng</strong><p>Kiểm tra lại sau hoặc liên hệ sân để được hỗ trợ.</p></div>
    </div>;
  } else if (!error) {
    details = <div className="checkout-payment-message is-waiting" role="status">
      <Loader2 size={18} className="spin" aria-hidden="true" />
      <strong>{expired ? "Đang kiểm tra thời hạn giữ chỗ…" : "Đang kiểm tra thông tin thanh toán…"}</strong>
    </div>;
  }

  return (
    <dialog ref={dialogRef} className={`dialog qr-dialog checkout-payment-dialog${paid ? " is-paid" : ""}${timerSoon ? " is-time-low" : ""}`} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === dialogRef.current) onClose(); }}>
      <div className="dialog-body qr-dialog-body">
        <header className="qr-dialog-head">
          <div className="checkout-payment-title">
            <span className="checkout-payment-icon" aria-hidden="true">{paid ? <Check size={23} /> : <QrCode size={23} />}</span>
            <div>
              <p className="checkout-payment-label">VietQR</p>
              <h2 id={titleId}>{paid ? "Thanh toán thành công" : "Chuyển khoản đặt sân"}</h2>
            </div>
          </div>
          <button type="button" className="qr-close-btn" aria-label="Đóng mã QR" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="checkout-payment-total">
          <div>
            <span>{paid ? "Số tiền đã nhận" : "Số tiền cần chuyển"}</span>
            <strong>{Number.isFinite(amount) ? money(amount) : "—"}</strong>
            {discount > 0 && <span className="checkout-payment-discount">Đã giảm {money(discount)}{couponCode ? ` · ${couponCode}` : ""}</span>}
          </div>
          {showCountdown && <span className="qr-countdown-pill" role="timer">
            <Clock3 size={17} aria-hidden="true" />
            <span>Giữ chỗ còn <strong className="rev-num">{countdown}</strong></span>
          </span>}
          {showCountdown && <div className="checkout-hold-progress" aria-hidden="true">
            <span style={{ width: `${Math.min(100, Math.max(0, remaining / holdDurationMs * 100))}%` }} />
          </div>}
        </div>
        {error && <ErrorNotice message={error} onRetry={!unavailable ? retryPayment : undefined} />}
        {cancelError && cancelError !== error && <ErrorNotice message={cancelError} />}
        {details}
        <footer className="qr-dialog-footer">
          {canCancelHold && <button type="button" className="checkout-cancel-hold" disabled={cancellingHold || claiming} onClick={onCancelHold}>{cancellingHold ? "Đang hủy…" : "Hủy giữ chỗ"}</button>}
          <div className="qr-footer-right">
            <button type="button" className="button button-secondary" onClick={onClose}>{mode === "cart" && !paid && !unavailable ? "Thu gọn" : "Đóng"}</button>
            {paid && onViewBooking && <button type="button" className="button button-primary" onClick={onViewBooking}>Xem lịch đặt ngay <ArrowRight size={16} aria-hidden="true" /></button>}
            {showQr && !currentQuote.webhookEnabled && <button type="button" className="button button-primary" disabled={claiming || cancellingHold} onClick={claimPayment}>{claiming ? "Đang gửi..." : "Tôi đã chuyển khoản đủ"}</button>}
          </div>
        </footer>
      </div>
    </dialog>
  );
}
