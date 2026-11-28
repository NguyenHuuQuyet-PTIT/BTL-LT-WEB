import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "../AuthContext";
import { ErrorNotice } from "../components/Common";
import { VerificationPrompt } from "../components/VerificationPrompt";

export default function Account() {
  const { user, updateProfile, verify } = useAuth();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email || "");
  const [phone, setPhone] = useState(user.phone || "");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setName(user.name);
    setEmail(user.email || "");
    setPhone(user.phone || "");
  }, [user.name, user.email, user.phone]);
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
      <Link className="back-link" to="/">
        <ArrowLeft size={16} /> Trang chủ
      </Link>
      <div className="page-heading">
        <h1>Tài khoản của bạn</h1>
        <p>Cập nhật thông tin liên hệ và phương thức đăng nhập.</p>
      </div>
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
    </div>
  );
}
