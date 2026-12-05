import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { ArrowLeft, CalendarDays, QrCode, ShoppingBag, Trash2 } from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { formatDate, formatDuration, money, time } from "../lib/format";
import { cartFingerprint } from "../lib/pendingCheckout";
import { clearCart, flushCart, publishCartChange, refreshCartScope, removeSlot, setCheckout, store } from "../store";
import { CourtVisual, ErrorNotice } from "../components/Common";
import { QrDepositDialog } from "../components/QrDepositDialog";
import { VerificationPrompt } from "../components/VerificationPrompt";

export default function Cart() {
  const cart = useSelector((state) => state.cart);
  const dispatch = useDispatch();
  const { user, verify } = useAuth();
  const navigate = useNavigate();
  const fingerprint = cartFingerprint(cart);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancellingHold, setCancellingHold] = useState(false);
  const [paymentMeta, setPaymentMeta] = useState({
    configured: false,
    webhookEnabled: false,
  });
  const [qrOpen, setQrOpen] = useState(false);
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
      .catch(() => {
        /* Fallback gracefully */
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  useEffect(() => { setQrOpen(false); }, [fingerprint, user?.id]);

  const activePending =
    cart.checkout && cart.checkout.userId === user?.id && cart.scope === user.id && cart.checkout.fingerprint === fingerprint
      ? cart.checkout
      : null;

  function handleRemoveSlot(item) {
    if (activePending?.bookingCode) return;
    dispatch(
      removeSlot({
        subCourt: item.subCourt,
        startMinute: item.startMinute,
      }),
    );
  }

  async function handleCancelHold() {
    if (!activePending?.bookingCode) return;
    setCancellingHold(true);
    setError("");
    try {
      const code = activePending.bookingCode;
      await api(
        `/bookings/group/${encodeURIComponent(code)}/cancel`,
        { method: "PATCH", headers: { "X-Cart-User": user.id } },
      );
      const current = store.getState().cart;
      if (current.scope !== user.id || current.checkout?.bookingCode !== code) return;
      setQrOpen(false);
      dispatch(clearCart());
      navigate(`/bookings?cancelRequested=1&code=${encodeURIComponent(code)}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setCancellingHold(false);
    }
  }

  function handlePaid(paidCode) {
    if (redirectStartedRef.current || store.getState().cart.scope !== user?.id) return;
    redirectStartedRef.current = true;
    dispatch(clearCart());
    redirectTimerRef.current = setTimeout(() => {
      setQrOpen(false);
      navigate(`/bookings?success=1&code=${encodeURIComponent(paidCode)}`);
    }, 900);
  }

  function handleExpired(message) {
    if (store.getState().cart.scope !== user?.id) return;
    dispatch(setCheckout(null));
    setQrOpen(false);
    setError(
      message ||
        "Phiên giữ chỗ thanh toán đã hết hạn. Vui lòng bấm thanh toán lại để tạo mã QR mới.",
    );
  }

  async function submit() {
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
      const created = await api("/bookings", {
        method: "POST",
        headers: { "X-Cart-User": user.id },
        body: {
          courtId: cart.court._id,
          date: cart.date,
          note: note.trim(),
          items: cart.items.map(({ subCourt, startMinute }) => ({
            subCourt,
            startMinute,
          })),
        },
      });
      if (store.getState().cart.scope !== user.id || cartFingerprint(store.getState().cart) !== fingerprint) return;
      if (created.requiresPayment) {
        const nextPending = {
          fingerprint,
          userId: user.id,
          bookingCode: created.bookingCode,
          totalPrice:
            created.payment?.amount ??
            cart.items.reduce((sum, item) => sum + item.price, 0),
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
      navigate(`/bookings?${created.requested ? "requested" : "success"}=1${codeParam}`);
    } catch (err) {
      setError(err.message);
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
  const totalAmount = cart.items.reduce((sum, item) => sum + item.price, 0);
  return (
    <div className="container page-space page-enter">
      {!activePending && <Link
        className="back-link"
        to={`/courts/${cart.court._id}?date=${cart.date}`}
      >
        <ArrowLeft size={16} /> Chọn thêm giờ
      </Link>}
      <div className="page-heading">
        <p className="section-kicker">SẮP XẾP CUỘC CHƠI</p>
        <h1>Kiểm tra lịch đặt</h1>
        <p>Xem lại thông tin trước khi xác nhận đặt sân.</p>
      </div>
      <div className="detail-layout">
        <div className="panel">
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
          <h3>Khung giờ đã chọn</h3>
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
                  disabled={Boolean(activePending)}
                  title={activePending ? "Gửi yêu cầu hủy giữ chỗ trước khi thay đổi" : undefined}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </div>
        </div>
        <aside className="booking-summary">
          <div className="summary-card">
            <span className="summary-label">TÓM TẮT</span>
            <h2>Thông tin thanh toán</h2>
            <div className="summary-line">
              <span>
                {cart.items.length} khung ({formatDuration(cart.items.length)})
              </span>
              <strong>{money(totalAmount)}</strong>
            </div>
            <div className="summary-total">
              <span>Tổng tạm tính</span>
              <strong>{money(totalAmount)}</strong>
            </div>
            <label className="field cart-note-field">
              <span>
                Ghi chú cho chủ sân <small>(không bắt buộc)</small>
              </span>
              <input
                maxLength={200}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Ví dụ: Cần thuê thêm 2 vợt, đến đúng giờ"
              />
            </label>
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
                    className="button button-secondary"
                    onClick={() => setQrOpen(true)}
                  >
                    <QrCode size={15} /> Mở mã QR
                  </button>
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
            {user && !user.emailVerified && !user.phoneVerified && <VerificationPrompt user={user} onVerified={verify} />}
            <button
              type="button"
              className="button button-primary button-wide"
              onClick={submit}
              disabled={busy || Boolean(user && !user.emailVerified && !user.phoneVerified)}
            >
              {busy
                ? "Đang xử lý..."
                : user
                  ? !user.emailVerified && !user.phoneVerified
                    ? "Xác thực để đặt sân"
                    : activePending
                      ? "Mở mã QR thanh toán"
                      : cart.court.bookingRequiresConfirmation
                        ? "Gửi yêu cầu đặt sân"
                        : paymentMeta.configured
                        ? "Thanh toán đặt sân"
                        : "Xác nhận đặt sân"
                  : "Đăng nhập để đặt sân"}
            </button>
            <p className="summary-note">
              {cart.court.bookingRequiresConfirmation && !activePending
                ? "Bạn có thể thanh toán sau khi sân xác nhận lịch và giá."
                : paymentMeta.configured
                ? "Quét mã VietQR để thanh toán ngay tại đây; hệ thống sẽ xác nhận và chuyển sang lịch đặt."
                : "Thanh toán qua mã VietQR ở bước tiếp theo; hệ thống sẽ xác nhận sân khi nhận giao dịch."}
            </p>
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
                holdExpiresAt: activePending.holdExpiresAt,
                paymentStatus: "unpaid",
              }
            : null
        }
        initialPayment={activePending?.initialPayment || null}
        cancellingHold={cancellingHold}
        onClose={() => setQrOpen(false)}
        onPaid={handlePaid}
        onCancelHold={handleCancelHold}
        onExpired={handleExpired}
      />
    </div>
  );
}
