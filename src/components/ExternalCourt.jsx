import { ArrowLeft, Clock3, ExternalLink, MapPin, Phone } from "lucide-react";
import { Link } from "react-router-dom";
import { CourtVisual } from "./Common";

export function ExternalCourt({ court }) {
  let bookingUrl = "https://datlich.alobo.vn/";
  try {
    const url = new URL(court.source?.bookingUrl);
    if (url.protocol === "https:" && url.hostname === "datlich.alobo.vn") bookingUrl = url.href;
  } catch { /* Use the public ALOBO homepage when no venue link is available. */ }
  const directLink = new URL(bookingUrl).pathname.startsWith("/san/");
  return (
    <div className="container page-space page-enter external-detail">
      <Link to="/" className="back-link"><ArrowLeft size={16} /> Tất cả sân</Link>
      <div className="detail-heading">
        <div>
          <span className="category-text">{court.sport} · {court.city}</span>
          <h1>{court.name}</h1>
          <p><MapPin size={17} /> {court.address}</p>
        </div>
      </div>
      <div className="detail-layout">
        <div>
          <CourtVisual court={court} className="detail-cover" />
          <div className="detail-about external-about">
            <h2>Thông tin sân</h2>
            <p>Thông tin địa chỉ và giờ hoạt động có thể thay đổi. Bạn nên kiểm tra lại trước khi đến sân.</p>
            {(court.source?.publishedHours || court.source?.contactPhone) && (
              <div className="detail-facts external-facts">
                {court.source.publishedHours && <span><Clock3 size={18} /> Giờ hoạt động: {court.source.publishedHours}</span>}
                {court.source.contactPhone && <span><Phone size={18} /> {court.source.contactPhone}</span>}
              </div>
            )}
          </div>
        </div>
        <aside className="booking-summary">
          <div className="summary-card external-summary">
            <span className="summary-label">THÔNG TIN ĐẶT SÂN</span>
            <h2>Xem lịch và giá sân</h2>
            <p>Bạn sẽ được chuyển sang trang đặt lịch bên ngoài để xem giá và khung giờ hiện có.</p>
            <a className="button button-primary button-wide" href={bookingUrl} target="_blank" rel="noreferrer">Xem lịch &amp; đặt sân <ExternalLink size={17} /></a>
            <p className="summary-note">{directLink ? "Trang đặt lịch sẽ mở trong cửa sổ mới." : `Trên trang mở ra, tìm tên “${court.name}” để đặt lịch.`}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
