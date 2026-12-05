import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

export default function ManagementWelcome({ admin = false }) {
  return (
    <section className="management-feature" aria-label="Không gian quản lý Mân Đàn.FC">
      <img src="/images/management-trophy.png" alt="" />
      <div className="management-feature-copy">
        <h2>{admin ? "Điều hành hệ thống sân" : "Điều hành sân của bạn"}</h2>
        <p>{admin ? "Xem danh sách sân, người phụ trách và trạng thái hoạt động." : "Cập nhật giá, giờ mở cửa và thông tin các sân bạn phụ trách."}</p>
        <Link to={admin ? "/admin/courts" : "/owner/courts"}>
          {admin ? "Xem danh sách sân" : "Quản lý sân của tôi"} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
