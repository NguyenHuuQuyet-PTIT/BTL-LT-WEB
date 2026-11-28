import { formatDate, isFutureSlot, money, time } from "../lib/format";
import "./ManagementBookingsTable.css";

const payLabels = {
  unpaid: ["Chưa thanh toán", "unpaid"],
  pending_review: ["Chờ xác nhận", "pending"],
  paid: ["Đã thanh toán", "paid"],
};
const statusLabels = {
  confirmed: ["Đã đặt", "confirmed"],
  pending_payment: ["Giữ chỗ (30p)", "pending"],
  cancelled: ["Đã hủy", "cancelled"],
};

function groupedBookings(bookings) {
  const groups = new Map();
  for (const booking of bookings) {
    const key = booking.bookingCode
      ? JSON.stringify([booking.bookingCode, booking.court?._id || null, booking.user?._id || null])
      : booking._id;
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

export function ManagementBookingsTable({ bookings, busy, onApprove, onCancel }) {
  const groups = groupedBookings(bookings);
  if (!groups.length) return <p className="muted">Chưa có lịch đặt nào.</p>;
  return <div className="managed-orders">
    {groups.map(({ key, items }) => {
      const first = items[0];
      const active = items.filter((item) => item.status === "confirmed" || item.status === "pending_payment");
      const unpaid = active.find((item) => item.paymentStatus !== "paid");
      const canCancel = active.length > 0 && (active.every((item) => item.status === "pending_payment") ||
        active.every((item) => isFutureSlot(item.date, item.startMinute)));
      return <article className="managed-order" key={key}>
        <div className="managed-order-main">
          <div className="managed-order-title">
            {first.bookingCode && <span className="booking-code-pill">{first.bookingCode}</span>}
            <strong>{first.court?.name || "Sân không còn tồn tại"}</strong>
          </div>
          <p className="managed-order-customer">{first.user?.name || "Khách hàng"} · {items.length} khung giờ</p>
          <div className="managed-order-slots" aria-label="Các khung giờ trong đơn">
            {items.map((item) => <span className="managed-order-slot" key={item._id}>
              <strong>{item.subCourt || "Sân 1"}</strong>
              {" · "}{formatDate(item.date)}{" · "}{time(item.startMinute)} – {time(item.startMinute + 30)}
              {item.status === "cancelled" && <small> · Đã hủy</small>}
            </span>)}
          </div>
        </div>
        <div className="managed-order-summary">
          <div><span className="managed-order-caption">Tổng giá</span><strong>{money(items.reduce((sum, item) => sum + Number(item.price || 0), 0))}</strong></div>
          <div><span className="managed-order-caption">Thanh toán</span><BadgeList items={active.length ? active : items} field="paymentStatus" labels={payLabels} className="pay-badge" fallback="unpaid" /></div>
          <div><span className="managed-order-caption">Trạng thái</span><BadgeList items={items} field="status" labels={statusLabels} className="status" fallback="cancelled" /></div>
        </div>
        {(unpaid || canCancel) && <div className="managed-order-actions">
          {unpaid && <button type="button" className="text-link" disabled={busy} onClick={() => onApprove(unpaid._id)}>Xác nhận đã TT</button>}
          {canCancel && <button type="button" className="text-link danger-text" disabled={busy} onClick={() => onCancel(active[0])}>{active.every((item) => item.status === "pending_payment") ? "Hủy giữ chỗ" : "Hủy đơn"}</button>}
        </div>}
      </article>;
    })}
  </div>;
}
