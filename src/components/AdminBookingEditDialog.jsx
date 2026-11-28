import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { isFutureSlot, money, time, today } from "../lib/format";
import { ErrorNotice } from "./Common";

export function AdminBookingEditDialog({ booking, onClose, onSaved }) {
  const dialog = useRef(null);
  const initialSubCourt = booking.subCourt || "Sân 1";
  const [date, setDate] = useState(booking.date);
  const [subCourt, setSubCourt] = useState(initialSubCourt);
  const [start, setStart] = useState(String(booking.startMinute));
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setSchedule(null);
    setError("");
    const query = new URLSearchParams({ courtId: booking.court._id, date });
    api(`/admin/schedule?${query}`)
      .then((data) => {
        if (!active) return;
        setSchedule(data);
        setSubCourt((current) => data.subCourts.includes(current) ? current : data.subCourts[0]);
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [booking.court._id, date]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/admin/bookings/${booking._id}`, {
        method: "PUT", body: { date, subCourt, startMinute: Number(start) },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const slots = schedule?.matrix.find((row) => row.subCourt === subCourt)?.slots || [];
  return <dialog ref={dialog} className="dialog" aria-labelledby="admin-edit-booking-title"
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={(event) => { if (event.target === dialog.current && !busy) onClose(); }}>
    <form className="dialog-body form-stack" onSubmit={save}>
      <div>
        <h2 id="admin-edit-booking-title">Đổi khung giờ</h2>
        <p>Chọn ngày, sân con và giờ mới cho {booking.court.name}.</p>
        <p>Số tiền đã đặt ({money(booking.price)}) và trạng thái thanh toán được giữ nguyên.</p>
      </div>
      {error && <ErrorNotice message={error} />}
      <label className="field">
        <span>Ngày chơi</span>
        <input type="date" min={today()} value={date} required
          onChange={(event) => { setDate(event.target.value || today()); setStart(""); }} />
      </label>
      {schedule?.subCourts.length > 0 && <div className="field">
        <span>Sân con</span>
        <div className="subcourt-pills">
          {schedule.subCourts.map((name) => <button key={name} type="button"
            className={`subcourt-pill ${subCourt === name ? "active" : ""}`}
            onClick={() => { setSubCourt(name); setStart(""); }}>
            {name}
          </button>)}
        </div>
      </div>}
      <label className="field">
        <span>Khung giờ</span>
        <select value={start} required disabled={loading || !schedule} onChange={(event) => setStart(event.target.value)}>
          <option value="">{loading ? "Đang tải khung giờ..." : "Chọn khung giờ"}</option>
          {slots.filter((slot) => isFutureSlot(date, slot.startMinute) && (
            slot.status === "free" || (date === booking.date && subCourt === initialSubCourt && slot.startMinute === booking.startMinute)
          )).map((slot) => <option key={slot.startMinute} value={slot.startMinute}>
            {time(slot.startMinute)} – {time(slot.startMinute + 30)}
          </option>)}
        </select>
      </label>
      <div className="dialog-actions">
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Quay lại</button>
        <button className="button button-primary" disabled={busy || loading || !schedule || start === ""}>
          {busy ? "Đang lưu..." : "Lưu thay đổi"}
        </button>
      </div>
    </form>
  </dialog>;
}
