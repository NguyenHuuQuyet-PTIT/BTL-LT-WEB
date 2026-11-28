import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  ArrowLeft,
  CalendarDays,
  Clock3,
  ExternalLink,
  MapPin,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { api } from "../lib/api";
import { formatDate, money, time, today } from "../lib/format";
import { setCart } from "../store";
import { ConfirmDialog, CourtVisual, ErrorNotice } from "../components/Common";

export default function CourtDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const initialDate = params.get("date");
  const [date, setDate] = useState(
    initialDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(initialDate) &&
      initialDate >= today()
      ? initialDate
      : today(),
  );
  const [court, setCourt] = useState(null);
  const [slots, setSlots] = useState([]);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(true);
  const [error, setError] = useState("");
  const [slotError, setSlotError] = useState("");
  const [replace, setReplace] = useState(false);
  const cart = useSelector((state) => state.cart);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api(`/courts/${id}`)
      .then((data) => {
        if (active) setCourt(data.court);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);
  useEffect(() => {
    if (!court || court._id !== id) return;
    let active = true;
    setSlotsLoading(true);
    setSelected([]);
    setSlotError("");
    api(`/courts/${id}/availability?date=${encodeURIComponent(date)}`)
      .then((data) => {
        if (active) setSlots(data.slots);
      })
      .catch((err) => {
        if (active) setSlotError(err.message);
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, date, court]);
  function toggle(start) {
    setSelected((current) =>
      current.includes(start)
        ? current.filter((item) => item !== start)
        : [...current, start].sort((a, b) => a - b),
    );
  }
  function saveCart() {
    dispatch(
      setCart({
        court: {
          _id: court._id,
          name: court.name,
          imageUrl: court.imageUrl,
          sport: court.sport,
          pricePerHour: court.pricePerHour,
          address: court.address,
        },
        date,
        starts: selected,
      }),
    );
    navigate("/cart");
  }
  function add() {
    if (cart.starts.length && (cart.court?._id !== id || cart.date !== date))
      setReplace(true);
    else saveCart();
  }

  if (loading)
    return (
      <div className="container page-space">
        <div className="skeleton skeleton-detail" />
      </div>
    );
  if (error || !court)
    return (
      <div className="container page-space">
        <ErrorNotice message={error || "Không tìm thấy sân."} />
        <Link className="text-link back-link" to="/">
          ← Quay lại tìm sân
        </Link>
      </div>
    );
  const mapQuery = encodeURIComponent(
    `${court.name}, ${court.address}, ${court.district}, ${court.city}`,
  );
  return (
    <div className="container page-space page-enter">
      <Link to="/" className="back-link">
        <ArrowLeft size={16} /> Tất cả sân
      </Link>
      <div className="detail-heading">
        <div>
          <span className="category-text">{court.sport}</span>
          <h1>{court.name}</h1>
          <p>
            <MapPin size={17} /> {court.address}, {court.district}, {court.city}
            <a
              className="detail-map-link"
              href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Chỉ đường <ExternalLink size={14} />
            </a>
          </p>
        </div>
        <div className="detail-price">
          <strong>{money(court.pricePerHour)}</strong>
          <span> / giờ</span>
        </div>
      </div>
      <div className="detail-layout">
        <div className="detail-main">
          <CourtVisual court={court} className="detail-cover" />
          <div className="detail-about">
            <h2>Về sân này</h2>
            <p>
              {court.description ||
                "Chọn thời gian phù hợp và đặt sân trực tiếp trên Mân Đàn.FC."}
            </p>
            <div className="detail-facts">
              <span>
                <Clock3 size={18} /> Mở cửa {time(court.openMinute)} –{" "}
                {time(court.closeMinute)}
              </span>
              {court.contactPhone && (
                <a href={`tel:${court.contactPhone.replace(/\s+/g, "")}`}>
                  <Phone size={18} /> {court.contactPhone}
                </a>
              )}
              <span>
                <ShieldCheck size={18} /> Xác nhận lịch trực tuyến
              </span>
            </div>
          </div>
          <section className="schedule-section">
            <div className="schedule-header">
              <div>
                <p className="section-kicker">LỊCH TRỐNG</p>
                <h2>Chọn giờ bạn muốn chơi</h2>
                <p>Mỗi khung giờ có thời lượng 30 phút.</p>
              </div>
              <label className="date-control">
                <CalendarDays size={18} />
                <span className="sr-only">Ngày đặt sân</span>
                <input
                  type="date"
                  min={today()}
                  value={date}
                  onChange={(event) => setDate(event.target.value || today())}
                />
              </label>
            </div>
            {slotError ? (
              <ErrorNotice message={slotError} />
            ) : slotsLoading ? (
              <div className="skeleton skeleton-slots" />
            ) : (
              <>
                <div className="slot-legend">
                  <span>
                    <i /> Còn trống
                  </span>
                  <span>
                    <i className="selected" /> Đã chọn
                  </span>
                  <span>
                    <i className="unavailable" /> Không khả dụng
                  </span>
                </div>
                <div className="slot-grid">
                  {slots.map((slot) => (
                    <button
                      key={slot.startMinute}
                      className={`slot ${selected.includes(slot.startMinute) ? "selected" : ""}`}
                      disabled={!slot.available}
                      aria-pressed={selected.includes(slot.startMinute)}
                      onClick={() => toggle(slot.startMinute)}
                    >
                      {time(slot.startMinute)}{" "}
                      <small>– {time(slot.startMinute + 30)}</small>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
        <aside className="booking-summary">
          <div className="summary-card">
            <span className="summary-label">LỊCH BẠN ĐÃ CHỌN</span>
            <h2>Thông tin đặt sân</h2>
            <div className="summary-line">
              <span>Ngày chơi</span>
              <strong>{formatDate(date)}</strong>
            </div>
            <div className="summary-line">
              <span>Khung giờ</span>
              <strong>
                {selected.length ? `${selected.length} khung` : "Chưa chọn"}
              </strong>
            </div>
            {selected.length > 0 && (
              <p className="summary-times">
                {selected.map((start) => time(start)).join(" · ")}
              </p>
            )}
            <div className="summary-total">
              <span>Tạm tính</span>
              <strong>
                {money(Math.round(court.pricePerHour / 2) * selected.length)}
              </strong>
            </div>
            <button
              className="button button-primary button-wide"
              disabled={!selected.length}
              onClick={add}
            >
              Tiếp tục đặt sân
            </button>
            <p className="summary-note">
              Bạn sẽ xem lại thông tin trước khi xác nhận.
            </p>
          </div>
        </aside>
      </div>
      <ConfirmDialog
        open={replace}
        title="Thay đổi giỏ đặt sân?"
        confirmLabel="Thay giỏ hiện tại"
        onCancel={() => setReplace(false)}
        onConfirm={saveCart}
      >
        Giỏ hiện tại có lịch ở sân hoặc ngày khác. Các khung giờ cũ sẽ được thay
        bằng lựa chọn mới.
      </ConfirmDialog>
    </div>
  );
}
