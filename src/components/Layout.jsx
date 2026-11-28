import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Facebook,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  Phone,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { PENDING_CHECKOUT_KEY, cartFingerprint, loadPendingCheckout, savePendingCheckout } from "../lib/pendingCheckout";
import { clearCart, store } from "../store";
import BrandIcon from "./BrandIcon";

export function Layout() {
  const { user, logout } = useAuth();
  const cart = useSelector((state) => state.cart);
  const count = cart.items.length;
  const dispatch = useDispatch();
  const fingerprint = cartFingerprint(cart);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountMenuRef = useRef(null);
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (!user?.id || !fingerprint) return;
    let active = true;
    let checking = false;
    async function syncPayment() {
      const pending = loadPendingCheckout(fingerprint);
      if (!active || checking || !pending || (pending.userId && pending.userId !== user.id)) return;
      checking = true;
      try {
        const payment = await api(`/bookings/group/${encodeURIComponent(pending.bookingCode)}/payment`, { portal: "customer" });
        if (!active || payment.paymentStatus !== "paid" || payment.status !== "confirmed") return;
        const current = loadPendingCheckout(fingerprint);
        if (current?.bookingCode !== pending.bookingCode || current?.userId !== pending.userId || cartFingerprint(store.getState().cart) !== fingerprint) return;
        savePendingCheckout(null);
        dispatch(clearCart());
        if (pathname === "/cart") navigate(`/bookings?success=1&code=${encodeURIComponent(pending.bookingCode)}`);
      } catch {
        /* Keep the cart until the server confirms payment. */
      } finally {
        checking = false;
      }
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") syncPayment();
    };
    const onStorage = (event) => {
      if (event.key === PENDING_CHECKOUT_KEY) syncPayment();
    };
    syncPayment();
    const timer = setInterval(syncPayment, 3000);
    window.addEventListener("focus", onVisible);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user?.id, fingerprint, pathname, dispatch, navigate]);
  useEffect(() => {
    const preserveHome =
      pathname === "/" &&
      !state?.resetTop &&
      (navigationType === "POP" || Boolean(state?.restoreHome));
    if (!preserveHome) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    setAccountOpen(false);
    setMenuOpen(false);
  }, [pathname, navigationType, state]);
  useEffect(() => {
    if (!accountOpen) return;
    function onPointerDown(event) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target)) {
        setAccountOpen(false);
      }
    }
    function onKeyDown(event) {
      if (event.key === "Escape") setAccountOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [accountOpen]);
  async function handleLogout() {
    try {
      await logout();
      setAccountOpen(false);
      setMenuOpen(false);
      navigate("/");
    } catch {
      /* Keep the current session when the server is unavailable. */
    }
  }
  return (
    <>
      <header className="site-header">
        <div className="header-inner container">
          <Link
            className="brand"
            to="/"
            state={{ resetTop: true }}
            onClick={() => {
              setMenuOpen(false);
              if (pathname === "/") window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            aria-label="Mân Đàn.FC, về trang chủ"
          >
            <BrandIcon />
            <span className="rainbow-brand">Mân Đàn.FC</span>
          </Link>
          <nav
            className={`main-nav ${menuOpen ? "is-open" : ""}`}
            aria-label="Điều hướng chính"
          >
            <NavLink
              to="/"
              end
              state={{ restoreHome: true }}
              onClick={() => setMenuOpen(false)}
            >
              <Search size={17} /> Tìm sân
            </NavLink>
            <NavLink to="/bookings" onClick={() => setMenuOpen(false)}>
              <CalendarDays size={17} /> Lịch đặt
            </NavLink>
            <NavLink to="/owner" onClick={() => setMenuOpen(false)}>
              Khu quản lý
            </NavLink>
            {!user && (
              <Link
                className="mobile-login"
                to="/login"
                onClick={() => setMenuOpen(false)}
              >
                Đăng nhập
              </Link>
            )}
          </nav>
          <div className="header-actions">
            <Link
              className="cart-link"
              to="/cart"
              aria-label={`Giỏ đặt sân, ${count} khung giờ`}
            >
              <ShoppingBag size={20} />
              {count > 0 && <span>{count}</span>}
            </Link>
            {user ? (
              <div className="account-menu" ref={accountMenuRef}>
                <button
                  className="account-button"
                  onClick={() => setAccountOpen(!accountOpen)}
                  aria-expanded={accountOpen}
                >
                  <span className="avatar">
                    {user.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="account-name">
                    {user.name.split(" ").slice(-1)[0]}
                  </span>
                  <ChevronDown size={15} />
                </button>
                {accountOpen && (
                  <div className="account-dropdown">
                    <Link to="/account" onClick={() => setAccountOpen(false)}>
                      <UserRound size={16} /> Tài khoản
                    </Link>
                    {(user.role === "owner" || user.role === "admin") && (
                      <Link
                        to="/owner"
                        onClick={() => setAccountOpen(false)}
                      >
                        Khu quản lý
                      </Link>
                    )}
                    <button onClick={handleLogout}>
                      <LogOut size={16} /> Đăng xuất
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link className="button button-primary header-login" to="/login">
                <UserRound size={17} /> Đăng nhập
              </Link>
            )}
            <button
              className="menu-toggle icon-button"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
            >
              {menuOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-content">
          <div className="footer-invitation">
            <div>
              <p>HẸN BẠN Ở SÂN</p>
              <h2>Sẵn sàng cho cuộc chơi tiếp theo?</h2>
            </div>
            <Link className="footer-find" to="/" state={{ restoreHome: true }}>
              Tìm sân phù hợp <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
          <div className="footer-columns">
            <div className="footer-about">
              <Link className="footer-brand" to="/" aria-label="Mân Đàn.FC, về trang chủ">
                <BrandIcon /><span className="rainbow-brand">Mân Đàn.FC</span>
              </Link>
              <p>Tìm địa điểm, chọn khung giờ và sắp xếp những cuộc hẹn thể thao theo cách của bạn.</p>
            </div>
            <nav className="footer-links" aria-label="Khám phá">
              <h3>Khám phá</h3>
              <Link to="/" state={{ restoreHome: true }}>Tìm sân</Link>
              <Link to="/cart">Giỏ đặt sân</Link>
              <Link to="/bookings">Lịch đặt của bạn</Link>
            </nav>
            <nav className="footer-links" aria-label="Tài khoản">
              <h3>Tài khoản</h3>
              <Link to="/account">Thông tin tài khoản</Link>
              <Link to="/login">Đăng nhập</Link>
              <Link to="/owner">Khu quản lý sân</Link>
            </nav>
            <div className="footer-links footer-contact">
              <h3>Liên hệ</h3>
              <a href="tel:0989287807"><Phone size={15} aria-hidden="true" /> 0989 287 807</a>
              <a href="mailto:quyetnguyen15112007@gmail.com"><Mail size={15} aria-hidden="true" /> quyetnguyen15112007@gmail.com</a>
              <div className="footer-social">
                <a href="https://www.facebook.com/nguyen.huu.quyet.2007" target="_blank" rel="noopener noreferrer"><Facebook size={15} aria-hidden="true" /> Facebook</a>
                <a href="https://zalo.me/0989287807" target="_blank" rel="noopener noreferrer"><MessageCircle size={15} aria-hidden="true" /> Zalo</a>
              </div>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Mân Đàn.FC</span>
            <span>Mỗi cuộc chơi bắt đầu từ một sân phù hợp.</span>
          </div>
        </div>
      </footer>
    </>
  );
}
