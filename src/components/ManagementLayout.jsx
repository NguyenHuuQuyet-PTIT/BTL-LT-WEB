import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ArrowUpRight, CalendarClock, ChevronRight, ClipboardList, LayoutDashboard, LogOut, Menu, Store, TicketPercent, TrendingUp, Trophy, UserRound, Users, X } from "lucide-react";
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
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const admin = user.role === "admin";
  const base = admin ? "/admin" : "/owner";
  const home = admin ? base : `${base}/stats`;
  const customerUrl = portalUrl("customer");
  const role = admin ? "Quản trị hệ thống" : "Quản lý sân";
  const sections = [
    ["Phân tích", [[home, "Tổng quan", LayoutDashboard], [`${base}/revenue`, "Doanh thu", TrendingUp]]],
    ["Vận hành", [
      [`${base}/courts`, admin ? "Danh sách sân" : "Sân của tôi", Store],
      [`${base}/schedule`, "Lịch & khóa giờ", CalendarClock],
      [`${base}/bookings`, "Lịch đặt", ClipboardList],
      ...(admin ? [[`${base}/coupons`, "Mã giảm giá", TicketPercent]] : []),
      [`${base}/tournaments`, "Giải đấu", Trophy],
    ]],
    ["Tài khoản", [
      ...(admin ? [[`${base}/users`, "Tài khoản", Users]] : []),
      [`${base}/account`, "Tài khoản của tôi", UserRound],
    ]],
  ];
  const current = sections.flatMap(([, links]) => links).find(([to]) =>
    pathname === to || (to !== home && pathname.startsWith(`${to}/`)));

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
      <aside className="management-sidebar" onKeyDown={(event) => {
        if (event.key === "Escape") setMenuOpen(false);
      }}>
        <div className="management-sidebar-head">
          <Link className="management-brand" to={home} onClick={() => setMenuOpen(false)}>
            <BrandIcon />
            <span><b>Mân Đàn.FC</b><small>{admin ? "Quản trị viên" : "Chủ sân"}</small></span>
          </Link>
          <button type="button" className="management-menu-toggle" onClick={() => setMenuOpen((value) => !value)} aria-label={menuOpen ? "Đóng menu quản lý" : "Mở menu quản lý"} aria-expanded={menuOpen} aria-controls="management-navigation">
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        <div id="management-navigation" className={`management-sidebar-content${menuOpen ? " is-open" : ""}`}>
          <nav className="management-nav" aria-label="Điều hướng quản lý">
            {sections.map(([title, links]) => (
              <div className="management-nav-group" key={title}>
                <p className="management-nav-label">{title}</p>
                {links.map(([to, label, Icon]) => (
                  <NavLink key={to} to={to} end={to === home} onClick={() => setMenuOpen(false)}>
                    <Icon size={18} aria-hidden="true" /><span>{label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="management-sidebar-bottom">
            {customerUrl && <a href={customerUrl}><ArrowUpRight size={17} aria-hidden="true" /> Về trang đặt sân</a>}
            <button type="button" onClick={handleLogout}><LogOut size={18} aria-hidden="true" /> Đăng xuất</button>
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
      </aside>
      <div className="management-body">
        <header className="management-topbar">
          <div className="management-crumb"><span>{role}</span>{current && <><ChevronRight size={14} aria-hidden="true" /><strong>{current[1]}</strong></>}</div>
          <div className="management-top-actions">
            <div className="management-weather"><WeatherForecast /></div>
            <ManagementNotifications user={user} />
            <Link className="management-account" to={`${base}/account`} aria-label={`Tài khoản ${user.name}`}>
              <span className="avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
              <div><strong>{user.name}</strong><small>{admin ? "Quản trị viên" : "Chủ sân"}</small></div>
            </Link>
          </div>
        </header>
        <main className="management-content"><Outlet /></main>
      </div>
      <AIChatWidget key={user?.id || "guest"} />
    </div>
  );
}
