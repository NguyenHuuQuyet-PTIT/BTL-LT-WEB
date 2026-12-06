import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Copy, Download, Heart, LoaderCircle, QrCode, X } from "lucide-react";
import { api } from "../lib/api";
import { money } from "../lib/format";
import "./ProjectSupportDialog.css";

const nameLimit = 64;

function readDonationDraft(key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (/^[a-f0-9]{64}$/.test(saved?.receipt?.receiptToken ?? "") &&
        /^UH[A-F0-9]{16}$/.test(saved.receipt.code ?? "") &&
        saved.receipt.qrDataUrl?.startsWith("data:image/png;base64,")) return saved;
  } catch { /* The dialogue still works with storage disabled. */ }
  return null;
}

export default function ProjectSupportDialog({ open, onClose, scope, defaultName = "" }) {
  const dialogRef = useRef(null);
  const draftKey = `mandan-donation:${scope}`;
  const [draft] = useState(() => readDonationDraft(draftKey));
  const [name, setName] = useState(typeof draft?.name === "string" ? draft.name.slice(0, nameLimit) : defaultName.slice(0, nameLimit));
  const [receipt, setReceipt] = useState(draft?.receipt ?? null);
  const [amount, setAmount] = useState(null);
  const [creating, setCreating] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState("");
  const [connectionIssue, setConnectionIssue] = useState(false);
  const [clipboardNote, setClipboardNote] = useState("");

  useEffect(() => {
    try {
      if (receipt) sessionStorage.setItem(draftKey, JSON.stringify({ name, receipt }));
      else sessionStorage.removeItem(draftKey);
    } catch { /* The dialogue still works with storage disabled. */ }
  }, [draftKey, name, receipt]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open || !receipt || expired || amount !== null) return;
    const controller = new AbortController();
    let timer;

    async function poll() {
      let delay = 4000;
      if (document.visibilityState === "visible") {
        try {
          const status = await api("/payments/donations/status", {
            headers: { "X-Donation-Receipt": receipt.receiptToken }, signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          setConnectionIssue(false);
          if (status.status === "received") {
            setAmount(status.amount);
            return;
          }
        } catch (pollError) {
          if (controller.signal.aborted) return;
          if (pollError.status === 404) {
            setExpired(true);
            return;
          }
          setConnectionIssue(true);
          if (pollError.status === 429) delay = 15000;
        }
      }
      timer = window.setTimeout(poll, delay);
    }

    poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, receipt, expired, amount]);

  async function showQr(event) {
    event.preventDefault();
    if (creating) return;
    setError("");
    setCreating(true);
    try {
      setReceipt(await api("/payments/donations", { method: "POST" }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCreating(false);
    }
  }

  function startAgain() {
    setReceipt(null);
    setAmount(null);
    setExpired(false);
    setConnectionIssue(false);
    setClipboardNote("");
  }

  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      setClipboardNote(`Đã sao chép ${label}.`);
    } catch {
      setClipboardNote(`Hãy sao chép ${label} trực tiếp trong khung thông tin.`);
    }
  }

  const received = amount !== null;
  const donorName = name.trim();
  return (
    <dialog ref={dialogRef} className={`project-support-dialog${receipt && !received && !expired ? " has-qr" : ""}`}
      aria-labelledby="project-support-title" onCancel={onClose}
      onClick={(event) => { if (event.target === dialogRef.current) onClose(); }}>
      <div className="support-sheet">
        <header className="support-hero" data-received={received}>
          <div className="support-air" aria-hidden="true">
            <i /><i /><i />
            <span className="support-stardust" />
            <div className="support-stars"><span /><span /><span /></div>
          </div>
          <div className="support-hero-copy">
            <span className="support-hero-icon" aria-hidden="true">{received ? <Check size={23} /> : <Heart size={22} />}</span>
            <h2 id="project-support-title">
              {received ? <>Cảm ơn {donorName ? <span>{donorName}</span> : "vì"} đã ủng hộ Mân Đàn.FC!</> : "Ủng hộ dự án"}
            </h2>
            {!received && <p>Quét VietQR và nhập số tiền muốn ủng hộ.</p>}
          </div>
          <button className="support-close" type="button" aria-label="Đóng khung ủng hộ" onClick={onClose}><X size={21} /></button>
        </header>
        {received ? (
          <div className="support-received">
            <div className="support-receipt-copy" role="status">
              <div className="support-amount">
                <span>Số tiền đã nhận</span>
                <strong>{money(amount)}</strong>
              </div>
              <p>Nhờ sự đóng góp này, Mân Đàn.FC có thêm kinh phí để duy trì website và giúp mọi người tìm sân, đặt lịch thuận tiện hơn.</p>
            </div>
            <button type="button" className="support-primary" onClick={onClose}>Hoàn tất <Check size={17} /></button>
            <button type="button" className="support-text-button" onClick={startAgain}>Ủng hộ thêm</button>
          </div>
        ) : expired ? (
          <div className="support-start">
            <p role="status">Mã ủng hộ này đã hết hiệu lực. Bạn có thể tạo mã mới nếu chưa chuyển khoản.</p>
            <button type="button" className="support-primary" onClick={startAgain}>Tạo mã mới <ArrowRight size={17} /></button>
          </div>
        ) : receipt ? (
          <div className="support-checkout">
            <div className="support-qr-card">
              <img src={receipt.qrDataUrl} width="320" height="320" alt={`VietQR ủng hộ dự án, nội dung ${receipt.code}`} />
              <a className="support-qr-save" href={receipt.qrDataUrl} download={`VietQR-${receipt.code}.png`}><Download size={16} /> Lưu mã QR</a>
            </div>
            <div className="support-bank-panel">
              <dl className="support-bank">
                <div><dt>Ngân hàng</dt><dd>{receipt.bankName}</dd></div>
                {receipt.accountName && <div><dt>Người nhận</dt><dd>{receipt.accountName}</dd></div>}
                <div><dt>Số tài khoản</dt><dd className="support-copy-row">
                  <span>{receipt.accountNo}</span>
                  <button type="button" aria-label="Sao chép số tài khoản" onClick={() => copy(receipt.accountNo, "số tài khoản")}><Copy size={16} /></button>
                </dd></div>
                <div><dt>Nội dung chuyển khoản</dt><dd className="support-copy-row">
                  <code>{receipt.code}</code>
                  <button type="button" aria-label="Sao chép nội dung chuyển khoản" onClick={() => copy(receipt.code, "nội dung chuyển khoản")}><Copy size={16} /></button>
                </dd></div>
              </dl>
              <p className="support-bank-hint">Giữ nguyên nội dung chuyển khoản để web nhận ra lượt ủng hộ của bạn.</p>
              {clipboardNote && <p className="support-copy-note" role="status">{clipboardNote}</p>}
              <p className="support-pending" role="status"><LoaderCircle size={17} aria-hidden="true" />
                {connectionIssue ? "Đang kết nối lại để kiểm tra giao dịch…" : "Đang chờ ngân hàng xác nhận"}
              </p>
            </div>
          </div>
        ) : (
          <form className="support-start" onSubmit={showQr}>
            <label htmlFor="support-name">Tên hiển thị</label>
            <input id="support-name" name="displayName" maxLength={nameLimit} value={name} onChange={(event) => setName(event.target.value)}
              autoComplete="nickname" placeholder="Tên dùng trong lời cảm ơn" />
            {error && <p className="support-error" role="alert">{error}</p>}
            <button type="submit" className="support-primary" disabled={creating}>
              {creating ? <LoaderCircle className="support-spinner" size={18} /> : <QrCode size={18} />}
              {creating ? "Đang tạo mã…" : "Hiện mã VietQR"}
              {!creating && <ArrowRight size={18} aria-hidden="true" />}
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
