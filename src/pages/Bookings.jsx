import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarDays, Clock3, MapPin, QrCode } from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { useLiveData } from "../lib/useLiveRevenue";
import { formatDate, isFutureSlot, money, time } from "../lib/format";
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
      awaitingPayment: activeItems.some((item) => item.status === "pending_payment"),
      awaitingVenue: group.items.some((item) => item.status === "requested"),
      hasActive: activeItems.length > 0,
      hasCancellationRequest: activeItems.some((item) => item.cancellationRequestedAt),
      paymentStatus,
    };
  });
}

export default function Bookings() {
  const { user } = useAuth();
  return <BookingHistory key={user.id} userId={user.id} />;
}

function canOpenPayment(group) {
  return Boolean(group.bookingCode) && (group.hasConfirmed || group.awaitingPayment) &&
    !group.hasCancellationRequest && !["paid", "partial"].includes(group.paymentStatus);
}

function BookingHistory({ userId }) {
  const [params] = useSearchParams();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const { data, error: loadError } = useLiveData("/bookings/mine", refresh);
  const bookings = data?.bookings || [];
  const loading = !data && !loadError;
  const [cancel, setCancel] = useState(null);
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
  const paid = highlightOrder?.hasConfirmed && highlightOrder.paymentStatus === "paid";
  const booked = highlightOrder?.hasConfirmed && params.get("paid") !== "1";
  return (
    <div className="container page-space page-enter">
      <div className="page-heading">
        <p className="section-kicker">CUỘC CHƠI CỦA BẠN</p>
        <h1>Lịch đặt sân</h1>
        <p>Xem lại các khung giờ bạn đã đặt.</p>
      </div>
      {params.get("success") === "1" && (paid || booked) && (
        <div className="notice notice-success booking-success-banner" role="status">
          <span>
            {paid ? "Thanh toán thành công" : "Đặt sân thành công"} (Mã đơn {highlightOrder.bookingCode}). Bạn có thể xem lịch của mình bên dưới.
          </span>
        </div>
      )}
      {params.get("cancelRequested") === "1" && highlightOrder?.hasCancellationRequest && (
        <div className="notice notice-success booking-success-banner" role="status">
          Đã gửi yêu cầu hủy cho đơn {highlightOrder.bookingCode}. Lịch vẫn được giữ cho đến khi quản lý xác nhận.
        </div>
      )}
      {params.get("requested") === "1" && highlightOrder?.awaitingVenue && <div className="notice notice-success booking-success-banner" role="status">
        Đã gửi yêu cầu {highlightOrder.bookingCode}. VietQR sẽ hiện khi sân xác nhận lịch và giá.
      </div>}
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
                    <span>{group.awaitingVenue ? "Tổng dự kiến" : group.hasActive ? "Tổng lịch còn hiệu lực" : "Tổng đơn"}</span>
                    <strong>{money(group.totalPrice)}</strong>
                    {canOpenPayment(group) && (
                      <button type="button" className="button button-secondary qr-open-btn" onClick={() => setQrOrder(group)}>
                        <QrCode size={15} /> {group.paymentStatus === "pending_review" ? "Xem trạng thái thanh toán" : "Thanh toán VietQR"}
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
                            className={`status ${booking.status === "cancelled" ? "cancelled" : booking.cancellationRequestedAt || booking.status !== "confirmed" ? "pending" : "confirmed"}`}
                          >
                            {booking.status === "cancelled" ? "Đã hủy" : booking.cancellationRequestedAt ? "Chờ xác nhận hủy" :
                              booking.status === "requested" ? "Chờ sân xác nhận" : booking.status === "pending_payment" ? "Chờ thanh toán" : "Đã đặt"}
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
        order={qrOrder && { ...qrOrder, userId }}
        onClose={() => setQrOrder(null)}
        onClaimed={() => setRefresh((value) => value + 1)}
        onPaid={() => setRefresh((value) => value + 1)}
        onUnavailable={() => setRefresh((value) => value + 1)}
      />
    </div>
  );
}
