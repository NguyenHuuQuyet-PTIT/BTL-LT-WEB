import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CalendarClock, CalendarPlus, CheckCheck, CircleAlert, CircleDollarSign, CircleCheck, X, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { BOOKING_CHANGE_EVENT } from "../lib/bookingChanges";
import "./ManagementNotifications.css";

const details = {
  booking_created: { title: "Lịch đặt mới", action: "vừa đặt", Icon: CalendarPlus },
  payment_claimed: { title: "Khách báo đã chuyển khoản", action: "báo đã chuyển khoản cho", Icon: CircleDollarSign },
  payment_confirmed: { title: "Thanh toán thành công", action: "đã thanh toán", Icon: CircleCheck },
  cancellation_requested: { title: "Yêu cầu hủy lịch", action: "yêu cầu hủy", Icon: XCircle },
  hold_cancelled: { title: "Đã nhả giữ chỗ", action: "đã hủy và trả lại", Icon: XCircle },
  cancellation_confirmed: { title: "Đã xác nhận hủy", Icon: CircleCheck },
  booking_rescheduled: { title: "Đã đổi giờ đặt sân", Icon: CalendarClock },
  payment_after_cancellation: { title: "Cần đối soát khoản chuyển", Icon: CircleAlert },
};

function notificationText(item) {
  const customer = item.customer?.name || "Khách hàng";
  const court = item.court?.name || "sân thể thao";
  if (item.type === "cancellation_confirmed") return `Đã duyệt hủy ${item.slotCount} khung giờ của ${customer} tại ${court}.`;
  if (item.type === "booking_rescheduled") return `Quản trị viên đã đổi giờ chơi của ${customer} tại ${court}.`;
  if (item.type === "payment_after_cancellation") return `Vừa nhận chuyển khoản cho đơn đã hủy của ${customer} tại ${court}. Cần đối soát trước khi xử lý tiền.`;
  const actions = { pending_payment: "vừa giữ chỗ", requested: "vừa gửi yêu cầu đặt" };
  const action = (item.type === "booking_created" && actions[item.bookingStatus]) || details[item.type]?.action || "cập nhật";
  return `${customer} ${action} ${item.slotCount} khung giờ tại ${court}.`;
}

export function ManagementNotifications({ user }) {
  const navigate = useNavigate();
  const wrapper = useRef(null);
  const knownIds = useRef(null);
  const latestTime = useRef(0);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(20);
  const [data, setData] = useState({ notifications: [], unreadCount: 0, total: 0 });
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(false);
  const refreshRef = useRef(() => {});

  useEffect(() => {
    knownIds.current = null;
    latestTime.current = 0;
    setData({ notifications: [], unreadCount: 0, total: 0 });
    setToast(null);
    setOpen(false);
  }, [user.id]);

  useEffect(() => {
    let active = true;
    let loading = false;
    let pending = false;
    async function refresh() {
      if (!active) return;
      if (loading) { pending = true; return; }
      loading = true;
      try {
        const next = await api(`/management/notifications?limit=${limit}`, { portal: "management" });
        if (!active) return;
        const previous = knownIds.current;
        const newItem = previous && next.notifications.find((item) =>
          !item.isRead && !previous.has(item._id) && new Date(item.createdAt).getTime() >= latestTime.current,
        );
        if (newItem) {
          setToast(newItem);
          window.dispatchEvent(new Event(BOOKING_CHANGE_EVENT));
        }
        knownIds.current = new Set(next.notifications.map((item) => item._id));
        latestTime.current = Math.max(latestTime.current, ...next.notifications.map((item) => new Date(item.createdAt).getTime() || 0));
        setData(next);
        setError("");
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        loading = false;
        if (active && pending) { pending = false; refresh(); }
      }
    }
    refreshRef.current = refresh;
    refresh();
    const stream = typeof EventSource === "undefined" ? null : new EventSource("/api/management/notifications/stream", { withCredentials: true });
    stream?.addEventListener("update", () => {
      refresh();
      window.dispatchEvent(new Event(BOOKING_CHANGE_EVENT));
    });
    stream?.addEventListener("open", refresh);
    const visibleRefresh = () => { if (document.visibilityState === "visible") refresh(); };
    const timer = window.setInterval(visibleRefresh, 5000);
    window.addEventListener("focus", visibleRefresh);
    document.addEventListener("visibilitychange", visibleRefresh);
    return () => {
      active = false;
      stream?.close();
      clearInterval(timer);
      window.removeEventListener("focus", visibleRefresh);
      document.removeEventListener("visibilitychange", visibleRefresh);
    };
  }, [user.id, limit]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event) => { if (!wrapper.current?.contains(event.target)) setOpen(false); };
    const closeOnEscape = (event) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function openNotification(item) {
    setError("");
    try {
      if (!item.isRead) await api(`/management/notifications/${item._id}/read`, { method: "PATCH", portal: "management" });
      refreshRef.current();
      setOpen(false);
      setToast(null);
      const base = user.role === "admin" ? "/admin" : "/owner";
      navigate(`${base}/bookings?booking=${encodeURIComponent(item.booking)}`);
    } catch (err) { setError(err.message); }
  }

  async function markAllRead() {
    setBusy(true);
    setError("");
    try {
      await api("/management/notifications/read-all", { method: "PATCH", portal: "management" });
      refreshRef.current();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <div className="management-notifications" ref={wrapper}>
    <button type="button" className="management-notification-bell" onClick={() => setOpen((value) => !value)}
      aria-label={data.unreadCount ? `Thông báo, ${data.unreadCount} chưa đọc` : "Thông báo"} aria-expanded={open}>
      <Bell size={20} aria-hidden="true" />
      {data.unreadCount > 0 && <span className="management-notification-count">{data.unreadCount > 99 ? "99+" : data.unreadCount}</span>}
    </button>
    {open && <section className="management-notification-panel" aria-label="Thông báo quản lý">
      <div className="management-notification-heading">
        <div><strong>Thông báo</strong><span>{data.unreadCount ? `${data.unreadCount} chưa đọc` : "Bạn đã xem hết"}</span></div>
        <button type="button" onClick={markAllRead} disabled={busy || !data.unreadCount}><CheckCheck size={16} /> Đọc tất cả</button>
      </div>
      {error && <p className="management-notification-error" role="alert">{error}</p>}
      <div className="management-notification-list" role="group" aria-label="Danh sách thông báo" tabIndex={0}>
        {data.notifications.length ? data.notifications.map((item) => {
          const info = details[item.type] || details.booking_created;
          const Icon = info.Icon;
          return <button type="button" key={item._id} className={`management-notification-item${item.isRead ? "" : " is-unread"}`}
            onClick={() => openNotification(item)}>
            <span className={`management-notification-icon ${item.type}`}><Icon size={18} /></span>
            <span className="management-notification-copy">
              <strong>{info.title}</strong><span>{notificationText(item)}</span>
              <small>{item.bookingCode && `${item.bookingCode} · `}{formatDateTime(item.createdAt)}</small>
            </span>
            {!item.isRead && <i className="management-notification-dot" aria-label="Chưa đọc" />}
          </button>;
        }) : <div className="management-notification-empty"><Bell size={22} /><strong>Chưa có thông báo</strong><span>Lịch đặt mới và yêu cầu hủy sẽ xuất hiện tại đây.</span></div>}
      </div>
      {data.notifications.length < Math.min(data.total, 100) && <button type="button" className="management-notification-more" onClick={() => setLimit((value) => Math.min(value + 20, 100))}>Xem thêm</button>}
      {data.total > 100 && data.notifications.length >= 100 && <p className="management-notification-more">Đang hiển thị 100 thông báo gần nhất.</p>}
    </section>}
    <div className="management-notification-live" aria-live="polite">
      {toast && !open && <div className="management-notification-toast">
        <button type="button" className="management-notification-toast-main" onClick={() => openNotification(toast)}>
          <Bell size={18} /><span><strong>{details[toast.type]?.title || "Thông báo mới"}</strong><small>{notificationText(toast)}</small></span>
        </button>
        <button type="button" className="management-notification-dismiss" onClick={() => setToast(null)} aria-label="Đóng thông báo"><X size={16} /></button>
      </div>}
    </div>
  </div>;
}
