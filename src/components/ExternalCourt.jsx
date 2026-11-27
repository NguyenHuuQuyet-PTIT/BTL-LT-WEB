import { ArrowLeft, Clock3, MapPin, Phone } from "lucide-react";
import { Link } from "react-router-dom";
import { CourtVisual } from "./Common";

export function ExternalCourt({ court }) {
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
            {(court.publishedHours || court.contactPhone) && (
              <div className="detail-facts external-facts">
                {court.publishedHours && <span><Clock3 size={18} /> Giờ hoạt động: {court.publishedHours}</span>}
                {court.contactPhone && <span><Phone size={18} /> {court.contactPhone}</span>}
              </div>
            )}
          </div>
        </div>
        <aside className="booking-summary">
          <div className="summary-card external-summary">
            <span className="summary-label">THÔNG TIN ĐẶT SÂN</span>
            <h2>Lịch đặt chưa cập nhật</h2>
            <p>Giá và lịch trống của sân hiện chưa có trên Mân Đàn.FC.</p>
            {court.contactPhone && <p>Liên hệ sân: <strong>{court.contactPhone}</strong></p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
