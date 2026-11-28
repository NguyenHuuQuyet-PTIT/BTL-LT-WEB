import { useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, Clock3, Copy, Loader2, QrCode, X } from "lucide-react";
import { api } from "../lib/api";
import { money } from "../lib/format";
import { ErrorNotice } from "./Common";
import "../court-detail-redesign.css";

function formatCountdown(expiresAt, nowMs) {
  if (!expiresAt) return "";
  const diffSec = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  const mins = String(Math.floor(diffSec / 60)).padStart(2, "0");
  const secs = String(diffSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export function QrDepositDialog({
  open,
  order,
  onClose,
  onClaimed,
  mode = "bookings",
  initialPayment = null,
  onPaid,
  onCancelHold,
  onExpired,
  cancellingHold = false,
}) {
  const dialogRef = useRef(null);
  const [payment, setPayment] = useState(initialPayment);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copiedField, setCopiedField] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const code = order?.bookingCode || "";

  useEffect(() => {
    if (open) {
      setError("");
      setCopiedField("");
      setNowMs(Date.now());
      if (initialPayment && (!code || initialPayment.bookingCode === code)) {
        setPayment(initialPayment);
      }
      dialogRef.current?.showModal();
    } else {
      dialogRef.current?.close();
    }
  }, [open, code, initialPayment]);

  useEffect(() => {
    if (!open || !code) return;
    let active = true;
    let settled = false;
    let failCount = 0;

    async function fetchPayment(initial = false) {
      if (initial) setLoading(true);
      try {
        const data = await api(
          `/bookings/group/${encodeURIComponent(code)}/payment`,
          order?.userId ? { headers: { "X-Cart-User": order.userId } } : {},
        );
        if (!active) return;
        failCount = 0;
        setError("");
        setPayment(data);
        if (data.paymentStatus === "paid" && !settled) {
          settled = true;
          onClaimed?.();
          onPaid?.(code);
        }
      } catch (err) {
        if (!active) return;
        if (err.status === 410 && !settled) {
          settled = true;
          onExpired?.(err.message);
          return;
        }
        failCount += 1;
        if (initial || failCount >= 3) {
          setError(err.message);
        }
      } finally {
        if (active && initial) setLoading(false);
      }
    }

    const hasPrefetched = Boolean(
      initialPayment && initialPayment.bookingCode === code,
    );
    fetchPayment(!hasPrefetched);
    const timer = setInterval(() => {
      if (!settled) fetchPayment(false);
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [open, code, order?.userId]);

  const holdExpiresAt = payment?.holdExpiresAt || order?.holdExpiresAt || null;
  const displayAmount = payment?.amount ?? Number(order?.totalPrice || 0);
  const currentStatus = payment?.paymentStatus || order?.paymentStatus || "unpaid";
  const countdownText =
    holdExpiresAt && currentStatus !== "paid"
      ? formatCountdown(holdExpiresAt, nowMs)
      : "";

  useEffect(() => {
    if (!open || !holdExpiresAt || currentStatus === "paid") return;
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [open, holdExpiresAt, currentStatus]);

  async function copyText(field, value) {
    if (!value) return;
    try {
      await navigator.clipboard?.writeText(String(value));
      setCopiedField(field);
      setTimeout(() => {
        setCopiedField((cur) => (cur === field ? "" : cur));
      }, 1800);
    } catch {
      /* Clipboard optional */
    }
  }

  async function claimPayment() {
    if (!code) return;
    setBusy(true);
    setError("");
    try {
      await api(
        `/bookings/group/${encodeURIComponent(code)}/deposit-claim`,
        { method: "PATCH", ...(order?.userId ? { headers: { "X-Cart-User": order.userId } } : {}) },
      );
      setPayment((cur) => (cur ? { ...cur, paymentStatus: "pending_review" } : cur));
      onClaimed?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog qr-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      {order && (
        <div className="dialog-body qr-dialog-body">
          <div className="qr-dialog-head">
            <div>
              <span className="section-kicker">THANH TOÁN VIETQR</span>
              <h2>Chuyển khoản đặt sân</h2>
              <p className="qr-heading-note">Quét mã hoặc chuyển khoản theo thông tin bên dưới.</p>
            </div>
            <div className="qr-head-right">
              {countdownText && (
                <span className="qr-countdown-pill" title="Thời gian giữ khung giờ">
                  <Clock3 size={13} /> Giữ chỗ: <strong className="rev-num">{countdownText}</strong>
                </span>
              )}
              <button
                type="button"
                className="qr-close-btn"
                aria-label="Đóng mã QR"
                onClick={onClose}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {error && <ErrorNotice message={error} />}

          {loading ? (
            <div className="skeleton skeleton-detail" />
          ) : currentStatus === "paid" ? (
            <div className="qr-paid-state" role="status">
              <CheckCircle2 size={36} />
              <div>
                <strong>Thanh toán thành công! Sân đã được xác nhận.</strong>
                <p>
                  Đơn <strong>{code}</strong> đã hoàn tất thanh toán đủ{" "}
                  <strong>{money(displayAmount)}</strong>.
                  {mode === "cart" ? " Đang chuyển sang lịch đặt..." : ""}
                </p>
              </div>
            </div>
          ) : payment && !payment.configured ? (
            <div className="qr-unconfigured">
              <p>
                Tài khoản ngân hàng nhận VietQR chưa được cấu hình trên máy chủ (<code>PAYMENT_BANK_CODE</code>,{" "}
                <code>PAYMENT_ACCOUNT_NO</code>). Sau khi cấu hình trong <code>.env</code>, mã QR động sẽ tự sinh tại đây.
              </p>
              <p>
                Số tiền cần thanh toán: <strong>{money(displayAmount)}</strong> · Mã đơn: <strong>{code}</strong>
              </p>
            </div>
          ) : payment ? (
            <div className="qr-card-box">
              <div className="qr-svg-wrap" aria-label={`Mã VietQR đơn ${code}`}>
                <img
                  src={payment.qrDataUrl}
                  alt={`Mã VietQR thanh toán đơn ${code}`}
                  width="180"
                  height="180"
                />
                <span className="qr-brand-tag">
                  <QrCode size={13} /> VietQR · NAPAS247
                </span>
              </div>

              <div className="qr-bank-details">
                <div className="qr-bank-row">
                  <span>Ngân hàng</span>
                  <strong>{payment.bankName}</strong>
                </div>
                <div className="qr-bank-row">
                  <span>Số tài khoản</span>
                  <div className="qr-val-copy">
                    <strong className="rev-num">{payment.accountNo}</strong>
                    <button
                      type="button"
                      className="qr-mini-copy"
                      aria-label="Sao chép số tài khoản"
                      onClick={() => copyText("account", payment.accountNo)}
                    >
                      {copiedField === "account" ? <Check size={12} /> : <Copy size={12} />}
                      {copiedField === "account" ? "Đã chép" : "Chép"}
                    </button>
                  </div>
                </div>
                {payment.accountName && (
                  <div className="qr-bank-row">
                    <span>Chủ tài khoản</span>
                    <strong>{payment.accountName}</strong>
                  </div>
                )}
                <div className="qr-bank-row">
                  <span>Số tiền</span>
                  <strong className="qr-amount rev-num">{money(displayAmount)}</strong>
                </div>
                <div className="qr-bank-row is-last">
                  <span>Nội dung CK</span>
                  <div className="qr-val-copy">
                    <strong className="qr-code-tag">{code}</strong>
                    <button
                      type="button"
                      className="qr-mini-copy is-accent"
                      onClick={() => copyText("code", code)}
                    >
                      {copiedField === "code" ? <Check size={12} /> : <Copy size={12} />}
                      {copiedField === "code" ? "Đã chép" : "Sao chép"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {currentStatus !== "paid" && payment?.configured && (
            <div className="qr-status-live">
              <Loader2 size={15} className="spin" />
              <span>
                {currentStatus === "pending_review"
                  ? "Đã báo chuyển khoản! Đang chờ hệ thống tự đối soát hoặc quản trị viên / chủ sân xác nhận..."
                  : payment.webhookEnabled
                    ? "Giữ chỗ 30 phút. Chuyển khoản đúng mã để hệ thống tự động xác nhận, hoặc bấm \"Tôi đã chuyển khoản đủ\" để quản trị viên / chủ sân duyệt."
                    : "Giữ chỗ 30 phút. Sau khi chuyển khoản, bấm \"Tôi đã chuyển khoản đủ\" để quản trị viên / chủ sân xác nhận sân cho bạn."}
              </span>
            </div>
          )}

          <div className="qr-dialog-footer">
            <div className="qr-footer-left">
              {mode === "cart" && currentStatus !== "paid" && onCancelHold && (
                <button
                  type="button"
                  className="button button-secondary danger-text"
                  disabled={cancellingHold}
                  onClick={onCancelHold}
                >
                  {cancellingHold ? "Đang gửi..." : "Yêu cầu hủy giữ chỗ"}
                </button>
              )}
            </div>
            <div className="qr-footer-right">
              <button type="button" className="button button-secondary" onClick={onClose}>
                {mode === "cart" && currentStatus !== "paid" ? "Thu gọn" : "Đóng"}
              </button>
              {mode === "cart" && currentStatus === "paid" && onPaid && (
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => onPaid(code)}
                >
                  Xem lịch đặt ngay
                </button>
              )}
              {currentStatus === "unpaid" && (
                <button
                  type="button"
                  className="button button-primary"
                  disabled={busy || loading}
                  onClick={claimPayment}
                >
                  {busy ? "Đang gửi..." : "Tôi đã chuyển khoản đủ"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
