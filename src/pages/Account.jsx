import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, KeyRound, UsersRound } from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { ErrorNotice } from "../components/Common";
import { VerificationPrompt } from "../components/VerificationPrompt";
import "../social.css";

export default function Account({ management = false }) {
  const { user, updateProfile, verify } = useAuth();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email || "");
  const [phone, setPhone] = useState(user.phone || "");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  const [hasPassword, setHasPassword] = useState(true);
  const [pwValues, setPwValues] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [showPw, setShowPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

  useEffect(() => {
    setName(user.name);
    setEmail(user.email || "");
    setPhone(user.phone || "");
  }, [user.name, user.email, user.phone]);
  useEffect(() => {
    let active = true;
    api("/auth/me")
      .then((data) => {
        if (active && typeof data.user?.hasPassword === "boolean") {
          setHasPassword(data.user.hasPassword);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  async function submitPassword(event) {
    event.preventDefault();
    setPwError("");
    setPwSuccess("");
    if (pwValues.newPassword !== pwValues.confirm) {
      setPwError("Mật khẩu mới nhập lại chưa khớp.");
      return;
    }
    setPwBusy(true);
    try {
      const res = await api("/auth/change-password", {
        method: "POST",
        body: {
          ...(hasPassword ? { currentPassword: pwValues.currentPassword } : {}),
          newPassword: pwValues.newPassword,
        },
      });
      setHasPassword(true);
      setPwValues({ currentPassword: "", newPassword: "", confirm: "" });
      setPwSuccess(res.message);
    } catch (err) {
      setPwError(err.message);
    } finally {
      setPwBusy(false);
    }
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess(false);
    try {
      await updateProfile({
        name,
        phone,
        ...(!user.email && email.trim() ? { email } : {}),
      });
      setSuccess(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container page-space narrow-page page-enter">
      <Link className="back-link" to={management ? (user.role === "admin" ? "/admin" : "/owner/stats") : "/"}>
        <ArrowLeft size={16} /> {management ? "Tổng quan quản lý" : "Trang chủ"}
      </Link>
      <div className="page-heading">
        <h1>Tài khoản của bạn</h1>
        <p>Cập nhật thông tin liên hệ và phương thức đăng nhập.</p>
      </div>
      {!management && (
        <section className="panel team-account-entry">
          <div>
            <UsersRound size={20} />
            <span>
              <strong>Đội nhóm</strong>
              <small>Thêm bạn chơi, trò chuyện và theo dõi chi phí chung.</small>
            </span>
          </div>
          <Link className="button button-secondary" to="/teams">Mở đội nhóm</Link>
        </section>
      )}
      <form className="panel form-stack" onSubmit={submit}>
        {error && <ErrorNotice message={error} />}
        {success && (
          <div className="notice notice-success" role="status">
            Đã cập nhật thông tin tài khoản.
          </div>
        )}
        <label className="field">
          <span>Họ và tên</span>
          <input
            required
            minLength={2}
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field">
          <span>
            Email {!user.email && <small>(có thể thêm một lần để đăng nhập)</small>}
          </span>
          <input
            type="email"
            maxLength={254}
            value={user.email || email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Ví dụ: tenban@gmail.com"
            disabled={Boolean(user.email)}
          />
        </label>
        <label className="field">
          <span>Số điện thoại</span>
          <input
            maxLength={20}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="Ví dụ: 0912345678"
          />
          <small>
            Thêm số điện thoại hợp lệ để có thể dùng số điện thoại thay email khi đăng nhập bằng mật khẩu.
          </small>
        </label>
        <div className="form-actions">
          <button className="button button-primary" disabled={busy}>
            {busy ? "Đang lưu..." : "Lưu thay đổi"}
          </button>
        </div>
      </form>
      {!user.emailVerified && !user.phoneVerified && <VerificationPrompt user={user} onVerified={verify} />}
      <form className="panel form-stack account-password-panel" onSubmit={submitPassword}>
        <div className="account-pw-head">
          <KeyRound size={20} />
          <div>
            <h2>{hasPassword ? "Đổi mật khẩu" : "Tạo mật khẩu đăng nhập"}</h2>
            <p>
              {hasPassword
                ? "Cập nhật mật khẩu mới cho tài khoản của bạn."
                : "Tài khoản Google chưa có mật khẩu. Tạo mật khẩu để đăng nhập bằng email hoặc SĐT."}
            </p>
          </div>
        </div>
        {pwError && <ErrorNotice message={pwError} />}
        {pwSuccess && (
          <div className="notice notice-success" role="status">
            {pwSuccess}
          </div>
        )}
        {hasPassword && (
          <div className="field">
            <label htmlFor="account-current-pw">Mật khẩu hiện tại</label>
            <span className="password-field">
              <input
                id="account-current-pw"
                type={showPw ? "text" : "password"}
                required
                maxLength={72}
                autoComplete="current-password"
                value={pwValues.currentPassword}
                onChange={(event) =>
                  setPwValues((current) => ({ ...current, currentPassword: event.target.value }))
                }
                placeholder="Nhập mật khẩu hiện tại"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                aria-label={showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </div>
        )}
        <div className="form-grid">
          <label className="field">
            <span>Mật khẩu mới</span>
            <input
              type={showPw ? "text" : "password"}
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              value={pwValues.newPassword}
              onChange={(event) =>
                setPwValues((current) => ({ ...current, newPassword: event.target.value }))
              }
              placeholder="Tối thiểu 8 ký tự"
            />
          </label>
          <label className="field">
            <span>Nhập lại mật khẩu mới</span>
            <input
              type={showPw ? "text" : "password"}
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              value={pwValues.confirm}
              onChange={(event) =>
                setPwValues((current) => ({ ...current, confirm: event.target.value }))
              }
              placeholder="Nhập lại mật khẩu mới"
            />
          </label>
        </div>
        <div className="form-actions">
          <button className="button button-secondary" disabled={pwBusy}>
            {pwBusy ? "Đang cập nhật..." : hasPassword ? "Cập nhật mật khẩu" : "Tạo mật khẩu"}
          </button>
        </div>
      </form>
    </div>
  );
}
