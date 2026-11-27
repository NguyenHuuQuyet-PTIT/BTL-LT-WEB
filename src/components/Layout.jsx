import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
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

export function Layout() {
  const { user, logout } = useAuth();
  const count = useSelector((state) => state.cart.starts.length);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const navigate = useNavigate();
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
      {import.meta.env.VITE_DEMO_MODE === "true" && (
        <div className="demo-banner" role="status">
          Bản xem thử với dữ liệu mẫu. Dữ liệu sẽ được xóa khi dừng ứng dụng.
        </div>
      )}
      <header className="site-header">
        <div className="header-inner container">
          <Link
            className="brand"
            to="/"
            onClick={() => setMenuOpen(false)}
            aria-label="Sân Nhà, về trang chủ"
          >
            <span className="brand-icon">
              <CalendarDays size={21} strokeWidth={2.4} />
            </span>
            <span>
              Sân Nhà<span className="brand-dot">.</span>
            </span>
          </Link>
          <nav
            className={`main-nav ${menuOpen ? "is-open" : ""}`}
            aria-label="Điều hướng chính"
          >
            <NavLink to="/" end onClick={() => setMenuOpen(false)}>
              <Search size={17} /> Tìm sân
            </NavLink>
            <NavLink to="/bookings" onClick={() => setMenuOpen(false)}>
              <CalendarDays size={17} /> Lịch đặt
            </NavLink>
            <NavLink to="/owner/courts" onClick={() => setMenuOpen(false)}>
              Quản lý sân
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
              <div className="account-menu">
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
                    {user.role === "owner" && (
                      <Link
                        to="/owner/stats"
                        onClick={() => setAccountOpen(false)}
                      >
                        Thống kê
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
            Sân Nhà<span>.</span>
          </Link>
          <p>Mỗi cuộc chơi bắt đầu từ một sân phù hợp.</p>
          <span>Đặt sân thể thao dễ dàng hơn.</span>
        </div>
      </footer>
    </>
  );
}
