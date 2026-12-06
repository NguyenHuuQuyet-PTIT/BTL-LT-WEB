import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, MailCheck, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { markGoogleVerified } from "../lib/authSignals";
import BrandIcon from "../components/BrandIcon";
import "./GoogleConfirmation.css";

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

function ConfirmationCard({ icon: Icon, title, description, children }) {
  return <div className="google-confirm-page page-enter">
    <div className="google-confirm-card">
      <div className="google-confirm-brand"><BrandIcon /><span className="rainbow-brand">Mân Đàn.FC</span></div>
      <span className="google-confirm-icon"><Icon size={28} /></span>
      <p className="google-confirm-kicker">ĐĂNG NHẬP VỚI GOOGLE</p>
      <h1>{title}</h1>
      <p className="google-confirm-description">{description}</p>
      {children}
    </div>
  </div>;
}

export function GooglePending() {
  const [status, setStatus] = useState("pending");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let checking = false;
    let timer;
    async function check() {
      if (!active || checking) return;
      checking = true;
      try {
        const data = await api("/auth/google/pending");
        if (!active) return;
        if (data.status === "confirmed") {
          const result = await api("/auth/google/finish", { method: "POST", body: {} });
          if (active) { markGoogleVerified(result.userId); window.location.replace("/"); }
        } else if (data.status === "finished") {
          markGoogleVerified(data.userId);
          window.location.replace("/");
        } else if (data.status === "expired") { setStatus("expired"); window.clearInterval(timer); }
        setError("");
      } catch {
        if (active) setError("Chưa kiểm tra được trạng thái xác nhận. Trang sẽ tự thử lại.");
      } finally {
        checking = false;
      }
    }
    timer = window.setInterval(check, 3000);
    function checkWhenVisible() {
      if (document.visibilityState === "visible") check();
    }
    document.addEventListener("visibilitychange", checkWhenVisible);
    window.addEventListener("focus", checkWhenVisible);
    check();
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkWhenVisible);
      window.removeEventListener("focus", checkWhenVisible);
    };
  }, []);
  if (status === "expired") return <ConfirmationCard icon={ShieldCheck} title="Liên kết đã hết hạn"
    description="Bạn hãy đăng nhập lại bằng Google để nhận liên kết xác nhận mới.">
    <Link className="button button-primary google-confirm-action" to="/login">Về trang đăng nhập <ArrowRight size={16} /></Link>
  </ConfirmationCard>;
  return <ConfirmationCard icon={MailCheck} title="Kiểm tra email của bạn"
    description="Mình đã gửi một thư xác nhận đến email bạn chọn trên Google. Mở thư và nhấn nút xác nhận để hoàn tất.">
    <div className="google-confirm-detail"><ShieldCheck size={19} /><span>Liên kết có hiệu lực trong 15 phút. Sau khi xác nhận, bạn sẽ được đưa về trang chủ.</span></div>
    <p className="google-confirm-hint">Nếu chưa thấy thư, hãy kiểm tra mục Spam. Trường hợp tài khoản cũ có mật khẩu nhưng email chưa xác thực, mật khẩu cũ có thể cần đặt lại để bảo vệ tài khoản.</p>
    {error && <p className="google-confirm-error" role="status">{error}</p>}
    <Link className="text-link google-confirm-retry" to="/login">Chưa nhận được thư? Thử lại sau một phút</Link>
  </ConfirmationCard>;
}

export function GoogleConfirmation() {
  const navigate = useNavigate();
  const tokenRef = useRef("");
  const started = useRef(false);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");

  async function confirm(otherBrowser = false) {
    setStatus("loading");
    setError("");
    try {
      const data = await api("/auth/google/confirm", {
        method: "POST", body: { token: tokenRef.current, ...(otherBrowser ? { confirmOtherBrowser: true } : {}) },
      });
      if (data.status === "signed_in") { markGoogleVerified(data.userId); return window.location.replace("/"); }
      if (data.status === "confirmed") return navigate("/", { replace: true, state: { googleVerifiedElsewhere: true } });
      if (data.status === "confirmation_required") return setStatus("confirmation_required");
      throw new Error("Không thể xác nhận lúc này. Vui lòng thử lại.");
    } catch (err) {
      setError(err.message || "Không thể xác nhận lúc này. Vui lòng thử lại.");
      setStatus("error");
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const token = fragment.getAll("token");
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
    if (token.length !== 1 || !tokenPattern.test(token[0])) {
      setError("Liên kết xác nhận không hợp lệ hoặc đã hết hạn. Bạn hãy đăng nhập lại bằng Google.");
      setStatus("error");
      return;
    }
    tokenRef.current = token[0];
    confirm();
  }, []);

  if (status === "loading") return <ConfirmationCard icon={ShieldCheck} title="Đang xác nhận email"
    description="Vui lòng đợi một chút để hoàn tất đăng nhập Google." />;
  if (status === "confirmation_required") return <ConfirmationCard icon={MailCheck} title="Xác nhận email của bạn"
    description="Bạn đang mở thư trên trình duyệt khác với nơi bắt đầu đăng nhập. Nhấn xác nhận để hoàn tất.">
    <button type="button" className="button button-primary google-confirm-action" onClick={() => confirm(true)}>Xác nhận email <ArrowRight size={16} /></button>
    <p className="google-confirm-hint">Sau khi xác nhận, quay lại trình duyệt đã bắt đầu đăng nhập; trang đó sẽ tự hoàn tất.</p>
  </ConfirmationCard>;
  return <ConfirmationCard icon={ShieldCheck} title="Chưa thể xác nhận"
    description={error || "Liên kết xác nhận không còn hiệu lực."}>
    <Link className="button button-primary google-confirm-action" to="/login">Đăng nhập lại bằng Google <ArrowRight size={16} /></Link>
  </ConfirmationCard>;
}
