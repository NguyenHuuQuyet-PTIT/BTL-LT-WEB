import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CalendarDays, Eye, EyeOff } from "lucide-react";
import { useAuth } from "../AuthContext";
import { ErrorNotice } from "../components/Common";
import { api } from "../lib/api";
import BrandIcon from "../components/BrandIcon";
import { portalUrl } from "../lib/portal";
import { consumeGoogleLogin, markGoogleLogin } from "../lib/authSignals";
import { store } from "../store";

function managementDestination(role, next) {
  const isAdmin = role === "admin";
  const home = isAdmin ? "/admin" : "/owner/stats";
  if (!next) return home;

  const { pathname, search, hash } = new URL(next, window.location.origin);
  const allowed = isAdmin ? /^\/admin(?:\/|$)/ : /^\/owner(?:\/|$)/;
  const isAuthPage = /^\/owner\/(?:login|forgot-password)\/?$/i.test(pathname);
  return allowed.test(pathname) && !isAuthPage ? `${pathname}${search}${hash}` : home;
}

export default function Auth({ register = false, management = false }) {
  const { user, loading, login, register: createAccount } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [values, setValues] = useState({
    name: "",
    identity: "",
    phone: "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [googleEnabled, setGoogleEnabled] = useState(false);
  useEffect(() => { if (!management) api("/auth/config").then((data) => setGoogleEnabled(data.googleEnabled)).catch(() => {}); }, [management]);
  useEffect(() => { if (params.get("google_error")) consumeGoogleLogin(); }, [params]);
  const googleError = {
    existing: "Không thể liên kết tài khoản Google này. Hãy dùng tài khoản Google đã liên kết hoặc liên hệ hỗ trợ.",
    management: "Tài khoản Google này chưa có quyền quản lý. Hãy dùng tài khoản chủ sân hoặc quản trị viên.",
    cancelled: "Bạn đã hủy đăng nhập Google.",
    identity: "Không thể xác nhận thông tin từ Google.",
    state: "Phiên đăng nhập Google đã hết hạn. Vui lòng thử lại.",
    unavailable: "Không thể đăng nhập Google lúc này. Vui lòng thử lại.",
    email_unavailable: "Chưa gửi được thư xác nhận. Bạn hãy thử đăng nhập Google lại sau nhé.",
    email_rate: "Thư xác nhận đã được gửi gần đây. Hãy kiểm tra email hoặc thử lại sau một phút.",
  }[params.get("google_error")];
  const next = params.get("next");
  const safeNext = next?.length <= 1000 && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") && !/[\u0000-\u001f\u007f]/.test(next) ? next : "";
  const otherBase = register ? "/login" : "/register";
  const otherLink = `${otherBase}${safeNext ? `?next=${encodeURIComponent(safeNext)}` : ""}`;

  if (management && loading) return (
    <div className="container page-space" aria-busy="true" aria-label="Đang kiểm tra phiên đăng nhập">
      <div className="skeleton skeleton-detail" />
    </div>
  );
  if (management && (user?.role === "owner" || user?.role === "admin")) {
    return <Navigate to={managementDestination(user.role, safeNext)} replace />;
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    consumeGoogleLogin();
    try {
      await (register
        ? createAccount({ ...values, role: "customer" })
        : login({ identifier: values.identity, password: values.password }));
      if (!management) {
        const destination = safeNext && !/^\/(owner|admin)(?:\/|$)/.test(safeNext) ? safeNext : "/";
        navigate(destination, { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const isPhoneIdentity = /^(?:0|\+?84)\d*/.test(values.identity.trim());
  const set = (name) => (event) =>
    setValues((current) => ({ ...current, [name]: event.target.value }));
  const card = (
      <div className={`auth-card${management ? " management-auth-card" : ""}`}>
        {management ? (portalUrl("customer") && <a className="back-link" href={portalUrl("customer")}><ArrowLeft size={16} /> Về trang đặt sân</a>) : <Link className="back-link" to="/"><ArrowLeft size={16} /> Về trang chủ</Link>}
        <div className="auth-heading">
          <span className="auth-mark"><CalendarDays size={24} /></span>
          <h1>{management ? "Đăng nhập quản lý" : (register ? "Bắt đầu cuộc chơi" : "Chào mừng trở lại")}</h1>
          <p>
            {management ? "Dành cho chủ sân và quản trị viên." : register
              ? "Tạo tài khoản để đặt sân và theo dõi lịch chơi."
              : "Đăng nhập để tiếp tục đặt sân cùng Mân Đàn.FC."}
          </p>
        </div>
        {(error || googleError) && <ErrorNotice message={error || googleError} />}
        <form className="form-stack" onSubmit={submit}>
          {register && (
            <label className="field">
              <span>Họ và tên</span>
              <input
                required
                minLength={2}
                maxLength={80}
                value={values.name}
                onChange={set("name")}
                placeholder="Tên của bạn"
                autoComplete="name"
              />
            </label>
          )}
          <label className="field">
            <span>Email hoặc số điện thoại</span>
            <input
              type="text"
              required
              maxLength={254}
              value={values.identity}
              onChange={set("identity")}
              placeholder="Email hoặc số điện thoại"
              autoComplete="username"
            />
          </label>
          {register && !isPhoneIdentity && (
            <label className="field">
              <span>
                Số điện thoại liên hệ <small>(không bắt buộc)</small>
              </span>
              <input
                maxLength={20}
                value={values.phone}
                onChange={set("phone")}
                placeholder="Số điện thoại liên hệ khi đặt sân"
                autoComplete="tel"
              />
            </label>
          )}
          <div className="field">
            <label htmlFor="auth-password">Mật khẩu</label>
            <span className="password-field">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                value={values.password}
                onChange={set("password")}
                placeholder={register ? "Tối thiểu 8 ký tự" : "Nhập mật khẩu"}
                autoComplete={register ? "new-password" : "current-password"}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </div>
          <button className="button button-primary button-wide" disabled={busy}>
            {busy ? "Đang xử lý..." : register ? "Tạo tài khoản" : "Đăng nhập"}
          </button>
          {!register && (
            <div className="auth-forgot-row">
              <Link className="text-link" to={management ? "/owner/forgot-password" : "/forgot-password"}>
                Quên mật khẩu?
              </Link>
            </div>
          )}
        </form>
        {!management && <><div className="google-divider"><span>hoặc</span></div>
        {googleEnabled ? <a className="google-signin" onClick={() => markGoogleLogin(store.getState().cart.scope === "guest")} href={`/api/auth/google/start?portal=customer${safeNext ? `&next=${encodeURIComponent(safeNext)}` : ""}`}><span aria-hidden="true">G</span> Tiếp tục với Google</a> : <><button className="google-signin" type="button" disabled><span aria-hidden="true">G</span> Tiếp tục với Google</button><p className="google-note">Đăng nhập Google sẽ hoạt động sau khi quản trị viên cấu hình.</p></>}
        <p className="auth-switch">
          {register ? "Đã có tài khoản?" : "Bạn chưa có tài khoản?"}{" "}
          <Link to={otherLink}>{register ? "Đăng nhập" : "Đăng ký ngay"}</Link>
        </p></>}
        {!management && !register && <div className="auth-other-portal">
          Bạn là chủ sân hoặc quản trị viên?{" "}
          {portalUrl("management", "/owner/login")
            ? <a href={portalUrl("management", "/owner/login")}>Vào khu quản lý <ArrowRight size={15} /></a>
            : <span>Liên hệ quản trị viên để đăng nhập.</span>}
        </div>}
      </div>
  );
  if (!management) return <div className="auth-page page-enter">{card}</div>;
  return (
    <div className="management-auth page-enter">
      <aside className="management-auth-visual">
        <Link className="management-auth-brand" to="/owner/login"><BrandIcon /><b className="rainbow-brand rainbow-on-dark">Mân Đàn.FC</b></Link>
        <div className="management-auth-copy"><span className="management-auth-line" /><h2>Một không gian<br />cho người quản lý.</h2><p>Theo dõi sân và lịch đặt của bạn tại một nơi.</p></div>
      </aside>
      <main className="management-auth-main">{card}</main>
    </div>
  );
}
