import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useAuth } from "../AuthContext";
import { ErrorNotice } from "../components/Common";

export default function Auth({ register = false }) {
  const { login, register: createAccount } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [values, setValues] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: "customer",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const next = params.get("next");
  const destination =
    next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  const otherLink = `${register ? "/login" : "/register"}${next ? `?next=${encodeURIComponent(destination)}` : ""}`;
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await (register
        ? createAccount(values)
        : login({ email: values.email, password: values.password }));
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const set = (name) => (event) =>
    setValues((current) => ({ ...current, [name]: event.target.value }));
  return (
    <div className="auth-page page-enter">
      <div className="auth-card">
        <Link className="back-link" to="/">
          <ArrowLeft size={16} /> Về trang chủ
        </Link>
        <div className="auth-heading">
          <span className="auth-mark">S</span>
          <h1>{register ? "Bắt đầu cuộc chơi" : "Chào mừng trở lại"}</h1>
          <p>
            {register
              ? "Tạo tài khoản để đặt sân và theo dõi lịch chơi."
              : "Đăng nhập để tiếp tục đặt sân cùng Sân Nhà."}
          </p>
        </div>
        {error && <ErrorNotice message={error} />}
        <form className="form-stack" onSubmit={submit}>
          {register && (
            <>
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
              <label className="field">
                <span>
                  Số điện thoại <small>(không bắt buộc)</small>
                </span>
                <input
                  maxLength={20}
                  value={values.phone}
                  onChange={set("phone")}
                  placeholder="Số điện thoại liên hệ"
                  autoComplete="tel"
                />
              </label>
            </>
          )}
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              required
              maxLength={254}
              value={values.email}
              onChange={set("email")}
              placeholder="ban@example.com"
              autoComplete="email"
            />
          </label>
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
          {register && (
            <fieldset className="role-field">
              <legend>Bạn sử dụng Sân Nhà để</legend>
              <label>
                <input
                  type="radio"
                  name="role"
                  value="customer"
                  checked={values.role === "customer"}
                  onChange={set("role")}
                />{" "}
                Đặt sân
              </label>
              <label>
                <input
                  type="radio"
                  name="role"
                  value="owner"
                  checked={values.role === "owner"}
                  onChange={set("role")}
                />{" "}
                Quản lý sân
              </label>
            </fieldset>
          )}
          <button className="button button-primary button-wide" disabled={busy}>
            {busy ? "Đang xử lý..." : register ? "Tạo tài khoản" : "Đăng nhập"}
          </button>
        </form>
        <p className="auth-switch">
          {register ? "Đã có tài khoản?" : "Bạn chưa có tài khoản?"}{" "}
          <Link to={otherLink}>{register ? "Đăng nhập" : "Đăng ký ngay"}</Link>
        </p>
      </div>
    </div>
  );
}
