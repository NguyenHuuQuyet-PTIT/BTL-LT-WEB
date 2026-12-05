import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarDays, Clock3, MapPin, QrCode } from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { notifyBookingChange } from "../lib/bookingChanges";
import { groupBookingsByOrder } from "../lib/bookingHistory";
import { useLiveData } from "../lib/useLiveRevenue";
import { formatDate, money, time } from "../lib/format";
import { ConfirmDialog, ErrorNotice } from "../components/Common";
import { QrDepositDialog } from "../components/QrDepositDialog";
import { BookingTimeline } from "../components/BookingTimeline";
import "./Bookings.css";

const PAYMENT_LABELS = {
  unpaid: { text: "Chưa thanh toán", cls: "unpaid" },
  pending_review: { text: "Đang đối soát", cls: "pending" },
  paid: { text: "Đã thanh toán", cls: "paid" },
  partial: { text: "Thanh toán một phần", cls: "pending" },
};

const SECTION_TITLES = {
  upcoming: "Lịch sắp tới",
  pending: "Chờ thanh toán",
  requested: "Chờ sân xác nhận",
  past: "Lịch sử",
};

export default function Bookings() {
  const { user } = useAuth();
  return <BookingHistory key={user.id} userId={user.id} />;
}

function bookingStatus({ status, holdActive, cancellationRequestedAt }) {
  if (status === "cancelled") return ["Đã hủy", "cancelled"];
  if (status === "pending_payment" && !holdActive) return ["Hết giữ chỗ", "cancelled"];
  if (cancellationRequestedAt) return ["Chờ xác nhận hủy", "pending"];
  if (status === "pending_payment") return ["Chờ thanh toán", "pending"];
  if (status === "requested") return ["Chờ sân xác nhận", "pending"];
  return ["Đã đặt", "confirmed"];
}

function BookingOrderCard({ group, now, onPay, onCancelHold, onCancelSlot }) {
  const payBadge = PAYMENT_LABELS[group.paymentStatus];
  return (
    <article className="booking-group-card order-card">
      <div className="order-card-header">
        <div className="order-card-main">
          <div className="order-card-labels">
            {group.bookingCode && <span className="booking-code-pill">{group.bookingCode}</span>}
            {group.hasActive && <span className={`pay-badge ${payBadge.cls}`}>{payBadge.text}</span>}
          </div>
          <h3>{group.court?.name || "Sân không còn hoạt động"}</h3>
          {group.court?.address && <p><MapPin size={15} aria-hidden="true" />{group.court.address}</p>}
        </div>
        <div className="order-card-total">
          <span>{group.awaitingVenue ? "Tổng dự kiến" : group.hasActive && group.hasCancelledSlot ? "Tổng lịch còn hiệu lực" : "Tổng đơn"}</span>
          <strong>{money(group.totalPrice)}</strong>
          {group.canOpenPayment && (
            <button type="button" className="button button-secondary qr-open-btn" onClick={() => onPay(group)}>
              <QrCode size={15} aria-hidden="true" /> {group.paymentStatus === "pending_review" ? "Xem trạng thái thanh toán" : "Thanh toán VietQR"}
            </button>
          )}
          {group.canCancelHold && (
            <button type="button" className="text-link danger-text" onClick={() => onCancelHold(group.bookingCode)}>
              Hủy giữ chỗ
            </button>
          )}
        </div>
      </div>
      {group.note && <p className="booking-group-note">Ghi chú: {group.note}</p>}
      <div className="order-slots-heading">
        <span>Khung giờ đã chọn</span>
        <span>{group.items.length} khung giờ</span>
      </div>
      <div className="order-slots">
        {group.items.map((booking) => {
          const [statusLabel, statusClass] = bookingStatus(booking);
          return (
            <div className="order-slot" key={booking._id}>
              <div className="order-slot-information">
                <div className="order-slot-time">
                  <Clock3 size={17} aria-hidden="true" />
                  <strong>{time(booking.startMinute)} – {time(booking.startMinute + 30)}</strong>
                  <span className={`status ${statusClass}`}>{statusLabel}</span>
                </div>
                <p><CalendarDays size={15} aria-hidden="true" /> {formatDate(booking.date)}{booking.subCourt && ` · ${booking.subCourt}`}</p>
                <BookingTimeline booking={booking} />
              </div>
              <div className="order-slot-actions">
                <strong>{money(booking.price)}</strong>
                {booking.status === "confirmed" && !booking.cancellationRequestedAt && booking.playAt > now && (
                  <button type="button" className="text-link danger-text" onClick={() => onCancelSlot(booking)}>Hủy lịch</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function BookingHistory({ userId }) {
  const [params] = useSearchParams();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const { data, error: loadError } = useLiveData("/bookings/mine", refresh, userId);
  const bookings = data?.bookings || [];
  const loading = !data && !loadError;
  const [cancel, setCancel] = useState(null);
  const [qrOrder, setQrOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  async function cancelBooking() {
    if (!cancel || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const path = cancel.group ? `group/${encodeURIComponent(cancel.bookingCode)}` : cancel.id;
      const { cancelled, requested } = await api(`/bookings/${path}/cancel`, {
        method: "PATCH", headers: { "X-Cart-User": userId },
      });
      if (requested) setNotice("Đã gửi yêu cầu hủy lịch. Lịch vẫn được giữ trong lúc chờ xác nhận.");
      else if (cancelled) setNotice(cancel.group ? "Đã hủy giữ chỗ. Các khung giờ đã được mở lại." : "Đã hủy lịch và mở lại khung giờ.");
    } catch (err) {
      setError(err.message);
    } finally {
      setCancel(null);
      setBusy(false);
    }
  }
  const now = Date.now();
  const sections = Object.entries(groupBookingsByOrder(bookings, now)).filter(([, groups]) => groups.length);
  const highlightCode = params.get("code");
  const highlightOrder = highlightCode
    ? sections.flatMap(([, groups]) => groups).find((group) => group.bookingCode === highlightCode)
    : null;
  const paid = highlightOrder?.hasConfirmed && highlightOrder.paymentStatus === "paid";
  const booked = highlightOrder?.hasConfirmed && params.get("paid") !== "1";
  const holdCancelled = params.get("cancelled") === "1" && highlightOrder?.hasCancelledSlot;
  return (
    <div className="container page-space page-enter">
      <div className="page-heading">
        <h1>Lịch đặt sân</h1>
        <p>Lịch sắp tới được xếp theo giờ chơi gần nhất.</p>
      </div>
      {!notice && params.get("success") === "1" && (paid || booked) && (
        <div className="notice notice-success booking-success-banner" role="status">
          <span>
            {paid && highlightOrder.totalPrice > 0 ? "Thanh toán thành công" : "Đặt sân thành công"} (Mã đơn {highlightOrder.bookingCode}). Bạn có thể xem lịch của mình bên dưới.
          </span>
        </div>
      )}
      {!notice && params.get("cancelRequested") === "1" && highlightOrder?.hasCancellationRequest && (
        <div className="notice notice-success booking-success-banner" role="status">
          Đã gửi yêu cầu hủy cho đơn {highlightOrder.bookingCode}.
        </div>
      )}
      {(notice || holdCancelled) && <div className="notice notice-success booking-success-banner" role="status">
        {notice || `Đã hủy giữ chỗ cho đơn ${highlightOrder.bookingCode}. Các khung giờ đã được mở lại.`}
      </div>}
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
      ) : sections.length ? (
        <div className="booking-history-sections">
          {sections.map(([kind, groups]) => (
            <section className={`booking-history-section is-${kind}`} key={kind} aria-labelledby={`booking-${kind}`}>
              <div className="booking-history-section-heading">
                <h2 id={`booking-${kind}`}>{SECTION_TITLES[kind]}</h2>
                <span>{groups.length} đơn</span>
              </div>
              <div className="booking-list">
                {groups.map((group) => <BookingOrderCard
                  key={group.key} group={group} now={now} onPay={setQrOrder}
                  onCancelHold={(bookingCode) => setCancel({ bookingCode, group: true })}
                  onCancelSlot={(slot) => setCancel({ id: slot._id, paid: slot.paymentStatus === "paid" })}
                />)}
              </div>
            </section>
          ))}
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
        title={cancel?.paid ? "Gửi yêu cầu hủy lịch?" : cancel?.group ? "Hủy giữ chỗ?" : "Hủy lịch?"}
        confirmLabel={cancel?.paid ? "Gửi yêu cầu" : cancel?.group ? "Hủy giữ chỗ" : "Hủy lịch"}
        busy={busy}
        onCancel={() => setCancel(null)}
        onConfirm={cancelBooking}
      >
        {cancel?.paid ? "Lịch vẫn được giữ trong lúc chờ xác nhận. Bạn cần liên hệ sân để được hướng dẫn hoàn tiền." :
          "Sau khi hủy, người khác có thể đặt khung giờ này ngay. Nếu đã chuyển khoản, hãy chờ đối soát trước khi hủy."}
      </ConfirmDialog>
      <QrDepositDialog
        open={Boolean(qrOrder)}
        order={qrOrder && { ...qrOrder, userId }}
        onClose={() => setQrOrder(null)}
        onPaid={notifyBookingChange}
        onUnavailable={notifyBookingChange}
      />
    </div>
  );
}
