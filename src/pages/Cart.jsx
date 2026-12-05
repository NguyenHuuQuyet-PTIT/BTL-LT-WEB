import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { ArrowLeft, CalendarDays, CheckCircle2, Loader2, QrCode, ShieldCheck, ShoppingBag, Tag, Trash2, X } from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { formatDate, formatDuration, money, time } from "../lib/format";
import { cartFingerprint } from "../lib/pendingCheckout";
import { notifyBookingChange } from "../lib/bookingChanges";
import { isOrderPaid, isPaymentUnavailable, watchOrderPayment } from "../lib/orderPayment";
import { clearCart, flushCart, publishCartChange, refreshCartScope, removeSlot, setCheckout, store } from "../store";
import { CourtVisual, ErrorNotice } from "../components/Common";
import { QrDepositDialog } from "../components/QrDepositDialog";
import { VerificationPrompt } from "../components/VerificationPrompt";

function matchesCheckout(userId, code) {
  const current = store.getState().cart;
  return current.scope === userId && current.checkout?.bookingCode === code &&
    current.checkout?.fingerprint === cartFingerprint(current);
}

export default function Cart() {
  const cart = useSelector((state) => state.cart);
  const dispatch = useDispatch();
  const { user, verify } = useAuth();
  const userId = user?.id;
  const navigate = useNavigate();
  const fingerprint = cartFingerprint(cart);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancellingHold, setCancellingHold] = useState(false);
  const [paymentMeta, setPaymentMeta] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [couponDraft, setCouponDraft] = useState("");
  const [couponRequest, setCouponRequest] = useState(null);
  const mountedRef = useRef(false);
  const redirectTimerRef = useRef(null);
  const redirectStartedRef = useRef(false);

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
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setQrOpen(false);
    setError("");
    setCouponDraft("");
    setCouponRequest(null);
  }, [fingerprint, userId]);
  useEffect(() => { setNote(""); }, [userId]);

  const activePending =
    cart.checkout && cart.checkout.userId === userId && cart.scope === userId && cart.checkout.fingerprint === fingerprint
      ? cart.checkout
      : null;
  const activeCode = activePending?.bookingCode;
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

  const goToPaidOrder = useCallback((code) => {
    if (!code || store.getState().cart.scope !== userId) return;
    if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    refreshCartScope(userId);
    navigate(`/bookings?success=1&paid=1&code=${encodeURIComponent(code)}`);
  }, [navigate, userId]);

  const handlePaid = useCallback((code) => {
    if (redirectStartedRef.current || !matchesCheckout(userId, code)) return;
    redirectStartedRef.current = true;
    notifyBookingChange();
    if (qrOpen) redirectTimerRef.current = setTimeout(() => goToPaidOrder(code), 1700);
    else goToPaidOrder(code);
  }, [goToPaidOrder, qrOpen, userId]);

  const handleUnavailable = useCallback((code, reason) => {
    if (!matchesCheckout(userId, code)) return;
    setQrOpen(false);
    setError(reason.message);
    dispatch(setCheckout(null));
    refreshCartScope(userId);
  }, [dispatch, userId]);

  useEffect(() => {
    if (!activeCode || qrOpen || !userId) return;
    return watchOrderPayment(activeCode, userId, {
      onStatus(payment) { if (isOrderPaid(payment)) handlePaid(activeCode); },
      onError(reason) { if (isPaymentUnavailable(reason)) handleUnavailable(activeCode, reason); },
    }).stop;
  }, [activeCode, handlePaid, handleUnavailable, qrOpen, userId]);

  function handleRemoveSlot(item) {
    if (activePending || busy) return;
    dispatch(
      removeSlot({
        subCourt: item.subCourt,
        startMinute: item.startMinute,
      }),
    );
  }

  async function handleCancelHold() {
    if (!activeCode || cancellingHold) return;
    setCancellingHold(true);
    setError("");
    try {
      await api(
        `/bookings/group/${encodeURIComponent(activeCode)}/cancel`,
        { method: "PATCH", headers: { "X-Cart-User": userId } },
      );
      if (!matchesCheckout(userId, activeCode)) return;
      refreshCartScope(userId);
      if (!mountedRef.current) return;
      setQrOpen(false);
      navigate(`/bookings?cancelRequested=1&code=${encodeURIComponent(activeCode)}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setCancellingHold(false);
    }
  }

  async function submit() {
    if (busy || cancellingHold || verificationRequired || checkingCoupon) return;
    if (!user) {
      navigate("/login?next=%2Fcart");
      return;
    }
    if (activePending) {
      setError("");
      setQrOpen(true);
      return;
    }
    setBusy(true);
    setError("");
    redirectStartedRef.current = false;
    try {
      await flushCart(user.id);
      const current = store.getState().cart;
      if (!mountedRef.current || current.scope !== userId || cartFingerprint(current) !== fingerprint) return;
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
      if (!mountedRef.current || latest.scope !== userId || cartFingerprint(latest) !== fingerprint) {
        if (latest.scope === userId) refreshCartScope(userId);
        return;
      }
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
        setQrOpen(true);
        return;
      }
      dispatch(clearCart());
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
      setError(err.message);
      if (err.status === 409) {
        if (quote) setCouponRequest({ context: couponContext, error: "Vui lòng kiểm tra và áp dụng lại mã giảm giá." });
        refreshCartScope(userId);
      }
    } finally {
      setBusy(false);
    }
  }
  if (!cart.ready)
    return <div className="container page-space"><div className="skeleton skeleton-detail" /></div>;
  if (!cart.court || !cart.items.length)
    return (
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
  return (
    <div className="container page-space page-enter checkout-page">
      {!activePending && !busy && <Link
        className="back-link"
        to={`/courts/${cart.court._id}?date=${cart.date}`}
      >
        <ArrowLeft size={16} /> Chọn thêm giờ
      </Link>}
      <div className="page-heading">
        <h1>Kiểm tra lịch đặt</h1>
        <p>Xem lại sân và khung giờ, áp dụng mã giảm giá rồi thanh toán.</p>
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
                  title={activePending ? "Gửi yêu cầu hủy giữ chỗ trước khi thay đổi" : undefined}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </div>
        </section>
        <aside className="booking-summary">
          <div className="summary-card">
            <h2>Thông tin thanh toán</h2>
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
            {activePending && (
              <div className="cart-pending-banner" role="status">
                <div>
                  <strong>Đang giữ chỗ · Mã {activePending.bookingCode}</strong>
                  <span>Hoàn tất thanh toán hoặc gửi yêu cầu hủy giữ chỗ để quản lý xác nhận.</span>
                </div>
                <div className="cart-pending-actions">
                  <button
                    type="button"
                    className="text-link danger-text"
                    disabled={cancellingHold}
                    onClick={handleCancelHold}
                  >
                    {cancellingHold ? "Đang gửi..." : "Yêu cầu hủy giữ chỗ"}
                  </button>
                </div>
              </div>
            )}
            {verificationRequired && <VerificationPrompt user={user} onVerified={verify} />}
            <button
              type="button"
              className="button button-primary button-wide checkout-pay-button"
              onClick={submit}
              disabled={busy || cancellingHold || verificationRequired || checkingCoupon}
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
                  : paymentMeta?.webhookEnabled === false ? "VietQR giữ khung giờ tối đa 15 phút để bạn chuyển khoản."
                    : "VietQR giữ khung giờ tối đa 15 phút. Kết quả tự cập nhật khi đối soát được giao dịch."}</span>
            </div>
          </div>
        </aside>
      </div>
      <QrDepositDialog
        key={user?.id || "guest"}
        open={Boolean(qrOpen && activePending)}
        mode="cart"
        order={
          activePending
            ? {
                bookingCode: activePending.bookingCode,
                userId: activePending.userId,
                totalPrice: activePending.totalPrice,
                subtotal: activePending.subtotal,
                discount: activePending.discount,
                couponCode: activePending.couponCode,
                holdExpiresAt: activePending.holdExpiresAt,
                paymentStatus: "unpaid",
              }
            : null
        }
        initialPayment={activePending?.initialPayment || null}
        cancellingHold={cancellingHold}
        onClose={() => setQrOpen(false)}
        onPaid={handlePaid}
        onViewBooking={() => goToPaidOrder(activeCode)}
        onCancelHold={handleCancelHold}
        onUnavailable={handleUnavailable}
      />
    </div>
  );
}
