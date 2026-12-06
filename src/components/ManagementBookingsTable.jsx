import { useState } from "react";
import { formatDate, isFutureSlot, money, time } from "../lib/format";
import { ConfirmDialog } from "./Common";
import { BookingTimeline } from "./BookingTimeline";
import "./ManagementBookingsTable.css";

const payLabels = {
  unpaid: ["Chưa thanh toán", "unpaid"],
  pending_review: ["Chờ xác nhận", "pending"],
  paid: ["Đã thanh toán", "paid"],
};
const statusLabels = {
  confirmed: ["Đã đặt", "confirmed"],
  pending_payment: ["Đang giữ chỗ", "pending"],
  requested: ["Chờ xác nhận sân", "pending"],
  cancelled: ["Đã hủy", "cancelled"],
  cancellation_requested: ["Chờ xác nhận hủy", "pending"],
};

function groupedBookings(bookings) {
  const groups = new Map();
  for (const booking of bookings) {
    const key = booking.orderGroupId || (booking.bookingCode
      ? JSON.stringify([booking.bookingCode, booking.court?._id || null, booking.user?._id || null])
      : booking._id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(booking);
  }
  return [...groups.entries()].map(([key, items]) => ({
    key,
    items: items.sort((a, b) => a.date.localeCompare(b.date) || a.startMinute - b.startMinute),
  }));
}

function BadgeList({ items, field, labels, className, fallback }) {
  const counts = new Map();
  for (const item of items) {
    const value = item[field] || fallback;
    counts.set(value, (counts.get(value) || 0) + 1);
  }
  return <div className="managed-order-badges">{[...counts].map(([value, count]) => {
    const [label, style] = labels[value] || [value, ""];
    return <span className={`${className} ${style}`} key={value}>{label}{counts.size > 1 ? ` · ${count}` : ""}</span>;
  })}</div>;
}

export function ManagementBookingsTable({ bookings, busy, onApprove, onCancel, onEdit }) {
  const [venueAction, setVenueAction] = useState(null);
  const [paymentAction, setPaymentAction] = useState(null);
  const groups = groupedBookings(bookings);
  const pendingCount = bookings.filter((item) => item.paymentStatus === "paid" && item.cancellationRequestedAt && item.status !== "cancelled").length;
  if (!groups.length) return <p className="muted">Chưa có lịch đặt nào.</p>;
  return <div className="managed-orders">
    {pendingCount > 0 && <div className="managed-cancellation-notice" role="status">Có {pendingCount} khung giờ đang chờ xác nhận hủy trong trang này.</div>}
    {groups.map(({ key, items }) => {
      const first = items[0];
      const active = items.filter((item) => item.status === "confirmed" || item.status === "pending_payment");
      const unpaid = active.filter((item) => item.paymentStatus !== "paid" && !item.cancellationRequestedAt);
      const requested = active.filter((item) => item.paymentStatus === "paid" && item.cancellationRequestedAt);
      const venueRequest = items.find((item) => item.status === "requested");
      return <article className="managed-order" key={key}>
        <div className="managed-order-main">
          <div className="managed-order-title">
            {first.bookingCode && <span className="booking-code-pill">{first.bookingCode}</span>}
            <strong>{first.court?.name || "Sân không còn tồn tại"}</strong>
          </div>
          <p className="managed-order-customer">{first.user?.name || "Khách hàng"} · {items.length} khung giờ</p>
          <div className="managed-order-slots" aria-label="Các khung giờ trong đơn">
            {items.map((item) => <div className="managed-order-slot" key={item._id}>
              <strong>{item.subCourt || "Sân 1"}</strong>
              {" · "}{formatDate(item.date)}{" · "}{time(item.startMinute)} – {time(item.startMinute + 30)}
              {item.status === "cancelled" && <small> · Đã hủy</small>}
              {item.status !== "cancelled" && item.cancellationRequestedAt && <small> · Chờ xác nhận hủy</small>}
              <BookingTimeline booking={item} />
              {onEdit && item.court?._id && item.status === "confirmed" && !item.cancellationRequestedAt && isFutureSlot(item.date, item.startMinute) && (
                <button type="button" className="text-link managed-edit-slot" disabled={busy} onClick={() => onEdit(item)}
                  aria-label={`Đổi giờ ${item.subCourt || "Sân 1"}, ${formatDate(item.date)}, ${time(item.startMinute)}`}>
                  Đổi giờ
                </button>
              )}
            </div>)}
          </div>
        </div>
        <div className="managed-order-summary">
          <div><span className="managed-order-caption">{active.length && active.length !== items.length ? "Tổng khung còn lại" : "Tổng giá"}</span><strong>{money((active.length ? active : items).reduce((sum, item) => sum + Number(item.price || 0), 0))}</strong></div>
          <div><span className="managed-order-caption">Thanh toán</span><BadgeList items={active.length ? active : items} field="paymentStatus" labels={payLabels} className="pay-badge" fallback="unpaid" /></div>
          <div><span className="managed-order-caption">Trạng thái</span><BadgeList items={items.map((item) => ({ ...item, displayStatus: item.status !== "cancelled" && item.cancellationRequestedAt ? "cancellation_requested" : item.status }))} field="displayStatus" labels={statusLabels} className="status" fallback="cancelled" /></div>
        </div>
        {(unpaid.length > 0 || requested.length > 0 || venueRequest) && <div className="managed-order-actions">
          {venueRequest && <>
            <button type="button" className="text-link" disabled={busy} onClick={() => setVenueAction({ id: venueRequest._id, decision: "accept" })}>Xác nhận lịch và giá</button>
            <button type="button" className="text-link danger-text" disabled={busy} onClick={() => setVenueAction({ id: venueRequest._id, decision: "decline" })}>Từ chối yêu cầu</button>
          </>}
          {unpaid.length > 0 && <button type="button" className="text-link" disabled={busy} onClick={() => setPaymentAction({
            id: unpaid[0]._id, amount: unpaid.reduce((sum, item) => sum + item.price, 0),
          })}>Xác nhận đã thanh toán</button>}
          {requested.length > 0 && <button type="button" className="text-link danger-text" disabled={busy} onClick={() => onCancel(requested[0])}>Xác nhận hủy{requested.length > 1 ? ` (${requested.length} khung)` : ""}</button>}
        </div>}
      </article>;
    })}
    <ConfirmDialog open={Boolean(venueAction)} busy={busy}
      title={venueAction?.decision === "accept" ? "Xác nhận lịch và giá với sân" : "Từ chối yêu cầu đặt sân?"}
      confirmLabel={venueAction?.decision === "accept" ? "Đã đối chiếu với sân" : "Từ chối yêu cầu"}
      onCancel={() => setVenueAction(null)} onConfirm={async () => {
        await onApprove(venueAction.id, venueAction.decision);
        setVenueAction(null);
      }}>
      {venueAction?.decision === "accept"
        ? "Xác nhận khi sân đã đồng ý với các khung giờ và mức giá của đơn. Khách có tối đa 15 phút để thanh toán."
        : "Khách sẽ thấy yêu cầu đã đóng và có thể chọn lại khung giờ."}
    </ConfirmDialog>
    <ConfirmDialog open={Boolean(paymentAction)} busy={busy} title="Xác nhận đã nhận tiền?" confirmLabel="Đã đối soát"
      onCancel={() => setPaymentAction(null)} onConfirm={async () => {
        await onApprove(paymentAction.id);
        setPaymentAction(null);
      }}>
      Xác nhận sau khi đối soát đủ {money(paymentAction?.amount || 0)} cho các khung giờ chưa thanh toán của đơn.
    </ConfirmDialog>
  </div>;
}
