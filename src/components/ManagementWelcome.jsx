import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

export default function ManagementWelcome({ admin = false }) {
  return (
    <section className="management-feature" aria-label="Không gian quản lý Mân Đàn.FC">
      <img src="/images/management-trophy.png" alt="" />
      <div className="management-feature-copy">
        <h2>Cùng tạo nên những cuộc chơi tuyệt vời.</h2>
        <p>{admin ? "Theo dõi và quản lý các sân trên hệ thống." : "Sắp xếp sân và lịch đặt của bạn thật dễ dàng."}</p>
        <Link to={admin ? "/admin/courts" : "/owner/courts"}>
          {admin ? "Xem danh sách sân" : "Quản lý sân của tôi"} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
