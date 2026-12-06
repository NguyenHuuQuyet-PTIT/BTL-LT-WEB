import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, KeyRound, MailCheck } from "lucide-react";
import { api } from "../lib/api";
import { ErrorNotice } from "../components/Common";

export default function ForgotPassword() {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  async function requestCode(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await api("/auth/forgot-password", {
        method: "POST",
        body: { email },
      });
      setMessage(data.message);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("Mật khẩu nhập lại chưa khớp.");
      return;
    }
    setBusy(true);
    try {
      const data = await api("/auth/reset-password", {
        method: "POST",
        body: { email, code, newPassword },
      });
      setMessage(data.message);
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container auth-page page-enter">
      <div className="auth-card">
        <Link className="back-link" to="/login">
          <ArrowLeft size={16} /> Quay lại đăng nhập
        </Link>
        <div className="auth-heading">
          <span className="auth-mark">
            {done ? <MailCheck size={24} /> : <KeyRound size={24} />}
          </span>
          <h1>{done ? "Khôi phục thành công" : "Quên mật khẩu"}</h1>
          <p>
            {done
              ? "Mật khẩu của bạn đã được cập nhật."
              : step === 1
                ? "Nhập email đã đăng ký để nhận mã OTP 6 số từ Mân Đàn.FC."
                : `Nhập mã 6 số đã gửi tới ${email} và mật khẩu mới.`}
          </p>
        </div>

        {error && <ErrorNotice message={error} />}
        {message && (
          <div className="notice notice-success" role="status">
            {message}
          </div>
        )}

        {done ? (
          <div className="form-stack">
            <Link className="button button-primary button-wide" to="/login">
              Đăng nhập ngay
            </Link>
          </div>
        ) : step === 1 ? (
          <form className="form-stack" onSubmit={requestCode}>
            <label className="field">
              <span>Email đã đăng ký</span>
              <input
                type="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="tenban@gmail.com"
                autoComplete="email"
              />
            </label>
            <button className="button button-primary button-wide" disabled={busy}>
              {busy ? "Đang gửi mã..." : "Gửi mã khôi phục"}
            </button>
          </form>
        ) : (
          <form className="form-stack" onSubmit={resetPassword}>
            <label className="field">
              <span>Mã xác nhận 6 số</span>
              <input
                required
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                placeholder="123456"
              />
            </label>
            <div className="field">
              <label htmlFor="reset-new-password">Mật khẩu mới</label>
              <span className="password-field">
                <input
                  id="reset-new-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="Tối thiểu 8 ký tự"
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
            <label className="field">
              <span>Nhập lại mật khẩu mới</span>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Nhập lại mật khẩu mới"
              />
            </label>
            <button className="button button-primary button-wide" disabled={busy}>
              {busy ? "Đang cập nhật..." : "Đặt lại mật khẩu"}
            </button>
            <button
              type="button"
              className="text-link"
              disabled={busy}
              onClick={requestCode}
            >
              Gửi lại mã OTP
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
