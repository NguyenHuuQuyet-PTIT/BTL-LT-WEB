import { formatDateTime } from "../lib/format";
import "./BookingTimeline.css";

export function BookingTimeline({ booking }) {
  const events = [
    ["Đặt lúc", booking.createdAt, true],
    ["Xác nhận thanh toán lúc", booking.paidAt, booking.paymentStatus === "paid"],
    ["Yêu cầu hủy lúc", booking.cancellationRequestedAt, Boolean(booking.cancellationRequestedAt)],
    ["Hủy lúc", booking.cancelledAt, booking.status === "cancelled"],
  ];
  return <div className="booking-timeline" aria-label="Các mốc thời gian của lịch đặt">
    {events.filter(([, , show]) => show).map(([label, value]) => (
      <span key={label}><span>{label}:</span>{" "}
        {formatDateTime(value) ? <time dateTime={new Date(value).toISOString()}>{formatDateTime(value)}</time> : "Không có dữ liệu"}
      </span>
    ))}
  </div>;
}
