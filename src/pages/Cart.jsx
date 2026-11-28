import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { ArrowLeft, CalendarDays, ShoppingBag, Trash2 } from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { formatDate, formatDuration, money, time } from "../lib/format";
import { clearCart, removeSlot } from "../store";
import { CourtVisual, ErrorNotice } from "../components/Common";
import { VerificationPrompt } from "../components/VerificationPrompt";

export default function Cart() {
  const cart = useSelector((state) => state.cart);
  const dispatch = useDispatch();
  const { user, verify } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!user) {
      navigate("/login?next=%2Fcart");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/bookings", {
        method: "POST",
        body: {
          courtId: cart.court._id,
          date: cart.date,
          items: cart.items.map(({ subCourt, startMinute }) => ({
            subCourt,
            startMinute,
          })),
        },
      });
      dispatch(clearCart());
      navigate("/bookings?success=1");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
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
          <Link className="button button-primary" to="/">
            Tìm sân ngay
          </Link>
        </div>
      </div>
    );
  const totalAmount = cart.items.reduce((sum, item) => sum + item.price, 0);
  return (
    <div className="container page-space page-enter">
      <Link
        className="back-link"
        to={`/courts/${cart.court._id}?date=${cart.date}`}
      >
        <ArrowLeft size={16} /> Chọn thêm giờ
      </Link>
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
                  className="icon-button"
                  aria-label={`Xóa khung ${item.subCourt} ${time(item.startMinute)}`}
                  onClick={() =>
                    dispatch(
                      removeSlot({
                        subCourt: item.subCourt,
                        startMinute: item.startMinute,
                      }),
                    )
                  }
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
            {error && <ErrorNotice message={error} />}
            {user && !user.emailVerified && !user.phoneVerified && <VerificationPrompt user={user} onVerified={verify} />}
            <button
              className="button button-primary button-wide"
              onClick={submit}
              disabled={busy || Boolean(user && !user.emailVerified && !user.phoneVerified)}
            >
              {busy
                ? "Đang xác nhận..."
                : user
                  ? (!user.emailVerified && !user.phoneVerified ? "Xác thực để đặt sân" : "Xác nhận đặt sân")
                  : "Đăng nhập để đặt sân"}
            </button>
            <p className="summary-note">
              Chưa có thanh toán trực tuyến. Vui lòng liên hệ sân để thanh toán.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
