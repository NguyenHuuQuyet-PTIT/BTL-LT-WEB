import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  Image as ImageIcon,
  Info,
  MapPin,
  MessageSquare,
  Phone,
  ReceiptText,
  ShieldCheck,
  Star,
  Tag,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import {
  currentTimeLabel,
  dayTypeLabel,
  formatDate,
  formatDuration,
  isFutureSlot,
  money,
  nextDays,
  time,
  today,
} from "../lib/format";
import { setCart } from "../store";
import { ConfirmDialog, CourtVisual, ErrorNotice } from "../components/Common";
import { useWeatherContext } from "../components/WeatherContext";
import "../court-detail-redesign.css";

const TABS = [
  { id: "schedule", label: "Đặt lịch", Icon: CalendarDays },
  { id: "pricing", label: "Bảng giá", Icon: Tag },
  { id: "info", label: "Thông tin & tiện ích", Icon: Info },
  { id: "gallery", label: "Hình ảnh", Icon: ImageIcon },
  { id: "reviews", label: "Đánh giá", Icon: MessageSquare },
];

const TIME_WINDOWS = [
  { id: "all", label: "Cả ngày", from: 0, to: 1440 },
  { id: "morning", label: "Sáng", from: 0, to: 720 },
  { id: "afternoon", label: "Chiều", from: 720, to: 1080 },
  { id: "evening", label: "Tối", from: 1080, to: 1440 },
];

function parseSlotTime(value) {
  if (value === "24:00") return 1440;
  if (!/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(value ?? "")) return null;
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function readBookingLink(search) {
  const params = new URLSearchParams(search);
  const date = params.get("date");
  const currentDate = today();
  const parsed = new Date(`${date}T00:00:00Z`);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date ?? "") && date >= currentDate &&
    Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  const subCourt = params.get("subCourt");
  const start = parseSlotTime(params.get("start"));
  const end = parseSlotTime(params.get("end"));
  const hasSlot = params.has("subCourt") || params.has("start") || params.has("end");
  const slot = validDate && subCourt && start !== null && end !== null && end > start
    ? { subCourt, start, end }
    : null;
  return { date: validDate ? date : currentDate, slot, invalid: hasSlot && !slot };
}

function linkedSlots(matrix, range, date) {
  if (!isFutureSlot(date, range.start)) return [];
  const row = matrix.find(({ subCourt }) => subCourt === range.subCourt);
  if (!row) return [];
  const available = new Map(row.slots.filter((slot) => slot.available).map((slot) => [slot.startMinute, slot]));
  const selected = [];
  for (let startMinute = range.start; startMinute < range.end; startMinute += 30) {
    const slot = available.get(startMinute);
    if (!slot || !Number.isFinite(slot.price)) return [];
    selected.push({ subCourt: range.subCourt, startMinute, price: slot.price });
  }
  return selected;
}

function CourtMapLink({ address }) {
  const query = encodeURIComponent(address);
  return (
    <a
      className="court-map-link"
      href={`https://www.google.com/maps/search/?api=1&query=${query}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      Google Maps <ExternalLink size={14} aria-hidden="true" />
    </a>
  );
}

function CourtPriceTable({ rows }) {
  return (
    <div className="table-scroll">
      <table className="price-table">
        <thead>
          <tr>
            <th scope="col">Khung giá</th>
            <th scope="col">Ngày áp dụng</th>
            <th scope="col">Khung giờ</th>
            <th scope="col">Giá / giờ</th>
            <th scope="col">Giá / 30 phút</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.dayType}-${row.startMinute}`}>
              <td><strong>{row.label || "Khung giờ"}</strong></td>
              <td>{dayTypeLabel(row.dayType)}</td>
              <td>{time(row.startMinute)} – {time(row.endMinute)}</td>
              <td><strong>{money(row.pricePerHour)}</strong></td>
              <td>{money(row.pricePerSlot ?? Math.round(row.pricePerHour / 2))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CourtDetail() {
  const { id } = useParams();
  const { key, search } = useLocation();
  return <CourtDetailPage key={`${id}:${search}:${key}`} id={id} search={search} />;
}

function CourtDetailPage({ id, search }) {
  const { setContext: setWeatherContext } = useWeatherContext();
  const [bookingLink] = useState(() => readBookingLink(search));
  const [date, setDate] = useState(bookingLink.date);
  const [tab, setTab] = useState("schedule");
  const [timeWindow, setTimeWindow] = useState(TIME_WINDOWS[0]);
  const [court, setCourt] = useState(null);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [availability, setAvailability] = useState({
    subCourts: [],
    times: [],
    matrix: [],
  });
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(true);
  const [error, setError] = useState("");
  const [slotError, setSlotError] = useState("");
  const [linkError, setLinkError] = useState(bookingLink.invalid ? "Khung giờ trong liên kết không hợp lệ. Bạn có thể chọn giờ trên lịch sân." : "");
  const [replace, setReplace] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const [reviewsState, setReviewsState] = useState({
    loading: true,
    reviews: [],
    canReview: false,
    myReview: null,
    ratingAverage: 0,
    ratingCount: 0,
  });
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const lightboxRef = useRef(null);
  const dateStripRef = useRef(null);
  const scheduleRef = useRef(null);
  const matrixRef = useRef(null);
  const summaryRef = useRef(null);
  const pendingLink = useRef(bookingLink.slot);
  const revealLink = useRef(bookingLink.invalid);
  const cart = useSelector((state) => state.cart);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const currentToday = today(now);
  useEffect(() => {
    if (court?._id === id) setWeatherContext({ city: court.city, district: court.district, date, courtId: id, courtName: court.name });
  }, [court, id, date, setWeatherContext]);
  const daysStrip = useMemo(() => nextDays(14, currentToday), [currentToday]);
  const visibleTimes = useMemo(
    () =>
      availability.times.filter((startMinute) =>
        isFutureSlot(date, startMinute, now) &&
        startMinute >= timeWindow.from && startMinute < timeWindow.to,
      ),
    [availability.times, date, now, timeWindow],
  );
  const visibleTimeSet = useMemo(() => new Set(visibleTimes), [visibleTimes]);
  const visibleMatrix = useMemo(
    () =>
      availability.matrix.map((row) => ({
        ...row,
        slots: row.slots.filter((slot) => visibleTimeSet.has(slot.startMinute)),
      })),
    [availability.matrix, visibleTimeSet],
  );

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (date < currentToday) {
      pendingLink.current = null;
      setDate(currentToday);
    }
  }, [date, currentToday]);

  useEffect(() => {
    setSelected((current) =>
      current.filter((item) => isFutureSlot(date, item.startMinute, now)),
    );
  }, [date, now]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setTab("schedule");
    setLightboxIndex(null);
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
    api(`/courts/${id}/reviews`)
      .then((data) => {
        if (!active) return;
        setReviewsState({
          loading: false,
          reviews: data.reviews || [],
          canReview: Boolean(data.canReview),
          myReview: data.myReview || null,
          ratingAverage: Number(data.ratingAverage || 0),
          ratingCount: Number(data.ratingCount || 0),
        });
        if (data.myReview) {
          setReviewRating(data.myReview.rating);
          setReviewComment(data.myReview.comment || "");
        }
      })
      .catch(() => {
        if (active) setReviewsState((prev) => ({ ...prev, loading: false }));
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!court || court._id !== id || !court.bookingEnabled) return;
    let active = true;
    setSlotsLoading(true);
    setSelected([]);
    setSlotError("");
    api(`/courts/${id}/availability?date=${encodeURIComponent(date)}`)
      .then((data) => {
        if (!active) return;
        const matrix = data.matrix || [];
        setAvailability({ subCourts: data.subCourts || ["Sân 1"], times: data.times || [], matrix });
        if (!pendingLink.current || date !== bookingLink.date) return;
        const items = linkedSlots(matrix, pendingLink.current, date);
        pendingLink.current = null;
        revealLink.current = true;
        if (items.length) setSelected(items);
        else setLinkError("Khung giờ được gợi ý không còn trống. Bạn có thể chọn giờ khác trên lịch sân.");
      })
      .catch((err) => {
        if (!active) return;
        if (pendingLink.current) revealLink.current = true;
        setSlotError(err.message);
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, date, court, bookingLink.date]);

  useEffect(() => {
    if (loading || slotsLoading || tab !== "schedule" || !revealLink.current) return;
    revealLink.current = false;
    const firstSlot = matrixRef.current?.querySelector('button[aria-pressed="true"]');
    firstSlot?.focus({ preventScroll: true });
    (firstSlot || scheduleRef.current)?.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  }, [loading, slotsLoading, tab]);

  useEffect(() => {
    if (lightboxIndex !== null) lightboxRef.current?.showModal();
    else lightboxRef.current?.close();
  }, [lightboxIndex]);

  function chooseDate(nextDate) {
    if (date === nextDate) return;
    pendingLink.current = null;
    revealLink.current = false;
    setLinkError("");
    setSelected([]);
    setTimeWindow(TIME_WINDOWS[0]);
    setSlotsLoading(true);
    setDate(nextDate);
  }

  function chooseTimeWindow(window) {
    setTimeWindow(window);
    matrixRef.current?.scrollTo({ left: 0, behavior: "instant" });
  }

  function toggle(subCourt, startMinute, price) {
    setSelected((current) => {
      const exists = current.some(
        (item) =>
          item.subCourt === subCourt && item.startMinute === startMinute,
      );
      if (exists) {
        return current.filter(
          (item) =>
            !(item.subCourt === subCourt && item.startMinute === startMinute),
        );
      }
      if (current.length >= 48) return current;
      return [...current, { subCourt, startMinute, price }].sort(
        (a, b) =>
          a.subCourt.localeCompare(b.subCourt, "vi") ||
          a.startMinute - b.startMinute,
      );
    });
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
          subCourts: court.subCourts,
          address: court.address,
          bookingRequiresConfirmation: court.bookingRequiresConfirmation,
        },
        date,
        items: selected,
      }),
    );
    navigate("/cart");
  }

  function add() {
    if (cart.items.length && (cart.court?._id !== id || cart.date !== date))
      setReplace(true);
    else saveCart();
  }

  async function reloadReviews() {
    const data = await api(`/courts/${id}/reviews`);
    setReviewsState({
      loading: false,
      reviews: data.reviews || [],
      canReview: Boolean(data.canReview),
      myReview: data.myReview || null,
      ratingAverage: Number(data.ratingAverage || 0),
      ratingCount: Number(data.ratingCount || 0),
    });
    setCourt((current) =>
      current
        ? {
            ...current,
            ratingAverage: data.ratingAverage,
            ratingCount: data.ratingCount,
          }
        : current,
    );
  }

  async function submitReview(event) {
    event.preventDefault();
    setReviewBusy(true);
    setReviewError("");
    try {
      await api(`/courts/${id}/reviews`, {
        method: "POST",
        body: { rating: reviewRating, comment: reviewComment },
      });
      await reloadReviews();
    } catch (err) {
      setReviewError(err.message);
    } finally {
      setReviewBusy(false);
    }
  }

  async function deleteMyReview() {
    setReviewBusy(true);
    setReviewError("");
    try {
      await api(`/courts/${id}/reviews/mine`, { method: "DELETE" });
      setReviewRating(5);
      setReviewComment("");
      await reloadReviews();
    } catch (err) {
      setReviewError(err.message);
    } finally {
      setReviewBusy(false);
    }
  }

  async function copyAddress(address) {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedAddress(true);
    } catch {
      setCopiedAddress(false);
    }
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
        <Link className="text-link back-link" to="/" state={{ restoreHome: true }}>
          ← Quay lại tìm sân
        </Link>
      </div>
    );

  if (!court.bookingEnabled) return (
    <div className="container page-space page-enter court-detail-page">
      <Link to="/" state={{ restoreHome: true }} className="back-link"><ArrowLeft size={16} /> Tất cả sân</Link>
      <div className="detail-heading">
        <div>
          <span className="category-text">{court.sport}</span>
          <h1>{court.name}</h1>
          <p className="court-venue-address">
            <MapPin size={17} /> <span>{court.address}</span>
          </p>
          <CourtMapLink address={`${court.name}, ${court.address}`} />
        </div>
        <button type="button" className="button button-secondary" onClick={() => copyAddress(court.address)}>
          {copiedAddress ? "Đã sao chép" : "Sao chép địa chỉ"}
        </button>
      </div>
      <figure className="court-directory-image">
        <CourtVisual court={court} className="detail-cover" />
        {court.photoIllustrative !== false && <figcaption>Ảnh minh họa</figcaption>}
      </figure>
      <p>Sân hiện có thông tin địa điểm. Tính năng đặt trực tuyến đang đóng.</p>
    </div>
  );

  const locationText = court.catalogImported || court.directoryOnly
    ? court.address
    : `${court.address}, ${court.district}, ${court.city}`;
  const gallery =
    Array.isArray(court.gallery) && court.gallery.length
      ? court.gallery
      : court.imageUrl
        ? [court.imageUrl]
        : [];
  const totalSelected = selected.reduce((sum, item) => sum + item.price, 0);
  const priceTable =
    Array.isArray(court.priceTable) && court.priceTable.length
      ? court.priceTable
      : [
          {
            label: "Giá tiêu chuẩn",
            dayType: "all",
            startMinute: court.openMinute,
            endMinute: court.closeMinute,
            pricePerHour: court.pricePerHour,
          },
        ];
  const amenities = Array.isArray(court.amenities) ? court.amenities : [];
  const tomorrowDate = daysStrip[1]?.date;
  const requestBooking = court.bookingRequiresConfirmation === true;

  return (
    <div className={`container page-space page-enter court-detail-page booking-detail-page${selected.length ? " has-selection" : ""}`}>
      <Link to="/" state={{ restoreHome: true }} className="back-link">
        <ArrowLeft size={16} /> Tất cả sân
      </Link>
      <header className="court-booking-masthead">
        <div className="detail-heading">
          <span className="category-text">{court.sport}</span>
          <h1>{court.name}</h1>
          <p className="court-venue-address">
            <MapPin size={17} aria-hidden="true" /> <span>{locationText}</span>
          </p>
          <div className="court-address-actions">
            <CourtMapLink address={`${court.name}, ${locationText}`} />
            <button type="button" className="text-link" onClick={() => copyAddress(locationText)}>
              {copiedAddress ? "Đã sao chép" : "Sao chép địa chỉ"}
            </button>
          </div>
          <div className="detail-facts detail-facts-bar">
            <span>
              <Clock3 size={18} /> Mở cửa {time(court.openMinute)} –{" "}
              {time(court.closeMinute)}
            </span>
            <span>
              <CalendarDays size={18} /> {court.subCourts?.length || 1} sân con
            </span>
            {court.contactPhone && (
              <a href={`tel:${court.contactPhone.replace(/[^0-9+]/g, "")}`}>
                <Phone size={18} /> {court.contactPhone}
              </a>
            )}
            {reviewsState.ratingCount > 0 && (
              <span>
                <Star size={18} /> {reviewsState.ratingAverage.toFixed(1)} ({reviewsState.ratingCount} đánh giá)
              </span>
            )}
          </div>
        </div>
        <div className="court-booking-photo">
          <CourtVisual court={court} className="detail-cover" />
        </div>
      </header>

      <div className="detail-layout">
        <div className="detail-main">
          <div className="detail-tabs" role="tablist" aria-label="Chi tiết sân">
            {TABS.map((item) => {
              const Icon = item.Icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`detail-tab ${active ? "active" : ""}`}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                  {item.id === "gallery" && gallery.length > 0 && (
                    <small>{gallery.length}</small>
                  )}
                  {item.id === "reviews" && reviewsState.ratingCount > 0 && (
                    <small>{reviewsState.ratingCount}</small>
                  )}
                </button>
              );
            })}
          </div>

          {tab === "schedule" && (
            <section className="schedule-section" ref={scheduleRef}>
              <div className="schedule-header">
                <div>
                  <h2>Chọn sân con và khung giờ</h2>
                  <p>Mỗi ô là 30 phút. Giá hiển thị theo từng khung giờ.</p>
                </div>
                <label className="date-control">
                  <CalendarDays size={18} />
                  <span className="sr-only">Ngày đặt sân</span>
                  <input
                    type="date"
                    min={currentToday}
                    value={date}
                    onChange={(event) =>
                      chooseDate(event.target.value || currentToday)
                    }
                  />
                </label>
              </div>

              <div className="date-strip-wrap">
                <button type="button" className="schedule-scroll-button" aria-label="Xem các ngày trước" onClick={() => dateStripRef.current?.scrollBy({ left: -280, behavior: "smooth" })}>
                  <ChevronLeft size={17} />
                </button>
                <div className="date-strip" ref={dateStripRef} role="group" aria-label="Chọn nhanh ngày">
                  {daysStrip.map((day) => (
                    <button
                      key={day.date}
                      type="button"
                      className={`date-chip ${date === day.date ? "active" : ""} ${day.isWeekend ? "weekend" : ""}`}
                      aria-pressed={date === day.date}
                      onClick={() => chooseDate(day.date)}
                    >
                      <span>{day.weekdayLabel}</span>
                      <strong>{day.dayNum}</strong>
                    </button>
                  ))}
                </div>
                <button type="button" className="schedule-scroll-button" aria-label="Xem các ngày tiếp theo" onClick={() => dateStripRef.current?.scrollBy({ left: 280, behavior: "smooth" })}>
                  <ChevronRight size={17} />
                </button>
              </div>

              <div className="booking-slot-tools">
                <div className="booking-time-filters" role="group" aria-label="Lọc theo buổi">
                  {TIME_WINDOWS.map((window) => (
                    <button key={window.id} type="button" aria-pressed={timeWindow.id === window.id} onClick={() => chooseTimeWindow(window)}>
                      {window.label}
                    </button>
                  ))}
                </div>
                <span className="slot-live-clock">
                  <Clock3 size={14} aria-hidden="true" /> Hiện tại: {currentTimeLabel(now)}
                </span>
              </div>

              {linkError && <ErrorNotice message={linkError} />}
              {slotError ? (
                <ErrorNotice message={slotError} />
              ) : slotsLoading ? (
                <div className="skeleton skeleton-slots" />
              ) : visibleTimes.length === 0 ? (
                <div className="matrix-empty">
                  <p>{timeWindow.id !== "all" ? "Khung buổi này không có lịch để chọn." : "Không còn khung giờ trong ngày đã chọn."}</p>
                  {timeWindow.id !== "all" ? (
                    <button type="button" className="button button-secondary" onClick={() => chooseTimeWindow(TIME_WINDOWS[0])}>
                      Xem cả ngày
                    </button>
                  ) : date === currentToday && tomorrowDate && (
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => chooseDate(tomorrowDate)}
                    >
                      Xem lịch ngày mai
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="slot-legend">
                    <span>
                      <i /> {requestBooking ? "Có thể gửi yêu cầu" : "Còn trống"}
                    </span>
                    <span>
                      <i className="selected" /> Đã chọn
                    </span>
                    <span>
                      <i className="booked" /> Đã đặt
                    </span>
                    <span>
                      <i className="locked" /> Khóa
                    </span>
                    <span><i className="tournament-reserved" /> Đã dành cho giải đấu</span>
                  </div>
                  <div className="matrix-scroll-hint">
                    <span>Kéo ngang để xem thêm khung giờ</span>
                    <div>
                      <button type="button" className="schedule-scroll-button" aria-label="Xem giờ trước" onClick={() => matrixRef.current?.scrollBy({ left: -280, behavior: "smooth" })}><ChevronLeft size={16} /></button>
                      <button type="button" className="schedule-scroll-button" aria-label="Xem giờ tiếp theo" onClick={() => matrixRef.current?.scrollBy({ left: 280, behavior: "smooth" })}><ChevronRight size={16} /></button>
                    </div>
                  </div>
                  <div className="matrix-scroll" ref={matrixRef} role="region" aria-label="Bảng giờ đặt sân, cuộn ngang để xem thêm" tabIndex={0}>
                    <table className="matrix-table">
                      <thead>
                        <tr>
                          <th className="matrix-sticky" scope="col">Sân / giờ</th>
                          {visibleTimes.map((startMinute) => (
                            <th key={startMinute} scope="col">{time(startMinute)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleMatrix.map((row) => (
                          <tr key={row.subCourt}>
                            <th className="matrix-sticky" scope="row">
                              {row.subCourt}
                            </th>
                            {row.slots.map((slot) => {
                              const isSelected = selected.some(
                                (item) =>
                                  item.subCourt === row.subCourt &&
                                  item.startMinute === slot.startMinute,
                              );
                              const statusClass = isSelected
                                ? "selected"
                                : slot.tournamentReserved ? "tournament-reserved" : slot.locked
                                  ? "locked"
                                  : slot.booked
                                    ? "booked"
                                    : "";
                              const slotLabel = slot.tournamentReserved ? "Giải đấu" : slot.locked ? "Đã khóa" : slot.booked ? "Đã đặt" : money(slot.price);
                              return (
                                <td key={`${row.subCourt}-${slot.startMinute}`}>
                                  <button
                                    type="button"
                                    className={`slot matrix-cell ${statusClass}`}
                                    disabled={!slot.available || (!isSelected && selected.length >= 48)}
                                    aria-pressed={isSelected}
                                    aria-label={`${row.subCourt}, ${time(slot.startMinute)} đến ${time(slot.startMinute + 30)}, ${slotLabel}`}
                                    title={`${row.subCourt} · ${time(slot.startMinute)}–${time(slot.startMinute + 30)} · ${slotLabel}`}
                                    onClick={() =>
                                      toggle(
                                        row.subCourt,
                                        slot.startMinute,
                                        slot.price,
                                      )
                                    }
                                  >
                                    {slotLabel}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {selected.length >= 48 && <p className="booking-limit-note" role="status">Mỗi lượt đặt tối đa 48 khung giờ.</p>}
                </>
              )}
            </section>
          )}

          {tab === "pricing" && (
            <section className="panel tab-panel">
              <div className="section-heading compact">
                <div>
                  <h2>{requestBooking ? "Giá dự kiến theo khung giờ" : "Đơn giá thuê sân"}</h2>
                  {court.referencePrice && (
                    <p>Giá tham khảo từ cơ sở <strong>{court.referencePrice}</strong></p>
                  )}
                </div>
              </div>
              <CourtPriceTable rows={priceTable} />
            </section>
          )}

          {tab === "info" && (
            <section className="panel tab-panel">
              <div className="detail-about info-intro">
                <h2>Giới thiệu &amp; cơ sở vật chất</h2>
                {court.description && <p>{court.description}</p>}
              </div>
              <div className="info-subcourts">
                <h3>Danh sách sân con ({court.subCourts?.length || 1})</h3>
                <div className="subcourt-pills">
                  {(court.subCourts || ["Sân 1"]).map((name) => (
                    <span className="subcourt-pill static" key={name}>
                      {name}
                    </span>
                  ))}
                </div>
              </div>
              {(amenities.length > 0 || court.catalogImported) && (
                <div className="info-amenities">
                  <h3>Tiện ích tại sân</h3>
                  {amenities.length ? <div className="amenities-grid">
                    {amenities.map((amenity) => (
                      <div className="amenity-item" key={amenity}>
                        <CheckCircle2 size={17} />
                        <span>{amenity}</span>
                      </div>
                    ))}
                  </div> : <p>Chưa có thông tin tiện ích được công bố.</p>}
                </div>
              )}
            </section>
          )}

          {tab === "gallery" && (
            <section className="panel tab-panel">
              <div className="section-heading compact">
                <div>
                  <p className="section-kicker">THƯ VIỆN HÌNH ẢNH</p>
                  <h2>Không gian &amp; mặt sân</h2>
                  <p>Nhấn vào ảnh để phóng to toàn màn hình.</p>
                </div>
              </div>
              {gallery.length ? (
                <div className="gallery-grid">
                  {gallery.map((src, index) => (
                    <button
                      key={`${src}-${index}`}
                      type="button"
                      className="gallery-thumb"
                      onClick={() => setLightboxIndex(index)}
                    >
                      <img
                        src={src}
                        alt={`${court.name} - ảnh ${index + 1}`}
                        loading="lazy"
                      />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted">Chưa có hình ảnh bổ sung cho sân này.</p>
              )}
            </section>
          )}

          {tab === "reviews" && (
            <section className="panel tab-panel">
              <div className="section-heading compact reviews-head">
                <div>
                  <p className="section-kicker">ĐÁNH GIÁ TỪ NGƯỜI CHƠI</p>
                  <h2>
                    {reviewsState.ratingCount > 0
                      ? `${reviewsState.ratingAverage.toFixed(1)} / 5 sao (${reviewsState.ratingCount} đánh giá)`
                      : "Chưa có đánh giá"}
                  </h2>
                  <p>
                    Chỉ khách hàng đã đặt sân tại đây mới có thể gửi đánh giá.
                  </p>
                </div>
              </div>

              {court.referenceReview && (
                <div className="detail-about detail-about-inline">
                  <h3>Nhận xét từ bài giới thiệu của Alobo</h3>
                  <p>{court.referenceReview}</p>
                </div>
              )}

              {reviewsState.canReview && (
                <form className="review-form form-stack" onSubmit={submitReview}>
                  {reviewError && <ErrorNotice message={reviewError} />}
                  <div className="review-stars-picker" role="group" aria-label="Chọn số sao">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        className={`star-btn ${reviewRating >= star ? "active" : ""}`}
                        aria-label={`${star} sao`}
                        onClick={() => setReviewRating(star)}
                      >
                        <Star size={20} fill={reviewRating >= star ? "currentColor" : "none"} />
                      </button>
                    ))}
                    <span className="review-star-text">{reviewRating} / 5 sao</span>
                  </div>
                  <label className="field">
                    <span>Nhận xét của bạn</span>
                    <textarea
                      rows={3}
                      maxLength={800}
                      value={reviewComment}
                      onChange={(event) => setReviewComment(event.target.value)}
                      placeholder="Chia sẻ trải nghiệm về mặt sân, ánh sáng, phục vụ..."
                    />
                  </label>
                  <div className="form-actions">
                    <button className="button button-primary" disabled={reviewBusy}>
                      {reviewBusy
                        ? "Đang gửi..."
                        : reviewsState.myReview
                          ? "Cập nhật đánh giá"
                          : "Gửi đánh giá"}
                    </button>
                    {reviewsState.myReview && (
                      <button
                        type="button"
                        className="text-link danger-text"
                        disabled={reviewBusy}
                        onClick={deleteMyReview}
                      >
                        Xóa đánh giá của tôi
                      </button>
                    )}
                  </div>
                </form>
              )}

              {reviewsState.reviews.length ? (
                <div className="reviews-list">
                  {reviewsState.reviews.map((review) => (
                    <article className="review-card" key={review._id}>
                      <div className="review-card-head">
                        <strong>{review.user?.name || "Người chơi"}</strong>
                        <span className="review-rating-pill">
                          ★ {review.rating}
                        </span>
                      </div>
                      {review.comment && <p>{review.comment}</p>}
                    </article>
                  ))}
                </div>
              ) : (
                <p className="muted">
                  Chưa có nhận xét nào cho sân này. Hãy là người đầu tiên đánh giá sau khi đặt sân!
                </p>
              )}
            </section>
          )}
        </div>

        <aside className="booking-summary" ref={summaryRef} aria-label="Đơn đặt sân" tabIndex={-1}>
          <div className="summary-card">
            <div className="booking-summary-heading">
              <div>
                <h2>Lịch bạn đã chọn</h2>
                <p><CalendarDays size={14} aria-hidden="true" /> {formatDate(date)}</p>
              </div>
              <span className="booking-summary-mark"><ReceiptText size={21} aria-hidden="true" /></span>
            </div>
            <div className="booking-summary-content">
              {selected.length ? (
                <>
                  <div className="summary-line">
                    <span>Thời lượng</span>
                    <strong>{formatDuration(selected.length)} · {selected.length} khung</strong>
                  </div>
                  <ul className="summary-selected-list">
                    {selected.map((item) => (
                      <li className="summary-selected-item" key={`${item.subCourt}-${item.startMinute}`}>
                        <span>
                          <b>{item.subCourt}</b>
                          <small>{time(item.startMinute)} – {time(item.startMinute + 30)}</small>
                        </span>
                        <strong>{money(item.price)}</strong>
                        <button type="button" onClick={() => toggle(item.subCourt, item.startMinute, item.price)}
                          aria-label={`Bỏ ${item.subCourt}, ${time(item.startMinute)} – ${time(item.startMinute + 30)}`}>
                          <X size={15} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <div className="booking-selection-empty">
                  <CalendarPlus size={23} aria-hidden="true" />
                  <strong>Chưa chọn khung giờ</strong>
                  <p>Chọn một hoặc nhiều ô trong lịch sân.</p>
                </div>
              )}
              <div className="summary-total">
                <span>{requestBooking ? "Tạm tính" : "Tổng tiền"}</span>
                <strong aria-live="polite">{selected.length ? money(totalSelected) : "—"}</strong>
              </div>
              <button
                type="button"
                className="button button-primary button-wide booking-continue"
                disabled={!selected.length || !cart.ready}
                onClick={add}
              >
                {requestBooking ? "Xem yêu cầu đặt sân" : "Tiếp tục đặt sân"} <ArrowRight size={18} aria-hidden="true" />
              </button>
              <p className="summary-note">
                <ShieldCheck size={16} aria-hidden="true" />
                {requestBooking ? "Mã VietQR sẽ hiện sau khi quản lý xác nhận giờ và giá." : "Thanh toán VietQR sau khi kiểm tra đơn."}
              </p>
            </div>
          </div>
        </aside>
      </div>

      {selected.length > 0 && <button type="button" className="booking-review-dock" onClick={() => {
        summaryRef.current?.scrollIntoView({ block: "start" });
        summaryRef.current?.focus({ preventScroll: true });
      }}>
        <span><small>Xem {selected.length} khung đã chọn</small><strong>{money(totalSelected)}</strong></span>
        <ArrowRight size={19} aria-hidden="true" />
      </button>}

      <dialog
        ref={lightboxRef}
        className="dialog lightbox-dialog"
        onCancel={(event) => {
          event.preventDefault();
          setLightboxIndex(null);
        }}
        onClick={(event) => {
          if (event.target === lightboxRef.current) setLightboxIndex(null);
        }}
      >
        {lightboxIndex !== null && gallery[lightboxIndex] && (
          <div className="lightbox-body">
            <button
              type="button"
              className="lightbox-close"
              aria-label="Đóng ảnh"
              onClick={() => setLightboxIndex(null)}
            >
              <X size={20} />
            </button>
            <img
              src={gallery[lightboxIndex]}
              alt={`${court.name} - ảnh ${lightboxIndex + 1}`}
            />
            {gallery.length > 1 && (
              <div className="lightbox-controls">
                <button
                  type="button"
                  className="button button-secondary"
                  aria-label="Ảnh trước"
                  onClick={() =>
                    setLightboxIndex(
                      (lightboxIndex - 1 + gallery.length) % gallery.length,
                    )
                  }
                >
                  <ChevronLeft size={18} /> Trước
                </button>
                <span>
                  {lightboxIndex + 1} / {gallery.length}
                </span>
                <button
                  type="button"
                  className="button button-secondary"
                  aria-label="Ảnh tiếp"
                  onClick={() =>
                    setLightboxIndex((lightboxIndex + 1) % gallery.length)
                  }
                >
                  Tiếp <ChevronRight size={18} />
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>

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
