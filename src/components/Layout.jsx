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
  CheckCircle2,
  ChevronDown,
  Facebook,
  HeartHandshake,
  LogOut,
  Mail,
  Menu,
  Phone,
  Search,
  ShoppingBag,
  Trophy,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { cartFingerprint } from "../lib/pendingCheckout";
import { clearCart, refreshCartScope, store } from "../store";
import BrandIcon from "./BrandIcon";
import AIChatWidget from "./AIChatWidget";
import WeatherForecast from "./WeatherForecast";
import { WeatherProvider } from "./WeatherContext";
import ProjectSupportDialog from "./ProjectSupportDialog";
import "./CustomerNavigation.css";

export function Layout() {
  return <WeatherProvider><CustomerLayout /></WeatherProvider>;
}

function CustomerLayout() {
  const { user, logout } = useAuth();
  const cart = useSelector((state) => state.cart);
  const count = cart.items.length;
  const dispatch = useDispatch();
  const fingerprint = cartFingerprint(cart);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [googleNotice, setGoogleNotice] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const accountMenuRef = useRef(null);
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (state?.googleVerifiedElsewhere) setGoogleNotice(true);
  }, [state]);
  useEffect(() => {
    const pending = cart.checkout;
    if (!user?.id || !fingerprint || cart.scope !== user.id || pending?.userId !== user.id || pending.fingerprint !== fingerprint) return;
    let active = true;
    let checking = false;
    async function syncPayment() {
      if (!active || checking) return;
      checking = true;
      try {
        const payment = await api(`/bookings/group/${encodeURIComponent(pending.bookingCode)}/payment`, { portal: "customer", headers: { "X-Cart-User": user.id } });
        if (!active || payment.paymentStatus !== "paid" || payment.status !== "confirmed") return;
        const current = store.getState().cart;
        if (current.scope !== user.id || current.checkout?.bookingCode !== pending.bookingCode || cartFingerprint(current) !== fingerprint) return;
        dispatch(clearCart());
        if (pathname === "/cart") navigate(`/bookings?success=1&code=${encodeURIComponent(pending.bookingCode)}`);
      } catch (error) {
        if (active && [404, 410].includes(error.status)) refreshCartScope(user.id);
      } finally {
        checking = false;
      }
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") syncPayment();
    };
    syncPayment();
    const timer = setInterval(syncPayment, 3000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user?.id, fingerprint, cart.scope, cart.checkout?.bookingCode, pathname, dispatch, navigate]);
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
      {googleNotice && <div className="google-confirmed-toast" role="status">
        <CheckCircle2 size={18} /><span>Đã xác nhận email. Quay lại trình duyệt đã bắt đầu đăng nhập hoặc <Link className="text-link" to="/login" onClick={() => setGoogleNotice(false)}>đăng nhập bằng Google tại đây</Link>.</span>
        <button type="button" aria-label="Đóng thông báo" onClick={() => setGoogleNotice(false)}><X size={16} /></button>
      </div>}
      <header className="site-header customer-header">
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
            id="customer-navigation"
            className={`main-nav ${menuOpen ? "is-open" : ""}`}
            aria-label="Điều hướng chính"
          >
            <NavLink
              className="customer-nav-link"
              data-topic="courts"
              to="/"
              end
              state={{ restoreHome: true }}
              onClick={() => setMenuOpen(false)}
            >
              <span className="customer-nav-icon"><Search size={17} aria-hidden="true" /></span><span className="customer-nav-label">Tìm sân</span>
            </NavLink>
            <NavLink className="customer-nav-link" data-topic="community" to="/community" onClick={() => setMenuOpen(false)}>
              <span className="customer-nav-icon"><UsersRound size={17} aria-hidden="true" /></span><span className="customer-nav-label">Tìm đồng đội</span>
            </NavLink>
            <NavLink className="customer-nav-link" data-topic="bookings" to="/bookings" onClick={() => setMenuOpen(false)}>
              <span className="customer-nav-icon"><CalendarDays size={17} aria-hidden="true" /></span><span className="customer-nav-label">Lịch đặt</span>
            </NavLink>
            <NavLink className="customer-nav-link" data-topic="tournaments" to="/tournaments" onClick={() => setMenuOpen(false)}>
              <span className="customer-nav-icon"><Trophy size={17} aria-hidden="true" /></span><span className="customer-nav-label">Giải đấu</span>
            </NavLink>
            <div className="weather-desktop"><WeatherForecast /></div>
            <button type="button" className="customer-nav-link project-support-trigger" data-topic="support"
              aria-haspopup="dialog" onClick={() => setSupportOpen(true)}>
              <span className="customer-nav-icon"><HeartHandshake size={17} aria-hidden="true" /></span>
              <span className="customer-nav-label">Ủng hộ dự án</span>
            </button>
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
            <div className="weather-mobile"><WeatherForecast /></div>
            <button type="button" className="project-support-mobile" aria-label="Ủng hộ dự án" aria-haspopup="dialog"
              onClick={() => { setMenuOpen(false); setSupportOpen(true); }}>
              <HeartHandshake size={19} aria-hidden="true" />
            </button>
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
                    <Link to="/teams" onClick={() => setAccountOpen(false)}>
                      <UsersRound size={16} /> Đội nhóm
                    </Link>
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
              aria-controls="customer-navigation"
              aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
            >
              {menuOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <ProjectSupportDialog key={user?.id || "guest"} scope={user?.id || "guest"}
        open={supportOpen} onClose={() => setSupportOpen(false)} defaultName={user?.name} />
      <main>
        <Outlet />
      </main>
      <AIChatWidget />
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
              <span className="footer-credit">© Quyết DEV PTIT</span>
            </div>
            <nav className="footer-links" aria-label="Khám phá">
              <h3>Khám phá</h3>
              <Link to="/" state={{ restoreHome: true }}>Tìm sân</Link>
              <Link to="/cart">Giỏ đặt sân</Link>
              <Link to="/bookings">Lịch đặt của bạn</Link>
              <Link to="/community">Tìm đồng đội</Link>
            </nav>
            <nav className="footer-links" aria-label="Tài khoản">
              <h3>Tài khoản</h3>
              <Link to="/account">Thông tin tài khoản</Link>
              <Link to="/login">Đăng nhập</Link>
            </nav>
            <div className="footer-links footer-contact">
              <h3>Liên hệ</h3>
              <div className="footer-social">
                <a href="tel:0989287807" aria-label="Gọi 0989 287 807" title="Gọi 0989 287 807"><Phone size={20} aria-hidden="true" /></a>
                <a href="mailto:quyetnguyen15112007@gmail.com" aria-label="Gửi email" title="Gửi email"><Mail size={20} aria-hidden="true" /></a>
                <a href="https://www.facebook.com/nguyen.huu.quyet.2007" target="_blank" rel="noopener noreferrer" aria-label="Facebook" title="Facebook"><Facebook size={20} aria-hidden="true" /></a>
                <a href="https://zalo.me/0989287807" target="_blank" rel="noopener noreferrer" aria-label="Zalo" title="Zalo"><img src="/images/zalo-icon.svg" alt="" /></a>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
