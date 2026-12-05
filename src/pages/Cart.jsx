import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { ArrowLeft, CalendarDays, CheckCircle2, Clock3, Loader2, QrCode, ShieldCheck, ShoppingBag, Tag, Trash2, Wallet, X } from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { formatDate, formatDuration, money, time } from "../lib/format";
import { cartFingerprint } from "../lib/pendingCheckout";
import { notifyBookingChange } from "../lib/bookingChanges";
import { isOrderPaid, isPaymentUnavailable, watchOrderPayment } from "../lib/orderPayment";
import { chooseCartGroup, clearCart, discardCheckout, flushCart, publishCartChange, refreshCartScope, removeSlot, setCheckout, store } from "../store";
import { CourtVisual, ErrorNotice } from "../components/Common";
import { QrDepositDialog } from "../components/QrDepositDialog";
import { VerificationPrompt } from "../components/VerificationPrompt";

const OPEN_PAYMENT_KEY = "mandan-cart-payment-dialog";
const bookingCodePattern = /^MD-(?:[A-F0-9]{6}|[A-F0-9]{16})$/;

function savedPaymentDialog() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(OPEN_PAYMENT_KEY));
    return saved?.userId && typeof saved.bookingCode === "string" && bookingCodePattern.test(saved.bookingCode) ? saved : null;
  } catch {
    return null;
  }
}

function rememberPaymentDialog(userId, bookingCode) {
  try {
    if (userId && bookingCode) sessionStorage.setItem(OPEN_PAYMENT_KEY, JSON.stringify({ userId, bookingCode }));
    else sessionStorage.removeItem(OPEN_PAYMENT_KEY);
  } catch { /* The open dialog still works when session storage is unavailable. */ }
}

function matchesCheckout(userId, code) {
  const current = store.getState().cart;
  return current.scope === userId && current.groups.some((group) => group.checkout?.bookingCode === code &&
    group.checkout.fingerprint === cartFingerprint(group));
}

export default function Cart() {
  const cart = useSelector((state) => state.cart);
  const dispatch = useDispatch();
  const { user, verify, loading } = useAuth();
  const userId = user?.id;
  const navigate = useNavigate();
  const fingerprint = cartFingerprint(cart);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancellingHold, setCancellingHold] = useState(false);
  const [paymentMeta, setPaymentMeta] = useState(null);
  const [openCode, setOpenCode] = useState(() => {
    const saved = savedPaymentDialog();
    return saved && saved.userId === userId ? saved.bookingCode : null;
  });
  const [cancelError, setCancelError] = useState("");
  const [couponDraft, setCouponDraft] = useState("");
  const [couponRequest, setCouponRequest] = useState(null);
  const mountedRef = useRef(false);
  const paidCodeRef = useRef(null);
  const cancellingCodeRef = useRef(null);

  useEffect(() => {
    let active = true;
    api("/payments/status")
      .then((data) => {
        if (active && data) {
          setPaymentMeta({
            configured: Boolean(data.configured),
            webhookEnabled: Boolean(data.webhookEnabled),
          });
        }
      })
      .catch(() => { /* The booking response still decides whether to show a QR. */ });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setError("");
    setNote("");
    setCouponDraft("");
    setCouponRequest(null);
  }, [fingerprint, userId]);
  useEffect(() => {
    if (loading) return;
    const saved = savedPaymentDialog();
    if (saved && saved.userId !== userId) rememberPaymentDialog();
  }, [loading, userId]);

  const activePending =
    cart.checkout && cart.checkout.userId === userId && cart.scope === userId && cart.checkout.fingerprint === fingerprint
      ? cart.checkout
      : null;
  const activeCode = activePending?.bookingCode;
  const openCheckout = cart.groups.find((group) => group.checkout?.bookingCode === openCode)?.checkout;
  const blockingHold = !activePending && cart.groups.find((group) => group.checkout && group.court._id === cart.court?._id && group.date === cart.date);
  const watchedCodes = cart.groups.map((group) => group.checkout?.bookingCode).filter((code) => code && code !== openCode).join("|");
  const verificationRequired = Boolean(user && !user.emailVerified && !user.phoneVerified);
  const draftAmount = cart.items.reduce((sum, item) => sum + Number(item.price), 0);
  const couponContext = `${userId || ""}|${fingerprint}|${draftAmount}`;
  const currentCoupon = couponRequest?.context === couponContext ? couponRequest : null;
  const checkingCoupon = currentCoupon?.loading === true;
  const quote = currentCoupon?.quote;
  const subtotal = activePending?.subtotal ?? quote?.subtotal ?? draftAmount;
  const discount = activePending?.discount ?? quote?.discount ?? 0;
  const couponCode = activePending?.couponCode ?? quote?.couponCode;
  const totalAmount = activePending?.totalPrice ?? quote?.total ?? draftAmount;

  function selectedSlots() {
    return cart.items.map(({ subCourt, startMinute }) => ({ subCourt, startMinute }));
  }

  async function applyCoupon(event) {
    event.preventDefault();
    const code = couponDraft.trim().toUpperCase();
    if (!code || checkingCoupon || busy || activePending) return;
    if (!user) {
      navigate("/login?next=%2Fcart");
      return;
    }
    const request = { context: couponContext, loading: true };
    setCouponRequest(request);
    try {
      const data = await api("/bookings/quote", {
        method: "POST",
        headers: { "X-Cart-User": userId },
        body: { courtId: cart.court._id, date: cart.date, items: selectedSlots(), couponCode: code },
      });
      if (!data?.couponCode || !Number.isSafeInteger(data.total)) {
        throw new Error("Chưa thể áp dụng mã. Vui lòng thử lại.");
      }
      setCouponRequest((current) => current === request ? { context: couponContext, quote: data } : current);
    } catch (err) {
      setCouponRequest((current) => current === request ? { context: couponContext, error: err.message } : current);
    }
  }

  function removeCoupon() {
    setCouponDraft("");
    setCouponRequest(null);
  }

  const closePayment = useCallback(() => {
    setOpenCode(null);
    setCancelError("");
    if (savedPaymentDialog()?.userId === userId) rememberPaymentDialog();
  }, [userId]);

  function openPayment(code) {
    setCancelError("");
    setOpenCode(code);
    rememberPaymentDialog(userId, code);
  }

  const goToPaidOrder = useCallback((code) => {
    if (!code || store.getState().cart.scope !== userId) return;
    closePayment();
    refreshCartScope(userId);
    navigate(`/bookings?success=1&paid=1&code=${encodeURIComponent(code)}`);
  }, [closePayment, navigate, userId]);

  const handlePaid = useCallback((code) => {
    if (paidCodeRef.current === code || cancellingCodeRef.current === code || store.getState().cart.scope !== userId ||
      (code !== openCode && !matchesCheckout(userId, code))) return;
    paidCodeRef.current = code;
    notifyBookingChange();
    if (code === openCode || store.getState().cart.checkout?.bookingCode !== code) refreshCartScope(userId);
    else goToPaidOrder(code);
  }, [goToPaidOrder, openCode, userId]);

  const handleUnavailable = useCallback((code, reason) => {
    if (!matchesCheckout(userId, code)) return;
    if (code !== openCode) setError(reason.message);
    dispatch(discardCheckout(code));
    refreshCartScope(userId);
  }, [dispatch, openCode, userId]);

  useEffect(() => {
    if (!watchedCodes || !userId || cancellingHold) return;
    const watchers = watchedCodes.split("|").map((code) => watchOrderPayment(code, userId, {
      onStatus(payment) { if (isOrderPaid(payment)) handlePaid(code); },
      onError(reason) { if (isPaymentUnavailable(reason)) handleUnavailable(code, reason); },
    }));
    return () => watchers.forEach((watcher) => watcher.stop());
  }, [cancellingHold, handlePaid, handleUnavailable, watchedCodes, userId]);

  function handleRemoveSlot(item) {
    if (activePending || busy) return;
    dispatch(
      removeSlot({
        subCourt: item.subCourt,
        startMinute: item.startMinute,
      }),
    );
  }

  async function handleCancelHold(code) {
    if (!code || !userId || cancellingCodeRef.current || store.getState().cart.scope !== userId) return;
    cancellingCodeRef.current = code;
    setCancellingHold(true);
    setError("");
    setCancelError("");
    try {
      const result = await api(
        `/bookings/group/${encodeURIComponent(code)}/cancel`,
        { method: "PATCH", headers: { "X-Cart-User": userId } },
      );
      if (!mountedRef.current || store.getState().cart.scope !== userId) return;
      closePayment();
      if (matchesCheckout(userId, code)) dispatch(discardCheckout(code));
      refreshCartScope(userId);
      publishCartChange();
      navigate(`/bookings?${result.requested ? "cancelRequested" : "cancelled"}=1&code=${encodeURIComponent(code)}`);
    } catch (err) {
      if (!mountedRef.current || store.getState().cart.scope !== userId) return;
      setError(err.message);
      setCancelError(err.message);
    } finally {
      cancellingCodeRef.current = null;
      setCancellingHold(false);
    }
  }

  async function submit() {
    if (busy || cancellingHold || verificationRequired || checkingCoupon || blockingHold) return;
    if (!user) {
      navigate("/login?next=%2Fcart");
      return;
    }
    if (activePending) {
      setError("");
      openPayment(activeCode);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await flushCart(user.id);
      const current = store.getState().cart;
      if (!mountedRef.current || current.scope !== userId) return;
      if (cartFingerprint(current) !== fingerprint) {
        setError("Giỏ đặt sân vừa thay đổi. Hãy kiểm tra lại lịch trước khi thanh toán.");
        return;
      }
      const created = await api("/bookings", {
        method: "POST",
        headers: { "X-Cart-User": user.id },
        body: {
          courtId: cart.court._id,
          date: cart.date,
          note: note.trim(),
          expectedAmount: totalAmount,
          items: selectedSlots(),
          ...(quote?.couponCode && { couponCode: quote.couponCode }),
        },
      });
      const latest = store.getState().cart;
      if (!mountedRef.current || latest.scope !== userId) return;
      if (created.requiresPayment) {
        const nextPending = {
          fingerprint,
          userId: user.id,
          bookingCode: created.bookingCode,
          totalPrice: created.payment?.amount ?? totalAmount,
          subtotal: created.payment?.subtotal ?? subtotal,
          discount: created.payment?.discount ?? discount,
          couponCode: created.payment?.couponCode ?? couponCode,
          holdExpiresAt: created.holdExpiresAt,
          initialPayment: created.payment || null,
        };
        dispatch(setCheckout(nextPending));
        publishCartChange();
        openPayment(nextPending.bookingCode);
        return;
      }
      if (!latest.checkout && cartFingerprint(latest) === fingerprint) dispatch(clearCart());
      const codeParam = created.bookingCode
        ? `&code=${encodeURIComponent(created.bookingCode)}`
        : "";
      const paid = created.bookings?.length && created.bookings.every(
        (booking) => booking.status === "confirmed" && booking.paymentStatus === "paid",
      );
      navigate(`/bookings?success=1${paid ? "&paid=1" : ""}${codeParam}`);
    } catch (err) {
      const current = store.getState().cart;
      if (!mountedRef.current || current.scope !== userId || cartFingerprint(current) !== fingerprint) return;
      if (err.code === "COUPON_EXHAUSTED") {
        setCouponRequest({ context: couponContext, error: err.message });
        return;
      }
      setError(err.message);
      if (err.status === 409) {
        if (quote) setCouponRequest({ context: couponContext, error: "Vui lòng kiểm tra và áp dụng lại mã giảm giá." });
        refreshCartScope(userId);
      }
    } finally {
      setBusy(false);
    }
  }
  let page;
  if (!cart.ready) {
    page = <div className="container page-space"><div className="skeleton skeleton-detail" /></div>;
  } else if (!cart.court || !cart.items.length) {
    page = (
      <div className="container page-space page-enter">
        <Link className="back-link" to="/" state={{ restoreHome: true }}>
          <ArrowLeft size={16} /> Tiếp tục tìm sân
        </Link>
        <div className="empty-state page-empty">
          <span className="empty-icon">
            <ShoppingBag size={25} />
          </span>
          <h1>Giỏ đặt sân đang trống</h1>
          <p>Chọn một sân và khung giờ phù hợp để bắt đầu.</p>
          {cart.syncError && <ErrorNotice message={cart.syncError} onRetry={user?.id ? () => {
            if (cart.writeFailed) flushCart(user.id).catch(() => {});
            else refreshCartScope(user.id);
          } : undefined} />}
          <Link className="button button-primary" to="/">
            Tìm sân ngay
          </Link>
        </div>
      </div>
    );
  } else page = (
    <div className="container page-space page-enter checkout-page">
      {!busy && <Link
        className="back-link"
        to={`/courts/${cart.court._id}?date=${cart.date}`}
      >
        <ArrowLeft size={16} /> Chọn thêm giờ
      </Link>}
      <div className="page-heading">
        <h1>Kiểm tra lịch đặt</h1>
        <p>Xem lại sân và khung giờ, áp dụng mã giảm giá rồi thanh toán.</p>
      </div>
      <div className="checkout-court-groups">
        {cart.groups.length > 1 && <section aria-label="Các nhóm trong giỏ đặt sân">
          <header><h2>Giỏ đặt sân</h2><p>Thanh toán riêng cho từng nhóm sân và ngày chơi.</p></header>
          <div className="checkout-group-list">
            {cart.groups.map((group) => <button key={group.key} type="button" aria-pressed={cart.activeKey === group.key}
              disabled={busy || cancellingHold} onClick={() => dispatch(chooseCartGroup(group.key))}>
              <strong>{group.court.name}</strong>
              <span>{formatDate(group.date)} · {group.items.length} khung{group.checkout && " · Đang giữ chỗ"}</span>
            </button>)}
          </div>
        </section>}
        <Link className="text-link" to="/#danh-sach-san">Chọn thêm sân</Link>
      </div>
      <div className="detail-layout">
        <section className="panel checkout-selection" aria-labelledby="checkout-slot-heading">
          <div className="cart-court">
            <CourtVisual court={cart.court} className="cart-court-visual" />
            <div>
              <span className="category-text">{cart.court.sport}</span>
              <h2>{cart.court.name}</h2>
              <p>{cart.court.address}</p>
              <p>
                <CalendarDays size={15} /> {formatDate(cart.date)}
              </p>
            </div>
          </div>
          <div className="list-divider" />
          <div className="checkout-slot-heading">
            <h3 id="checkout-slot-heading">Khung giờ đã chọn</h3>
            <span>{cart.items.length} khung · {formatDuration(cart.items.length)}</span>
          </div>
          <div className="cart-slots">
            {cart.items.map((item) => (
              <div
                className="cart-slot"
                key={`${item.subCourt}-${item.startMinute}`}
              >
                <div>
                  <strong>
                    {item.subCourt} · {time(item.startMinute)} –{" "}
                    {time(item.startMinute + 30)}
                  </strong>
                  <span>30 phút</span>
                </div>
                <strong>{money(item.price)}</strong>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Xóa khung ${item.subCourt} ${time(item.startMinute)}`}
                  onClick={() => handleRemoveSlot(item)}
                  disabled={Boolean(activePending) || busy}
                  title={activePending ? "Hủy giữ chỗ trước khi thay đổi khung giờ" : undefined}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </div>
        </section>
        <aside className="booking-summary">
          <div className="summary-card checkout-summary-card">
            <header className="checkout-summary-head">
              <span className="checkout-summary-icon" aria-hidden="true"><Wallet size={22} /></span>
              <h2>Thông tin thanh toán</h2>
            </header>
            {!activePending && <label className="field cart-note-field">
              <span>
                Ghi chú cho chủ sân <small>(không bắt buộc)</small>
              </span>
              <input
                disabled={busy}
                maxLength={200}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Ví dụ: Cần thuê thêm 2 vợt, đến đúng giờ"
              />
            </label>}
            {!activePending && (
              <form className="checkout-coupon" onSubmit={applyCoupon}>
                <div className="checkout-coupon-title">
                  <Tag size={16} aria-hidden="true" />
                  {quote ? <span>Mã giảm giá</span> : <label htmlFor="checkout-coupon-code">Mã giảm giá</label>}
                </div>
                {quote ? (
                  <div className="checkout-coupon-applied" role="status">
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Đã áp dụng <strong>{quote.couponCode}</strong></span>
                    <button type="button" className="icon-button" onClick={removeCoupon} disabled={busy} aria-label="Bỏ mã giảm giá">
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="checkout-coupon-entry">
                    <input
                      id="checkout-coupon-code"
                      value={couponDraft}
                      maxLength={24}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      placeholder="Nhập mã"
                      disabled={checkingCoupon || busy}
                      aria-invalid={Boolean(currentCoupon?.error)}
                      aria-describedby={currentCoupon?.error ? "checkout-coupon-error" : undefined}
                      onChange={(event) => {
                        setCouponDraft(event.target.value);
                        if (currentCoupon?.error) setCouponRequest(null);
                      }}
                    />
                    <button type="submit" className="button" disabled={!couponDraft.trim() || checkingCoupon || busy}>
                      {checkingCoupon ? <><Loader2 size={14} className="spin" aria-hidden="true" /> Đang kiểm tra</> : "Áp dụng"}
                    </button>
                  </div>
                )}
                {currentCoupon?.error && <p id="checkout-coupon-error" role="alert">{currentCoupon.error}</p>}
              </form>
            )}
            <dl className="checkout-invoice" aria-live="polite">
              <div><dt>Tạm tính</dt><dd>{money(subtotal)}</dd></div>
              {discount > 0 && <div className="checkout-discount"><dt>Giảm giá{couponCode ? ` · ${couponCode}` : ""}</dt><dd>−{money(discount)}</dd></div>}
              <div className="summary-total"><dt>Tổng thanh toán</dt><dd><strong>{money(totalAmount)}</strong></dd></div>
            </dl>
            {(error || cart.syncError) && <ErrorNotice message={error || cart.syncError} />}
            {blockingHold && <div className="notice" role="status">
              Bạn có một đơn đang giữ chỗ tại sân này trong cùng ngày. Bạn có thể thanh toán nhóm mới sau khi xử lý đơn đó.
              <button type="button" className="text-link" onClick={() => dispatch(chooseCartGroup(blockingHold.key))}>Xem đơn đang giữ chỗ</button>
            </div>}
            {activePending && (
              <section className="cart-pending-banner" aria-label="Đơn đang giữ chỗ">
                <div className="checkout-hold-heading">
                  <Clock3 size={17} aria-hidden="true" />
                  <strong>Đang giữ chỗ</strong>
                </div>
                <span className="checkout-hold-code">Mã {activePending.bookingCode}</span>
                <p>Nếu đã chuyển khoản, hãy chờ hệ thống cập nhật kết quả.</p>
                <div className="cart-pending-actions">
                  <button
                    type="button"
                    className="checkout-cancel-hold"
                    disabled={cancellingHold}
                    onClick={() => handleCancelHold(activeCode)}
                  >
                    {cancellingHold ? "Đang hủy…" : "Hủy giữ chỗ"}
                  </button>
                </div>
              </section>
            )}
            {verificationRequired && <VerificationPrompt user={user} onVerified={verify} />}
            <button
              type="button"
              className="button button-primary button-wide checkout-pay-button"
              onClick={submit}
              disabled={busy || cancellingHold || verificationRequired || checkingCoupon || Boolean(blockingHold)}
            >
              {busy && <Loader2 size={17} className="spin" aria-hidden="true" />}
              {user && !busy && !verificationRequired && totalAmount > 0 && <QrCode size={18} aria-hidden="true" />}
              {busy
                ? "Đang xử lý..."
                : user
                  ? verificationRequired
                    ? "Xác thực để đặt sân"
                    : activePending
                      ? "Mở mã QR"
                      : totalAmount === 0 ? "Xác nhận đặt sân" : "Thanh toán đặt sân"
                  : "Đăng nhập để đặt sân"}
            </button>
            <div className="checkout-next-step">
              <ShieldCheck size={15} aria-hidden="true" />
              <span>{totalAmount === 0 ? "Đơn này không cần chuyển khoản."
                : paymentMeta && !activePending && (!paymentMeta.configured || !paymentMeta.webhookEnabled) ? "Thanh toán VietQR hiện chưa khả dụng."
                  : "VietQR giữ khung giờ tối đa 15 phút và tự cập nhật kết quả sau đối soát."}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
  return <>
    {page}
    <QrDepositDialog
      open={Boolean(openCode && userId && cart.ready && cart.scope === userId)}
      mode="cart"
      order={openCode && { ...openCheckout, bookingCode: openCode, userId }}
      initialPayment={openCheckout?.initialPayment}
      cancellingHold={cancellingHold}
      cancelError={cancelError}
      onClose={closePayment}
      onPaid={handlePaid}
      onViewBooking={() => goToPaidOrder(openCode)}
      onCancelHold={() => handleCancelHold(openCode)}
      onUnavailable={handleUnavailable}
    />
  </>;
}
