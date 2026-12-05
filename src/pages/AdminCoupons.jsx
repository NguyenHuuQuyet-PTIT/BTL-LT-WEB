import { useEffect, useRef, useState } from "react";
import { CalendarDays, CircleCheck, Filter, Pencil, Plus, Search, TicketPercent, X } from "lucide-react";
import { ErrorNotice } from "../components/Common";
import { api } from "../lib/api";
import { formatDateTime, money } from "../lib/format";
import { couponEndStatus } from "../../shared/coupon-status.js";
import "./AdminCoupons.css";

const statusLabels = {
  active: "Đang áp dụng",
  upcoming: "Sắp bắt đầu",
  expired: "Hết hiệu lực",
  exhausted: "Hết lượt",
  paused: "Tạm dừng",
};
const codePattern = "[A-Za-z0-9][A-Za-z0-9_\\-]{2,23}";
const maxAmount = 2_400_000_000;
const maxUses = 1_000_000;
const vietnamOffset = 7 * 60 * 60 * 1000;
const week = 7 * 24 * 60 * 60 * 1000;

function toVietnamInput(date) {
  const ms = Date.parse(date);
  return Number.isNaN(ms) ? "" : new Date(ms + vietnamOffset).toISOString().slice(0, 16);
}

function readVietnamInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const instant = new Date(`${value}:00+07:00`);
  return toVietnamInput(instant) === value ? instant : null;
}

function buildEditorValues(coupon) {
  const now = new Date();
  return {
    code: coupon?.code ?? "",
    label: coupon?.label ?? "",
    type: coupon?.type ?? "percent",
    value: coupon?.value ?? "",
    startsAt: toVietnamInput(coupon?.startsAt ?? now),
    expiresAt: toVietnamInput(coupon?.expiresAt ?? new Date(now.getTime() + week)),
    minSubtotal: coupon?.minSubtotal || "",
    maxDiscount: coupon?.maxDiscount || "",
    usageLimit: coupon?.usageLimit || "",
    perUserLimit: coupon?.perUserLimit || "",
    active: coupon?.active ?? true,
  };
}

function couponStatus(coupon) {
  const now = Date.now();
  const ended = couponEndStatus(coupon, now);
  if (ended) return ended;
  if (!coupon.active) return "paused";
  if (Date.parse(coupon.startsAt) > now) return "upcoming";
  return "active";
}

function CouponEditor({ coupon, onClose, onSaved }) {
  const dialog = useRef(null);
  const [values, setValues] = useState(() => buildEditorValues(coupon));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const editing = Boolean(coupon);
  const percent = values.type === "percent";

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function change(event) {
    const { name, value, type, checked } = event.target;
    setValues((current) => ({ ...current, [name]: type === "checkbox" ? checked : value }));
  }

  async function save(event) {
    event.preventDefault();
    const startsAt = readVietnamInput(values.startsAt);
    const expiresAt = readVietnamInput(values.expiresAt);
    if (!startsAt || !expiresAt || expiresAt <= startsAt) {
      setError("Giờ kết thúc phải sau giờ bắt đầu.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const { coupon: saved } = await api(editing ? `/admin/coupons/${encodeURIComponent(coupon._id)}` : "/admin/coupons", {
        method: editing ? "PATCH" : "POST",
        body: {
          code: values.code.trim().toUpperCase(),
          label: values.label.trim(),
          type: values.type,
          value: Number(values.value),
          startsAt: startsAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          minSubtotal: Number(values.minSubtotal),
          maxDiscount: percent ? Number(values.maxDiscount) : 0,
          usageLimit: Number(values.usageLimit),
          perUserLimit: Number(values.perUserLimit),
          active: values.active,
        },
      });
      onSaved(saved, editing ? `Đã cập nhật mã ${saved.code}.` : `Đã tạo mã ${saved.code}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <dialog className="dialog coupon-editor" ref={dialog} aria-labelledby="coupon-editor-title"
    onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}>
    <form className="coupon-editor-form" onSubmit={save} aria-busy={saving}>
      <header className="coupon-editor-header">
        <div className="coupon-editor-title">
          <span className="coupon-emblem"><TicketPercent size={22} aria-hidden="true" /></span>
          <div><h2 id="coupon-editor-title">{editing ? "Chỉnh sửa ưu đãi" : "Tạo mã giảm giá"}</h2><p>Ngày và giờ hiển thị theo giờ Việt Nam.</p></div>
        </div>
        <button className="coupon-close" type="button" aria-label="Đóng biểu mẫu" onClick={onClose} disabled={saving}><X size={20} /></button>
      </header>
      <div className="coupon-editor-body">
        {error && <ErrorNotice message={error} />}
        <div className="form-grid coupon-fields">
          <label className="field"><span>Mã giảm giá</span><input autoFocus name="code" value={values.code} onChange={change} pattern={codePattern} minLength={3} maxLength={24} required readOnly={editing} autoCapitalize="characters" autoComplete="off" placeholder="VD: CHOI10" /></label>
          <label className="field"><span>Tên chương trình</span><input name="label" value={values.label} onChange={change} maxLength={120} placeholder="VD: Ưu đãi cuối tuần" /></label>
          <label className="field"><span>Loại ưu đãi</span><select name="type" value={values.type} onChange={change}><option value="percent">Giảm theo phần trăm</option><option value="fixed">Giảm số tiền cố định</option></select></label>
          <label className="field"><span>{percent ? "Mức giảm (%)" : "Mức giảm (đ)"}</span><input name="value" value={values.value} onChange={change} type="number" min="1" max={percent ? 100 : maxAmount} step="1" required /></label>
          <label className="field"><span>Bắt đầu áp dụng</span><input name="startsAt" value={values.startsAt} onChange={change} type="datetime-local" required /></label>
          <label className="field"><span>Kết thúc áp dụng</span><input name="expiresAt" value={values.expiresAt} onChange={change} type="datetime-local" min={values.startsAt || undefined} required /></label>
        </div>
        <fieldset className="coupon-limits">
          <legend>Điều kiện sử dụng</legend>
          <div className="form-grid coupon-fields">
            <label className="field"><span>Giá trị đơn tối thiểu (đ)</span><input name="minSubtotal" value={values.minSubtotal} onChange={change} type="number" min="0" max={maxAmount} step="1" placeholder="Mọi giá trị đơn" /></label>
            {percent && <label className="field"><span>Giảm tối đa (đ)</span><input name="maxDiscount" value={values.maxDiscount} onChange={change} type="number" min="0" max={maxAmount} step="1" placeholder="Không giới hạn" /></label>}
            <label className="field"><span>Tổng lượt dùng</span><input name="usageLimit" value={values.usageLimit} onChange={change} type="number" min="0" max={maxUses} step="1" placeholder="Không giới hạn" /></label>
            <label className="field"><span>Lượt cho mỗi khách</span><input name="perUserLimit" value={values.perUserLimit} onChange={change} type="number" min="0" max={maxUses} step="1" placeholder="Không giới hạn" /></label>
          </div>
        </fieldset>
        <label className="coupon-enable"><input type="checkbox" name="active" checked={values.active} onChange={change} /> Cho phép khách sử dụng trong thời gian hiệu lực</label>
      </div>
      <footer className="coupon-editor-actions">
        <button type="button" className="button button-secondary" onClick={onClose} disabled={saving}>Đóng</button>
        <button type="submit" className="button button-primary" disabled={saving}>{saving ? "Đang lưu…" : editing ? "Lưu thay đổi" : "Tạo mã"}</button>
      </footer>
    </form>
  </dialog>;
}

function CouponCard({ coupon, onEdit, onToggle, busy }) {
  const status = couponStatus(coupon);
  const redeemed = coupon.redeemedCount ?? 0;
  const heldExhaustion = status === "exhausted" && redeemed < coupon.usageLimit;
  const canToggle = status !== "expired" && status !== "exhausted";
  return <article className="coupon-card">
    <div className="coupon-card-ticket">
      <div className="coupon-card-top"><code>{coupon.code}</code><span className={`coupon-state coupon-state-${status}`} title={heldExhaustion ? "Có lượt đang được giữ cho đơn chờ thanh toán." : undefined}>{statusLabels[status]}</span></div>
      <p className="coupon-cut">{coupon.type === "percent" ? `${coupon.value}%` : money(coupon.value)}</p>
      <h2>{coupon.label || "Ưu đãi đặt sân"}</h2>
    </div>
    <div className="coupon-card-details">
      <dl>
        <div><dt><CalendarDays size={15} aria-hidden="true" /> Áp dụng</dt><dd>{formatDateTime(coupon.startsAt)} – {formatDateTime(coupon.expiresAt)}</dd></div>
        <div><dt>Lượt đã dùng</dt><dd>{redeemed}{coupon.usageLimit > 0 && ` / ${coupon.usageLimit}`}</dd></div>
        {coupon.perUserLimit > 0 && <div><dt>Mỗi khách</dt><dd>{coupon.perUserLimit} lượt</dd></div>}
        {coupon.minSubtotal > 0 && <div><dt>Đơn tối thiểu</dt><dd>{money(coupon.minSubtotal)}</dd></div>}
        {coupon.type === "percent" && coupon.maxDiscount > 0 && <div><dt>Giảm tối đa</dt><dd>{money(coupon.maxDiscount)}</dd></div>}
      </dl>
      <div className="coupon-card-actions">
        <button type="button" className="button button-secondary" disabled={busy} onClick={() => onEdit(coupon)}><Pencil size={15} aria-hidden="true" /> Chỉnh sửa</button>
        {canToggle && <button type="button" className="button button-secondary" disabled={busy} onClick={() => onToggle(coupon)}>{coupon.active ? "Tạm dừng" : "Kích hoạt"}</button>}
      </div>
    </div>
  </article>;
}

export default function AdminCoupons() {
  const [coupons, setCoupons] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    const controller = new AbortController();
    api("/admin/coupons", { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setCoupons(result.coupons);
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, []);

  function updateCard(coupon, notice) {
    setCoupons((current) => {
      if (current?.some((item) => item._id === coupon._id))
        return current.map((item) => item._id === coupon._id ? coupon : item);
      return [coupon, ...(current || [])];
    });
    setError("");
    setMessage(notice);
    if (editor && !editor.coupon) {
      setSearch("");
      setFilter("all");
    }
    setEditor(null);
  }

  async function toggle(coupon) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api(`/admin/coupons/${encodeURIComponent(coupon._id)}`, { method: "PATCH", body: { active: !coupon.active } });
      updateCard(result.coupon, `${result.coupon.active ? "Đã kích hoạt" : "Đã tạm dừng"} mã ${coupon.code}.`);
    } catch (err) {
      setError(err.message);
      if (err.status === 409) {
        const result = await api("/admin/coupons").catch(() => null);
        if (result) setCoupons(result.coupons);
      }
    } finally {
      setBusy(false);
    }
  }

  const query = search.trim().toLocaleLowerCase("vi");
  const filtered = (coupons || []).filter((coupon) =>
    (filter === "all" || couponStatus(coupon) === filter) && `${coupon.code} ${coupon.label || ""}`.toLocaleLowerCase("vi").includes(query));

  return <div className="container page-space page-enter coupons-page">
    <div className="coupon-hero">
      <div className="page-heading"><h1>Mã giảm giá</h1><p>Thiết lập ưu đãi, thời gian hiệu lực và số lượt dùng cho đơn đặt sân.</p></div>
      <button type="button" className="button button-primary" disabled={busy || !coupons} onClick={() => setEditor({})}><Plus size={19} aria-hidden="true" /> Tạo mã giảm giá</button>
    </div>
    {error && <ErrorNotice message={error} />}
    {message && <p className="coupon-success" role="status"><CircleCheck size={18} aria-hidden="true" /> {message}</p>}
    {coupons ? <section aria-label="Danh sách mã giảm giá">
      <div className="coupon-toolbar">
        <label className="coupon-search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Tìm mã giảm giá" placeholder="Tìm theo tên hoặc mã" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <label className="coupon-filter"><Filter size={17} aria-hidden="true" /><select aria-label="Lọc theo trạng thái" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">Tất cả trạng thái</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <span className="coupon-count">{filtered.length} mã</span>
      </div>
      {filtered.length > 0 ? <div className="coupon-grid">{filtered.map((coupon) =>
        <CouponCard key={coupon._id} coupon={coupon} busy={busy} onEdit={(item) => setEditor({ coupon: item })} onToggle={toggle} />)}</div>
        : <div className="empty-state coupon-empty"><TicketPercent size={35} aria-hidden="true" /><h2>{coupons.length ? "Không tìm thấy mã phù hợp" : "Chưa có mã giảm giá"}</h2>{coupons.length > 0 && <button type="button" className="button button-secondary" onClick={() => { setSearch(""); setFilter("all"); }}>Xóa bộ lọc</button>}</div>}
    </section> : !error && <p role="status">Đang tải mã giảm giá…</p>}
    {editor && <CouponEditor coupon={editor.coupon} onSaved={updateCard} onClose={() => setEditor(null)} />}
  </div>;
}
