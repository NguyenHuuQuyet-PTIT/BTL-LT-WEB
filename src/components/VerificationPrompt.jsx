import { useState } from "react";
import { api } from "../lib/api";
import { ErrorNotice } from "./Common";

export function VerificationPrompt({ user, onVerified }) {
  const channel = user.email ? "email" : "sms";
  const destination = user.email || user.phoneLogin;
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send() {
    setBusy(true); setError("");
    try { await api("/auth/verification/send", { method: "POST", body: { channel } }); setSent(true); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function check(event) {
    event.preventDefault(); setBusy(true); setError("");
    try { await onVerified(channel, code); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <div className="verify-box"><strong>Xác thực tài khoản</strong><p>Nhận mã qua {channel === "email" ? "email" : "tin nhắn SMS"} <b>{destination}</b> một lần trước khi đặt sân.</p>
    {error && <ErrorNotice message={error} />}
    {sent ? <form className="verify-form" onSubmit={check}><label className="field"><span>Mã xác thực 6 số</span><input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6} value={code} onChange={(event) => setCode(event.target.value)} placeholder="Nhập mã xác thực" /></label><button className="button button-primary" disabled={busy}>{busy ? "Đang xác thực..." : "Xác thực"}</button><button className="text-link" type="button" onClick={send} disabled={busy}>Gửi lại mã</button></form>
      : <button className="button button-secondary" onClick={send} disabled={busy}>{busy ? "Đang gửi..." : "Gửi mã xác thực"}</button>}
  </div>;
}
