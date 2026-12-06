import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, Clock3, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { money, time } from "../lib/format";

const thumbnailSources = new Set([
  "/images/court-badminton.jpg",
  "/images/court-pickleball.jpg",
  "/images/court-hero.jpg",
  ...["badminton", "basketball", "football", "pickleball", "tennis"].flatMap((sport) =>
    [1, 2].map((number) => `/images/courts/${sport}-${number}.jpg`),
  ),
]);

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

export function CourtVisual({ court, className = "", thumbnail = false }) {
  const [failedImages, setFailedImages] = useState([]);
  useEffect(() => setFailedImages([]), [court.imageUrl, thumbnail]);
  const preferred = thumbnail && thumbnailSources.has(court.imageUrl)
    ? court.imageUrl.replace(/\.jpg$/, ".webp")
    : court.imageUrl;
  const imageUrl = failedImages.includes(preferred) ? court.imageUrl : preferred;
  if (imageUrl && !failedImages.includes(imageUrl)) {
    return (
      <img
        className={className}
        src={imageUrl}
        alt={court.directoryOnly && court.photoIllustrative !== false ? `Ảnh minh họa ${court.sport.toLowerCase()}` : `Hình ảnh ${court.name}`}
        loading="lazy"
        onError={() => setFailedImages((images) => [...images, imageUrl])}
      />
    );
  }
  return (
    <div className={`court-art ${className}`} aria-label="Chưa có ảnh thực tế của sân">
      <div className="court-art-lines" aria-hidden="true"><i /><i /><i /></div>
      <span className="court-art-word" aria-hidden="true">MÂN<br />ĐÀN<span>.</span></span>
      <span className="court-art-caption">Chưa có ảnh thực tế</span>
    </div>
  );
}

export function CourtCard({ court, date }) {
  const locationText = court.catalogImported || court.directoryOnly ? court.address : [court.address, court.district, court.city]
    .filter(Boolean)
    .join(", ");
  const subCount = court.subCourts?.length || 1;
  const hasPriceRange =
    Number.isFinite(court.minPricePerHour) &&
    Number.isFinite(court.maxPricePerHour) &&
    court.minPricePerHour < court.maxPricePerHour;
  const listingLabel = court.directoryOnly
    ? (court.hasSchedulePreview ? "Lịch mô phỏng" : court.photoIllustrative === false ? "Tra cứu địa điểm" : "Ảnh minh họa")
    : (court.catalogImported ? "Lịch tham khảo" : "Đặt online");
  return (
    <article className="court-card">
      <Link
        className="court-image"
        to={`/courts/${court._id}${date ? `?date=${date}` : ""}`}
        aria-label={`Xem sân ${court.name}`}
      >
        <CourtVisual court={court} thumbnail />
        <span className="sport-label">{court.sport}</span>
        <span className="court-online-badge">{listingLabel}</span>
      </Link>
      <div className="court-card-content">
        <h3>
          <Link to={`/courts/${court._id}${date ? `?date=${date}` : ""}`}>
            {court.name}
          </Link>
        </h3>
        <p className="court-address">
          <MapPin size={15} /> <span>{locationText}</span>
        </p>
        {!court.directoryOnly && Number.isInteger(court.openMinute) && Number.isInteger(court.closeMinute) && (
          <p className="court-hours">
            <Clock3 size={14} /> {time(court.openMinute)} – {time(court.closeMinute)} · {subCount} sân
            {court.ratingCount > 0 && (
              <span className="court-rating-chip">
                {" "}· ★ {Number(court.ratingAverage || 0).toFixed(1)} ({court.ratingCount})
              </span>
            )}
          </p>
        )}
        <div className="court-card-bottom">
          {!court.directoryOnly && <div className="court-card-price">
            {hasPriceRange && <small className="price-from">Từ </small>}
            <strong>{money(hasPriceRange ? court.minPricePerHour : court.pricePerHour)}</strong>
            <small> / giờ</small>
          </div>}
          <Link
            className="court-link"
            to={`/courts/${court._id}${date ? `?date=${date}` : ""}`}
          >
            {court.catalogImported ? "Xem và chọn sân" : "Xem chi tiết"} <ArrowRight size={16} />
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
        if (!busy) onCancel();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !busy) onCancel();
      }}
    >
      <div className="dialog-body">
        <h2>{title}</h2>
        <p>{children}</p>
        <div className="dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            Quay lại
          </button>
          <button
            type="button"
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
