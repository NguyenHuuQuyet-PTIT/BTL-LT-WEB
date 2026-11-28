import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, KeyRound, Mail, MailCheck, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { portalUrl } from "../lib/portal";
import { ErrorNotice } from "../components/Common";
import BrandIcon from "../components/BrandIcon";
import OtpInput from "../components/OtpInput";
import "./ForgotPasswordManagement.css";

const STEPS = [
  { id: 1, label: "Email", title: "Kiểm tra email quản lý", desc: "Xác nhận email đã được cấp quyền trong hệ thống." },
  { id: 2, label: "Mã OTP", title: "Xác thực mã bảo mật", desc: "Nhập 6 chữ số OTP gửi về hộp thư Gmail của bạn." },
  { id: 3, label: "Mật khẩu", title: "Thiết lập mật khẩu mới", desc: "Cập nhật mật khẩu mới theo quy trình một chiều." },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateEmailFormat(value) {
  const trimmed = value.trim();
  if (!trimmed) return "Vui lòng nhập địa chỉ email.";
  if (/\s/.test(trimmed) || trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
    return "Email không đúng định dạng (ví dụ: tenban@gmail.com).";
  }
  return "";
}

export default function ForgotPassword({ management = false }) {
  const [searchParams] = useSearchParams();
  // Nhận sẵn email từ ?email=... khi được tự động chuyển hướng từ cổng khác sang.
  const initialEmail = (searchParams.get("email") || "").trim().slice(0, 254);
  const portal = management ? "management" : "customer";
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [redirectInfo, setRedirectInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  // Đếm ngược 3 giây rồi tự động chuyển sang trang quên mật khẩu đúng với vai trò tài khoản.
  useEffect(() => {
    if (!redirectInfo?.url) return undefined;
    if (redirectInfo.seconds <= 0) {
      window.location.assign(redirectInfo.url);
      return undefined;
    }
    const timer = setTimeout(() => {
      setRedirectInfo((prev) => (prev ? { ...prev, seconds: prev.seconds - 1 } : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [redirectInfo]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step !== 1 || !email) return undefined;
    const formatIssue = validateEmailFormat(email);
    if (!formatIssue) {
      setEmailError("");
      return undefined;
    }
    const timer = setTimeout(() => setEmailError(formatIssue), 300);
    return () => clearTimeout(timer);
  }, [email, step]);

  async function requestCode(event) {
    event?.preventDefault();
    const trimmedEmail = email.trim();
    const formatIssue = validateEmailFormat(trimmedEmail);
    if (formatIssue) {
      setEmailError(formatIssue);
      setError("");
      setMessage("");
      setRedirectInfo(null);
      return;
    }
    setEmailError("");
    setRedirectInfo(null);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await api("/auth/forgot-password", {
        method: "POST",
        portal,
        body: { email: trimmedEmail, portal },
      });
      if (data.email) setEmail(data.email);
      setCode("");
      setCodeError("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError("");
      setConfirmError("");
      setCooldown(60);
      setMessage(data.message || "Đã gửi mã xác nhận 6 số đến email của bạn.");
      setStep((current) => Math.max(current, 2));
    } catch (err) {
      // Nếu email thuộc vai trò của cổng kia, báo lỗi và tự động chuyển hướng kèm sẵn email.
      if (err.code === "WRONG_PORTAL_MANAGEMENT" || err.code === "WRONG_PORTAL_CUSTOMER") {
        const targetPortal = err.code === "WRONG_PORTAL_MANAGEMENT" ? "management" : "customer";
        const targetPath = targetPortal === "management" ? "/owner/forgot-password" : "/forgot-password";
        const url = portalUrl(targetPortal, `${targetPath}?email=${encodeURIComponent(trimmedEmail)}`);
        setError(err.message);
        if (url) {
          setRedirectInfo({
            url,
            label: targetPortal === "management" ? "trang quên mật khẩu quản lý" : "trang quên mật khẩu khách hàng",
            cta: targetPortal === "management" ? "Chuyển sang trang quản lý ngay" : "Chuyển sang trang khách hàng ngay",
            seconds: 3,
          });
        }
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event, submittedCode = code) {
    event?.preventDefault();
    if (busy) return;
    if (!/^\d{6}$/.test(submittedCode)) {
      setCodeError("Vui lòng nhập đủ 6 chữ số mã xác nhận.");
      setError("");
      return;
    }
    setCodeError("");
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await api("/auth/forgot-password/verify", {
        method: "POST",
        portal,
        body: { email: email.trim(), code: submittedCode, portal },
      });
      setMessage(data.message || "Mã xác nhận hợp lệ. Vui lòng nhập mật khẩu mới.");
      setStep((current) => Math.max(current, 3));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    let hasIssue = false;
    if (newPassword.length < 8) {
      setPasswordError("Mật khẩu mới cần có ít nhất 8 ký tự.");
      hasIssue = true;
    } else {
      setPasswordError("");
    }
    if (newPassword !== confirmPassword) {
      setConfirmError("Mật khẩu nhập lại chưa khớp.");
      hasIssue = true;
    } else {
      setConfirmError("");
    }
    if (hasIssue) return;

    setBusy(true);
    try {
      const data = await api("/auth/reset-password", {
        method: "POST",
        portal,
        body: { email: email.trim(), code, newPassword, portal },
      });
      setMessage(data.message);
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const subtitle = done
    ? "Mật khẩu của bạn đã được cập nhật."
    : step === 1
      ? management
        ? "Nhập email chủ sân hoặc quản trị viên để nhận mã xác nhận 6 số."
        : "Nhập email đã đăng ký trong hệ thống để nhận mã xác nhận 6 số."
      : step === 2
        ? `Nhập mã xác nhận 6 số đã gửi tới ${email}.`
        : `Tạo mật khẩu mới cho tài khoản ${email}.`;

  const card = (
    <div className={`auth-card${management ? " mgmt-forgot-card" : ""}`}>
      <Link className="back-link" to={management ? "/owner/login" : "/login"}>
        <ArrowLeft size={16} /> {management ? "Quay lại đăng nhập quản lý" : "Quay lại đăng nhập"}
      </Link>
      <div className="auth-heading">
        <span className="auth-mark">
          {done ? (
            <MailCheck size={24} />
          ) : step === 2 ? (
            <ShieldCheck size={24} />
          ) : (
            <KeyRound size={24} />
          )}
        </span>
        <h1>
          {done
            ? "Khôi phục thành công"
            : management
              ? "Đặt lại mật khẩu quản lý"
              : "Quên mật khẩu"}
        </h1>
        <p>{subtitle}</p>
      </div>

      {!done && (
        <ol className="forgot-steps" aria-label="Tiến trình khôi phục mật khẩu">
          {STEPS.map((item) => {
            const completed = step > item.id;
            const active = step === item.id;
            return (
              <li
                key={item.id}
                className={`forgot-step ${active ? "active" : ""} ${completed ? "done" : ""}`}
              >
                <span className="forgot-step-dot" aria-hidden="true">
                  {completed ? <Check size={12} strokeWidth={3} /> : item.id}
                </span>
                <span>{item.label}</span>
              </li>
            );
          })}
        </ol>
      )}

      {error && <ErrorNotice message={error} />}
      {redirectInfo && (
        <div className="forgot-redirect-box" role="status">
          <p>
            Đang tự động chuyển sang {redirectInfo.label} sau{" "}
            <strong>{redirectInfo.seconds} giây</strong>...
          </p>
          <a className="forgot-redirect-link" href={redirectInfo.url}>
            {redirectInfo.cta} <ArrowRight size={15} />
          </a>
        </div>
      )}
      {message && (
        <div className="notice notice-success" role="status">
          {message}
        </div>
      )}

      {done ? (
        <div className="form-stack">
          <Link className="button button-primary button-wide" to={management ? "/owner/login" : "/login"}>
            {management ? "Đăng nhập quản lý ngay" : "Đăng nhập ngay"}
          </Link>
        </div>
      ) : step === 1 ? (
        <form className="form-stack" noValidate onSubmit={requestCode}>
          <label className="field">
            <span>{management ? "Email tài khoản quản lý" : "Email đã đăng ký"}</span>
            <input
              type="email"
              maxLength={254}
              aria-invalid={Boolean(emailError)}
              value={email}
              onChange={(event) => {
                const next = event.target.value;
                setEmail(next);
                if (error) setError("");
                if (redirectInfo) setRedirectInfo(null);
                if (!next.trim()) {
                  setEmailError("");
                } else if (emailError && !validateEmailFormat(next)) {
                  setEmailError("");
                } else if (/\s/.test(next.trim())) {
                  setEmailError("Email không được chứa khoảng trắng.");
                }
              }}
              onBlur={() => {
                if (email.trim()) setEmailError(validateEmailFormat(email));
              }}
              placeholder="tenban@gmail.com"
              autoComplete="email"
              autoFocus
            />
            {emailError && (
              <span className="field-inline-error" role="alert">
                {emailError}
              </span>
            )}
          </label>
          <button className="button button-primary button-wide" disabled={busy}>
            {busy ? "Đang kiểm tra email..." : "Gửi mã xác nhận"}
          </button>
        </form>
      ) : step === 2 ? (
        <form className="form-stack" noValidate onSubmit={verifyCode}>
          <div className="otp-email-pill">
            <Mail size={14} aria-hidden="true" />
            <span>{email}</span>
          </div>
          <div className="field otp-field">
            <span className="otp-field-label">Nhập mã xác nhận 6 số</span>
            <OtpInput
              length={6}
              value={code}
              invalid={Boolean(codeError || error)}
              disabled={busy}
              autoFocus
              onChange={(digits) => {
                setCode(digits);
                if (error) setError("");
                if (codeError && digits.length === 6) setCodeError("");
              }}
              onComplete={(digits) => {
                verifyCode(null, digits);
              }}
            />
            {codeError ? (
              <span className="field-inline-error otp-inline-error" role="alert">
                {codeError}
              </span>
            ) : (
              <span className="otp-hint">
                Có thể dán trực tiếp mã 6 số từ email.
              </span>
            )}
          </div>
          <button
            className="button button-primary button-wide"
            disabled={busy}
          >
            {busy ? "Đang kiểm tra mã..." : "Xác nhận mã"}
          </button>
          <div className="forgot-actions-row">
            <button
              type="button"
              className="text-link"
              disabled={busy || cooldown > 0}
              onClick={requestCode}
            >
              {cooldown > 0 ? `Gửi lại mã (${cooldown}s)` : "Gửi lại mã"}
            </button>
          </div>
        </form>
      ) : (
        <form className="form-stack" noValidate onSubmit={resetPassword}>
          <div className="otp-email-pill">
            <Mail size={14} aria-hidden="true" />
            <span>{email}</span>
          </div>
          <div className="field">
            <label htmlFor="reset-new-password">Mật khẩu mới</label>
            <span className="password-field">
              <input
                id="reset-new-password"
                type={showPassword ? "text" : "password"}
                minLength={8}
                maxLength={72}
                aria-invalid={Boolean(passwordError)}
                autoComplete="new-password"
                autoFocus
                value={newPassword}
                onChange={(event) => {
                  const next = event.target.value;
                  setNewPassword(next);
                  if (error) setError("");
                  if (passwordError && next.length >= 8) setPasswordError("");
                  if (confirmPassword && next === confirmPassword) setConfirmError("");
                }}
                onBlur={() => {
                  if (newPassword && newPassword.length < 8) {
                    setPasswordError("Mật khẩu mới cần có ít nhất 8 ký tự.");
                  }
                }}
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
            {passwordError && (
              <span className="field-inline-error" role="alert">
                {passwordError}
              </span>
            )}
          </div>
          <label className="field">
            <span>Nhập lại mật khẩu mới</span>
            <input
              type={showPassword ? "text" : "password"}
              minLength={8}
              maxLength={72}
              aria-invalid={Boolean(confirmError)}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => {
                const next = event.target.value;
                setConfirmPassword(next);
                if (error) setError("");
                if (next && next !== newPassword) {
                  setConfirmError("Mật khẩu nhập lại chưa khớp.");
                } else {
                  setConfirmError("");
                }
              }}
              placeholder="Nhập lại mật khẩu mới"
            />
            {confirmError && (
              <span className="field-inline-error" role="alert">
                {confirmError}
              </span>
            )}
          </label>
          <button className="button button-primary button-wide" disabled={busy}>
            {busy ? "Đang cập nhật..." : "Đặt lại mật khẩu"}
          </button>
        </form>
      )}
    </div>
  );

  if (!management) {
    return <div className="container auth-page page-enter">{card}</div>;
  }

  return (
    <div className="mgmt-forgot page-enter">
      <aside className="mgmt-forgot-visual">
        <div className="mgmt-forgot-orb mgmt-forgot-orb-a" aria-hidden="true" />
        <div className="mgmt-forgot-orb mgmt-forgot-orb-b" aria-hidden="true" />
        <div className="mgmt-forgot-top">
          <Link className="management-auth-brand" to="/owner/login">
            <BrandIcon />
            <b className="rainbow-brand rainbow-on-dark">Mân Đàn.FC</b>
          </Link>
          <span className="mgmt-forgot-badge">
            <span className="mgmt-forgot-badge-dot" aria-hidden="true" />
            Khu vực quản lý
          </span>
        </div>

        <div className="mgmt-forgot-hero">
          <span className="mgmt-forgot-accent" aria-hidden="true" />
          <h2>Khôi phục quyền<br />truy cập quản trị.</h2>
          <p>
            Bảo vệ tài khoản chủ sân và quản trị viên bằng xác thực 3 bước qua mã OTP riêng.
          </p>
          <ol className="mgmt-forgot-roadmap" aria-hidden="true">
            {STEPS.map((item) => {
              const completed = done || step > item.id;
              const active = !done && step === item.id;
              return (
                <li
                  key={item.id}
                  className={`${active ? "active" : ""} ${completed ? "done" : ""}`}
                >
                  <span className="mgmt-forgot-roadmap-num">
                    {completed ? <Check size={14} strokeWidth={3} /> : item.id}
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.desc}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </aside>

      <main className="mgmt-forgot-main">{card}</main>
    </div>
  );
}
