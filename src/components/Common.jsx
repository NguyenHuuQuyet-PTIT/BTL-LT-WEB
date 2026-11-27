import { useEffect, useRef } from "react";
import { AlertCircle, ArrowRight, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { money } from "../lib/format";

export function ErrorNotice({ message, onRetry }) {
  return (
    <div className="notice notice-error" role="alert">
      <AlertCircle size={19} />
      <span>{message}</span>
      {onRetry && (
        <button className="text-link" onClick={onRetry}>
          Thử lại
        </button>
      )}
    </div>
  );
}

export function CourtCard({ court, date }) {
  return (
    <article className="court-card">
      <Link
        className="court-image"
        to={`/courts/${court._id}${date ? `?date=${date}` : ""}`}
        aria-label={`Xem sân ${court.name}`}
      >
        <img
          src={court.imageUrl || "/images/court-hero.jpg"}
          alt=""
          loading="lazy"
          onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = "/images/court-hero.jpg";
          }}
        />
        <span className="sport-label">{court.sport}</span>
      </Link>
      <div className="court-card-content">
        <h3>
          <Link to={`/courts/${court._id}${date ? `?date=${date}` : ""}`}>
            {court.name}
          </Link>
        </h3>
        <p className="court-address">
          <MapPin size={15} /> {court.district}, {court.city}
        </p>
        <div className="court-card-bottom">
          <div>
            <span className="price-label">Từ</span>{" "}
            <strong>{money(court.pricePerHour)}</strong>
            <span className="price-unit"> / giờ</span>
          </div>
          <Link
            className="court-link"
            to={`/courts/${court._id}${date ? `?date=${date}` : ""}`}
          >
            Xem lịch <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </article>
  );
}

export function LoadingCards() {
  return (
    <div className="court-grid" aria-label="Đang tải danh sách sân">
      {[1, 2, 3].map((item) => (
        <div className="skeleton-card" key={item}>
          <div className="skeleton skeleton-image" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line short" />
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "Xác nhận",
  busy,
  onCancel,
  onConfirm,
}) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <div className="dialog-body">
        <h2>{title}</h2>
        <p>{children}</p>
        <div className="dialog-actions">
          <button
            className="button button-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            Quay lại
          </button>
          <button
            className="button button-danger"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "Đang xử lý..." : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
