import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarDays, Clock3, MapPin, QrCode } from "lucide-react";
import { api } from "../lib/api";
import { useLiveData } from "../lib/useLiveRevenue";
import { formatDate, isFutureSlot, money, time, today } from "../lib/format";
import { ConfirmDialog, ErrorNotice } from "../components/Common";
import { QrDepositDialog } from "../components/QrDepositDialog";
import { BookingTimeline } from "../components/BookingTimeline";
import "./Bookings.css";

const PAYMENT_LABELS = {
  unpaid: { text: "Chưa thanh toán", cls: "unpaid" },
  pending_review: { text: "Chờ xác nhận TT", cls: "pending" },
  paid: { text: "Đã thanh toán", cls: "paid" },
  partial: { text: "Thanh toán một phần", cls: "pending" },
};

function groupBookingsByOrder(bookings) {
  const groups = [];
  const codeMap = new Map();
  for (const booking of bookings) {
    const key = booking.bookingCode
      ? JSON.stringify([booking.bookingCode, booking.court?._id || null])
      : `single:${booking._id}`;
    if (!codeMap.has(key)) {
      const group = {
        key,
        bookingCode: booking.bookingCode || "",
        court: booking.court,
        date: booking.date,
        note: booking.note || "",
        items: [],
      };
      codeMap.set(key, group);
      groups.push(group);
    }
    codeMap.get(key).items.push(booking);
  }
  return groups.map((group) => {
    const confirmedItems = group.items.filter((i) => i.status === "confirmed");
    const activeItems = group.items.filter((i) => i.status === "confirmed" || i.status === "pending_payment");
    const totalPrice = (activeItems.length ? activeItems : group.items).reduce(
      (sum, item) => sum + Number(item.price || 0),
      0,
    );
    const statuses = new Set(activeItems.map((i) => i.paymentStatus || "unpaid"));
    const paymentStatus = statuses.size === 1 && statuses.has("paid")
      ? "paid"
      : statuses.has("paid")
        ? "partial"
      : statuses.has("pending_review")
        ? "pending_review"
        : "unpaid";
    return {
      ...group,
      items: [...group.items].sort((a, b) =>
        a.date.localeCompare(b.date) || a.startMinute - b.startMinute ||
        (a.subCourt || "").localeCompare(b.subCourt || "", "vi"),
      ),
      totalPrice,
      hasConfirmed: confirmedItems.length > 0,
      hasActive: activeItems.length > 0,
      hasCancellationRequest: activeItems.some((item) => item.cancellationRequestedAt),
      paymentStatus,
    };
  });
}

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
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !busy) onClose();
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
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const { data, error: loadError } = useLiveData("/bookings/mine", refresh);
  const bookings = data?.bookings || [];
  const loading = !data && !loadError;
  const [cancel, setCancel] = useState(null);
  const [edit, setEdit] = useState(null);
  const [qrOrder, setQrOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  async function cancelBooking() {
    setBusy(true);
    setError("");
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
  const groups = groupBookingsByOrder(bookings);
  const highlightCode = params.get("code");
  const highlightOrder = highlightCode
    ? groups.find((group) => group.bookingCode === highlightCode)
    : null;
  return (
    <div className="container page-space page-enter">
      <div className="page-heading">
        <p className="section-kicker">CUỘC CHƠI CỦA BẠN</p>
        <h1>Lịch đặt sân</h1>
        <p>Xem lại các khung giờ bạn đã đặt.</p>
      </div>
      {params.get("success") && (
        <div className="notice notice-success booking-success-banner" role="status">
          <span>
            Đặt sân thành công{highlightCode ? ` (Mã đơn ${highlightCode})` : ""}. Bạn có thể xem lịch của mình bên dưới.
          </span>
          {highlightOrder && highlightOrder.hasConfirmed && !highlightOrder.hasCancellationRequest && !["paid", "partial"].includes(highlightOrder.paymentStatus) && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setQrOrder(highlightOrder)}
            >
              <QrCode size={16} /> Thanh toán VietQR
            </button>
          )}
        </div>
      )}
      {params.get("cancelRequested") && (
        <div className="notice notice-success booking-success-banner" role="status">
          Đã gửi yêu cầu hủy{highlightCode ? ` cho đơn ${highlightCode}` : ""}. Lịch vẫn được giữ cho đến khi quản lý xác nhận.
        </div>
      )}
      {(error || loadError) && (
        <ErrorNotice
          message={error || loadError}
          onRetry={() => { setError(""); setRefresh((value) => value + 1); }}
        />
      )}
      {loading ? (
        <div className="skeleton skeleton-detail" />
      ) : groups.length ? (
        <div className="booking-list">
          {groups.map((group) => {
            const payBadge = PAYMENT_LABELS[group.paymentStatus] || PAYMENT_LABELS.unpaid;
            return (
              <article className="booking-group-card order-card" key={group.key}>
                <div className="order-card-header">
                  <div className="order-card-main">
                    <div className="order-card-labels">
                      {group.bookingCode && <span className="booking-code-pill">{group.bookingCode}</span>}
                      {group.hasActive && <span className={`pay-badge ${payBadge.cls}`}>{payBadge.text}</span>}
                    </div>
                    <h2>{group.court?.name || "Sân không còn hoạt động"}</h2>
                    <p><MapPin size={15} aria-hidden="true" /> {group.court?.address || "Không có địa chỉ"}</p>
                  </div>
                  <div className="order-card-total">
                    <span>{group.hasActive ? "Tổng lịch còn hiệu lực" : "Tổng đơn"}</span>
                    <strong>{money(group.totalPrice)}</strong>
                    {group.hasConfirmed && !group.hasCancellationRequest && !["paid", "partial"].includes(group.paymentStatus) && group.bookingCode && (
                      <button type="button" className="button button-secondary qr-open-btn" onClick={() => setQrOrder(group)}>
                        <QrCode size={15} /> Thanh toán VietQR
                      </button>
                    )}
                  </div>
                </div>
                {group.note && (
                  <p className="booking-group-note">Ghi chú: {group.note}</p>
                )}
                <div className="order-slots-heading">
                  <span>Khung giờ đã chọn</span>
                  <span>{group.items.length} khung giờ</span>
                </div>
                <div className="order-slots">
                  {group.items.map((booking) => (
                    <div className="order-slot" key={booking._id}>
                      <div className="order-slot-information">
                        <div className="order-slot-time">
                          <Clock3 size={17} aria-hidden="true" />
                          <strong>{time(booking.startMinute)} – {time(booking.startMinute + 30)}</strong>
                          <span
                            className={`status ${booking.status === "cancelled" ? "cancelled" : booking.cancellationRequestedAt || booking.status === "pending_payment" ? "pending" : "confirmed"}`}
                          >
                            {booking.status === "cancelled" ? "Đã hủy" : booking.cancellationRequestedAt ? "Chờ xác nhận hủy" : booking.status === "pending_payment" ? "Chờ thanh toán" : "Đã đặt"}
                          </span>
                        </div>
                        <p><CalendarDays size={15} aria-hidden="true" /> {formatDate(booking.date)}{booking.subCourt && ` · ${booking.subCourt}`}</p>
                        <BookingTimeline booking={booking} />
                      </div>
                      <div className="order-slot-actions">
                        <strong>{money(booking.price)}</strong>
                        {booking.status === "confirmed" && !booking.cancellationRequestedAt &&
                          isFutureSlot(booking.date, booking.startMinute) && (
                            <div className="order-slot-buttons">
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
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        !error && !loadError && (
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
        title="Gửi yêu cầu hủy lịch?"
        confirmLabel="Gửi yêu cầu"
        busy={busy}
        onCancel={() => setCancel(null)}
        onConfirm={cancelBooking}
      >
        Lịch vẫn được giữ cho đến khi chủ sân hoặc admin xác nhận yêu cầu hủy.
        {cancel?.paymentStatus === "paid" && " Việc hủy không tự động hoàn tiền; bạn cần liên hệ chủ sân."}
      </ConfirmDialog>
      <QrDepositDialog
        open={Boolean(qrOrder)}
        order={qrOrder}
        onClose={() => setQrOrder(null)}
        onClaimed={() => setRefresh((value) => value + 1)}
      />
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
