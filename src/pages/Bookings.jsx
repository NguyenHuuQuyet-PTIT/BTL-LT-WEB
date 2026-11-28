import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarDays, Clock3, MapPin } from "lucide-react";
import { api } from "../lib/api";
import { formatDate, isFutureSlot, money, time, today } from "../lib/format";
import { ConfirmDialog, ErrorNotice } from "../components/Common";

function EditDialog({ booking, onClose, onSaved }) {
  const dialog = useRef(null);
  const initialSubCourt = booking.subCourt || "Sân 1";
  const [date, setDate] = useState(booking.date);
  const [subCourt, setSubCourt] = useState(initialSubCourt);
  const [start, setStart] = useState(booking.startMinute);
  const [availability, setAvailability] = useState({
    subCourts: [],
    matrix: [],
    slots: [],
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    setError("");
    setAvailability({ subCourts: [], matrix: [], slots: [] });
    api(
      `/courts/${booking.court._id}/availability?date=${encodeURIComponent(date)}`,
    )
      .then((data) => {
        if (!active) return;
        const subCourts = data.subCourts || ["Sân 1"];
        setAvailability({
          subCourts,
          matrix: data.matrix || [],
          slots: data.slots || [],
        });
        setSubCourt((current) =>
          subCourts.includes(current) ? current : subCourts[0],
        );
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [booking.court._id, date]);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/bookings/${booking._id}`, {
        method: "PUT",
        body: { date, startMinute: Number(start), subCourt },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const activeSlots =
    availability.matrix.find((row) => row.subCourt === subCourt)?.slots ||
    availability.slots ||
    [];
  return (
    <dialog
      ref={dialog}
      className="dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form className="dialog-body form-stack" onSubmit={save}>
        <div>
          <h2>Đổi khung giờ</h2>
          <p>Chọn ngày, sân con và giờ mới cho {booking.court.name}.</p>
        </div>
        {error && <ErrorNotice message={error} />}
        <label className="field">
          <span>Ngày chơi</span>
          <input
            type="date"
            min={today()}
            value={date}
            onChange={(event) => {
              setDate(event.target.value || today());
              setStart("");
            }}
            required
          />
        </label>
        {availability.subCourts.length > 0 && (
          <div className="field">
            <span>Sân con</span>
            <div className="subcourt-pills">
              {availability.subCourts.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`subcourt-pill ${subCourt === name ? "active" : ""}`}
                  onClick={() => {
                    setSubCourt(name);
                    setStart("");
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="field">
          <span>Khung giờ</span>
          <select
            value={start}
            onChange={(event) => setStart(event.target.value)}
            required
          >
            <option value="">Chọn khung giờ</option>
            {activeSlots
              .filter(
                (slot) =>
                  slot.available ||
                  (date === booking.date &&
                    subCourt === initialSubCourt &&
                    slot.startMinute === booking.startMinute),
              )
              .map((slot) => (
                <option key={slot.startMinute} value={slot.startMinute}>
                  {time(slot.startMinute)} – {time(slot.startMinute + 30)}
                  {Number.isFinite(slot.price) ? ` (${money(slot.price)})` : ""}
                </option>
              ))}
          </select>
        </label>
        <div className="dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
          >
            Quay lại
          </button>
          <button
            className="button button-primary"
            disabled={busy || start === ""}
          >
            {busy ? "Đang lưu..." : "Lưu thay đổi"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function Bookings() {
  const [params] = useSearchParams();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [cancel, setCancel] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api("/bookings/mine")
      .then((data) => {
        if (active) setBookings(data.bookings);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refresh]);
  async function cancelBooking() {
    setBusy(true);
    try {
      await api(`/bookings/${cancel._id}/cancel`, { method: "PATCH" });
      setCancel(null);
      setRefresh((value) => value + 1);
    } catch (err) {
      setCancel(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container page-space page-enter">
      <div className="page-heading">
        <p className="section-kicker">CUỘC CHƠI CỦA BẠN</p>
        <h1>Lịch đặt sân</h1>
        <p>Xem lại các khung giờ bạn đã đặt.</p>
      </div>
      {params.get("success") && (
        <div className="notice notice-success" role="status">
          Đặt sân thành công. Bạn có thể xem lịch của mình bên dưới.
        </div>
      )}
      {error && (
        <ErrorNotice
          message={error}
          onRetry={() => setRefresh((value) => value + 1)}
        />
      )}
      {loading ? (
        <div className="skeleton skeleton-detail" />
      ) : bookings.length ? (
        <div className="booking-list">
          {bookings.map((booking) => (
            <article className="booking-row" key={booking._id}>
              <div className="booking-date">
                <strong>{booking.date.slice(8, 10)}</strong>
                <span>THÁNG {booking.date.slice(5, 7)}</span>
              </div>
              <div className="booking-content">
                <div className="booking-title">
                  <h2>{booking.court?.name || "Sân không còn hoạt động"}</h2>
                  <span
                    className={`status ${booking.status === "confirmed" ? "confirmed" : "cancelled"}`}
                  >
                    {booking.status === "confirmed" ? "Đã đặt" : "Đã hủy"}
                  </span>
                </div>
                <p>
                  <MapPin size={15} />{" "}
                  {booking.court?.address || "Không có địa chỉ"}
                </p>
                <p>
                  <CalendarDays size={15} /> {formatDate(booking.date)}{" "}
                  <Clock3 size={15} /> {time(booking.startMinute)} –{" "}
                  {time(booking.startMinute + 30)}
                  {booking.subCourt && ` · ${booking.subCourt}`}
                </p>
              </div>
              <div className="booking-actions">
                <strong>{money(booking.price)}</strong>
                {booking.status === "confirmed" && isFutureSlot(booking.date, booking.startMinute) && (
                  <div>
                    {booking.court?.active && (
                      <button
                        className="text-link"
                        onClick={() => setEdit(booking)}
                      >
                        Đổi giờ
                      </button>
                    )}
                    <button
                      className="text-link danger-text"
                      onClick={() => setCancel(booking)}
                    >
                      Hủy lịch
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        !error && (
          <div className="empty-state">
            <span className="empty-icon">
              <CalendarDays size={25} />
            </span>
            <h2>Bạn chưa có lịch đặt nào</h2>
            <p>Tìm một sân phù hợp và lên lịch cho cuộc chơi tiếp theo.</p>
            <Link className="button button-primary" to="/">
              Khám phá sân
            </Link>
          </div>
        )
      )}
      <ConfirmDialog
        open={Boolean(cancel)}
        title="Hủy lịch đặt?"
        confirmLabel="Hủy lịch"
        busy={busy}
        onCancel={() => setCancel(null)}
        onConfirm={cancelBooking}
      >
        Khung giờ này sẽ được mở lại cho người khác đặt.
      </ConfirmDialog>
      {edit && (
        <EditDialog
          booking={edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            setRefresh((value) => value + 1);
          }}
        />
      )}
    </div>
  );
}
