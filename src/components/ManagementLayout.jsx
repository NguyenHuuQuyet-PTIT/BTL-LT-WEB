import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { BarChart3, CalendarClock, ClipboardList, LayoutDashboard, LogOut, Menu, Store, TrendingUp, Trophy, UserRound, Users, X } from "lucide-react";
import { useAuth } from "../AuthContext";
import BrandIcon from "./BrandIcon";
import { ManagementNotifications } from "./ManagementNotifications";
import { portalUrl } from "../lib/portal";
import AIChatWidget from "./AIChatWidget";
import { WeatherProvider } from "./WeatherContext";
import WeatherForecast from "./WeatherForecast";

export function ManagementLayout() {
  return <WeatherProvider><ManagementShell /></WeatherProvider>;
}

function ManagementShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const links = user.role === "admin"
    ? [
        ["/admin", "Tổng quan", LayoutDashboard],
        ["/admin/revenue", "Doanh thu", TrendingUp],
        ["/admin/courts", "Danh sách sân", Store],
        ["/admin/schedule", "Lịch & khóa giờ", CalendarClock],
        ["/admin/bookings", "Lịch đặt", ClipboardList],
        ["/admin/tournaments", "Giải đấu", Trophy],
        ["/admin/users", "Tài khoản", Users],
        ["/admin/account", "Tài khoản của tôi", UserRound],
      ]
    : [
        ["/owner/stats", "Tổng quan", BarChart3],
        ["/owner/revenue", "Doanh thu", TrendingUp],
        ["/owner/courts", "Sân của tôi", Store],
        ["/owner/schedule", "Lịch & khóa giờ", CalendarClock],
        ["/owner/bookings", "Lịch đặt", ClipboardList],
        ["/owner/tournaments", "Giải đấu", Trophy],
        ["/owner/account", "Tài khoản của tôi", UserRound],
      ];

  async function handleLogout() {
    try {
      await logout();
      navigate("/owner/login", { replace: true });
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="management-shell">
      <aside className="management-sidebar">
        <div className="management-sidebar-head">
          <Link className="management-brand" to={user.role === "admin" ? "/admin" : "/owner/stats"}>
            <BrandIcon />
            <span><b className="rainbow-brand rainbow-on-dark">Mân Đàn.FC</b><small>KHU QUẢN LÝ</small></span>
          </Link>
          <button className="management-menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? "Đóng menu quản lý" : "Mở menu quản lý"} aria-expanded={menuOpen}>
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        <div className={`management-sidebar-content${menuOpen ? " is-open" : ""}`}>
          <p className="management-nav-label">KHÔNG GIAN LÀM VIỆC</p>
          <nav className="management-nav" aria-label="Điều hướng quản lý">
            {links.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === "/admin"} onClick={() => setMenuOpen(false)}>
                <Icon size={19} /> {label}
              </NavLink>
            ))}
          </nav>
          <div className="management-sidebar-bottom">
            {portalUrl("customer") && <a href={portalUrl("customer")}>Về trang đặt sân</a>}
            <button onClick={handleLogout}><LogOut size={18} /> Đăng xuất</button>
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
      </aside>
      <div className="management-body">
        <header className="management-topbar">
          <div><span>Không gian quản lý</span><strong>{user.role === "admin" ? "Quản trị hệ thống" : "Chủ sân"}</strong></div>
          <div className="management-top-actions"><div className="management-weather"><WeatherForecast /></div><ManagementNotifications user={user} /><div className="management-account"><span className="avatar">{user.name.charAt(0).toUpperCase()}</span><div><strong>{user.name}</strong><small>{user.role === "admin" ? "Quản trị viên" : "Chủ sân"}</small></div></div></div>
        </header>
        <main className="management-content"><Outlet /></main>
      </div>
      <AIChatWidget key={user?.id || "guest"} />
    </div>
  );
}
