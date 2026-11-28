import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CalendarDays, Eye, EyeOff } from "lucide-react";
import { useAuth } from "../AuthContext";
import { ErrorNotice } from "../components/Common";
import { api } from "../lib/api";
import BrandIcon from "../components/BrandIcon";

export default function Auth({ register = false, management = false }) {
  const { login, register: createAccount } = useAuth();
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
  useEffect(() => { api("/auth/config").then((data) => setGoogleEnabled(data.googleEnabled)).catch(() => {}); }, []);
  const googleError = {
    existing: "Email này đã có tài khoản. Hãy đăng nhập bằng mật khẩu và xác thực email trước khi dùng Google.",
    management: "Tài khoản Google này chưa có quyền quản lý. Hãy dùng tài khoản chủ sân hoặc quản trị viên.",
    cancelled: "Bạn đã hủy đăng nhập Google.",
    identity: "Không thể xác nhận thông tin từ Google.",
    state: "Phiên đăng nhập Google đã hết hạn. Vui lòng thử lại.",
    unavailable: "Không thể đăng nhập Google lúc này. Vui lòng thử lại.",
  }[params.get("google_error")];
  const next = params.get("next");
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "";
  const otherBase = management ? (register ? "/owner/login" : "/owner/register") : (register ? "/login" : "/register");
  const otherLink = `${otherBase}${safeNext ? `?next=${encodeURIComponent(safeNext)}` : ""}`;
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const account = await (register
        ? createAccount({ ...values, role: management ? "owner" : "customer" })
        : login({ identifier: values.identity, password: values.password }));
      const allowedNext = management
        ? account.role === "admin" ? /^\/admin(?:\/|$)/.test(safeNext) : /^\/owner(?:\/|$)/.test(safeNext)
        : !/^\/(owner|admin)(?:\/|$)/.test(safeNext);
      const destination = safeNext && allowedNext ? safeNext : management ? (account.role === "admin" ? "/admin" : "/owner/stats") : "/";
      navigate(destination, { replace: true });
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
        <Link className="back-link" to="/">
          <ArrowLeft size={16} /> {management ? "Về trang đặt sân" : "Về trang chủ"}
        </Link>
        <div className="auth-heading">
          <span className="auth-mark"><CalendarDays size={24} /></span>
          <h1>{management ? (register ? "Đăng ký chủ sân" : "Đăng nhập quản lý") : (register ? "Bắt đầu cuộc chơi" : "Chào mừng trở lại")}</h1>
          <p>
            {management ? (register ? "Tạo tài khoản để quản lý sân của bạn." : "Dành cho chủ sân và quản trị viên.") : register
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
              <Link className="text-link" to="/forgot-password">
                Quên mật khẩu?
              </Link>
            </div>
          )}
        </form>
        <div className="google-divider"><span>hoặc</span></div>
        {googleEnabled ? <a className="google-signin" href={`/api/auth/google/start?portal=${management ? "management" : "customer"}${safeNext ? `&next=${encodeURIComponent(safeNext)}` : ""}`}><span aria-hidden="true">G</span> Tiếp tục với Google</a> : <><button className="google-signin" type="button" disabled><span aria-hidden="true">G</span> Tiếp tục với Google</button><p className="google-note">Đăng nhập Google sẽ hoạt động sau khi quản trị viên cấu hình.</p></>}
        <p className="auth-switch">
          {register ? "Đã có tài khoản?" : "Bạn chưa có tài khoản?"}{" "}
          <Link to={otherLink}>{register ? "Đăng nhập" : "Đăng ký ngay"}</Link>
        </p>
        <div className="auth-other-portal">
          {management ? "Bạn muốn tìm và đặt sân?" : "Bạn là chủ sân hoặc quản trị viên?"}{" "}
          <Link to={management ? "/" : "/owner"}>
            {management ? "Đến trang đặt sân" : "Vào khu quản lý"} <ArrowRight size={15} />
          </Link>
        </div>
      </div>
  );
  if (!management) return <div className="auth-page page-enter">{card}</div>;
  return (
    <div className="management-auth page-enter">
      <aside className="management-auth-visual">
        <Link className="management-auth-brand" to="/"><BrandIcon /><b className="rainbow-brand rainbow-on-dark">Mân Đàn.FC</b></Link>
        <div className="management-auth-copy"><span className="management-auth-line" /><h2>Một không gian<br />cho người quản lý.</h2><p>Theo dõi sân và lịch đặt của bạn tại một nơi.</p></div>
      </aside>
      <main className="management-auth-main">{card}</main>
    </div>
  );
}
