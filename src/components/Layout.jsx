import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import { useSelector } from "react-redux";
import {
  CalendarDays,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import { useAuth } from "../AuthContext";
import BrandIcon from "./BrandIcon";

export function Layout() {
  const { user, logout } = useAuth();
  const count = useSelector((state) => state.cart.items.length);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountMenuRef = useRef(null);
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const navigationType = useNavigationType();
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
        <div className="container footer-inner">
          <Link className="footer-brand" to="/">
            <span className="rainbow-brand">Mân Đàn.FC</span>
          </Link>
          <p>Mỗi cuộc chơi bắt đầu từ một sân phù hợp.</p>
          <span>Đặt sân thể thao dễ dàng hơn.</span>
        </div>
      </footer>
    </>
  );
}
