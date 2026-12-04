import { LocateFixed, MapPin, X } from "lucide-react";
import CityPicker from "./CityPicker";
import "./LocationPrompt.css";

export default function LocationPrompt({ loading, error, onLocate, onDismiss, onCity }) {
  return <section className="location-prompt" role="region" aria-label="Xác định vị trí">
    <div className="location-prompt-heading">
      <span className="location-prompt-icon"><MapPin size={20} aria-hidden="true" /></span>
      <div><strong>Thời tiết gần bạn</strong><p>Chưa xác định được khu vực qua IP.</p></div>
      <button type="button" className="location-prompt-close" aria-label="Đóng thông báo vị trí" onClick={onDismiss}><X size={18} /></button>
    </div>
    <p className="location-prompt-copy">Cho phép dùng vị trí thiết bị để xem thời tiết gần bạn, hoặc chọn thành phố.</p>
    {error && <p className="location-prompt-error" role="status">{error}</p>}
    <CityPicker value="" onChange={onCity} allLabel="Chọn tỉnh / thành" />
    <div className="location-prompt-actions">
      <button type="button" className="location-prompt-primary" disabled={loading} onClick={onLocate}><LocateFixed size={16} />{loading ? "Đang xác định…" : "Dùng vị trí của tôi"}</button>
      <button type="button" className="location-prompt-later" onClick={onDismiss}>Để sau</button>
    </div>
  </section>;
}
