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
  CalendarDays,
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

function CourtMapLink({ name, address }) {
  const query = encodeURIComponent(`${name}, ${address}`);
  return (
    <a className="detail-map-link" href={`https://www.google.com/maps/search/?api=1&query=${query}`} target="_blank" rel="noopener noreferrer">
      Google Maps <ExternalLink size={14} />
    </a>
  );
}

function CourtPriceTable({ rows, compact = false }) {
  return (
    <div className="table-scroll">
      <table className="price-table">
        <thead>
          <tr>
            <th scope="col">Khung giá</th>
            {!compact && <th scope="col">Ngày áp dụng</th>}
            <th scope="col">Khung giờ</th>
            <th scope="col">Giá / giờ</th>
            {!compact && <th scope="col">Giá / 30 phút</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.dayType}-${row.startMinute}`}>
              <td><strong>{row.label || "Khung giờ"}</strong></td>
              {!compact && <td>{dayTypeLabel(row.dayType)}</td>}
              <td>{time(row.startMinute)} – {time(row.endMinute)}</td>
              <td><strong>{money(row.pricePerHour)}</strong></td>
              {!compact && <td>{money(row.pricePerSlot ?? Math.round(row.pricePerHour / 2))}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CourtSchedulePreview({ schedule }) {
  const [dayType, setDayType] = useState("weekday");
  const rows = schedule.priceTable.filter((row) => row.dayType === dayType || row.dayType === "all");
  return (
    <section className="panel catalog-schedule" aria-labelledby="catalog-schedule-heading">
      <div className="catalog-schedule-heading">
        <div>
          <h2 id="catalog-schedule-heading">Lịch và bảng giá mô phỏng</h2>
          <p>Giờ, số sân con và giá do Mân Đàn.FC tạo để minh họa.</p>
        </div>
        <label className="catalog-schedule-days">
          <span>Ngày áp dụng</span>
          <select value={dayType} onChange={(event) => setDayType(event.target.value)}>
            <option value="weekday">Thứ 2 – Thứ 6</option>
            <option value="weekend">Thứ 7 – Chủ nhật</option>
          </select>
        </label>
      </div>
      <div className="catalog-schedule-facts">
        <span><Clock3 size={18} /> {time(schedule.openMinute)} – {time(schedule.closeMinute)}</span>
        <span><CalendarDays size={18} /> {schedule.subCourts.length} sân con</span>
      </div>
      <ul className="catalog-subcourts" aria-label="Sân con mô phỏng">
        {schedule.subCourts.map((court) => <li key={court}>{court}</li>)}
      </ul>
      <CourtPriceTable rows={rows} compact />
      <details className="catalog-schedule-slots">
        <summary>Xem từng khung 30 phút</summary>
        <ul className="catalog-slot-list">
          {rows.flatMap((row) => Array.from({ length: (row.endMinute - row.startMinute) / 30 }, (_, index) => {
            const minute = row.startMinute + 30 * index;
            return <li key={minute}><span>{time(minute)} – {time(minute + 30)}</span><strong>{money(row.pricePerSlot)}</strong></li>;
          }))}
        </ul>
      </details>
    </section>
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
        isFutureSlot(date, startMinute, now),
      ),
    [availability.times, date, now],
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
    if (!court || court._id !== id || court.directoryOnly) return;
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
    setSlotsLoading(true);
    setDate(nextDate);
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

  if (court.directoryOnly) return (
    <div className="container page-space page-enter court-detail-page">
      <Link to="/" state={{ restoreHome: true }} className="back-link"><ArrowLeft size={16} /> Tất cả sân</Link>
      <div className="detail-heading">
        <div>
          <span className="category-text">{court.sport}</span>
          <h1>{court.name}</h1>
          <p className="catalog-venue-address">
            <MapPin size={17} /> <span>{court.address}</span> <CourtMapLink name={court.name} address={court.address} />
          </p>
        </div>
        <button type="button" className="button button-secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(court.address); setCopiedAddress(true); }
          catch { setCopiedAddress(false); }
        }}>{copiedAddress ? "Đã sao chép" : "Sao chép địa chỉ"}</button>
      </div>
      <figure className="court-directory-image">
        <CourtVisual court={court} className="detail-cover" />
        {court.photoIllustrative !== false && <figcaption>Ảnh minh họa</figcaption>}
      </figure>
      {court.schedulePreview
        ? <CourtSchedulePreview schedule={court.schedulePreview} />
        : <p>Sân này hiện có thông tin địa điểm. Lịch và giá đặt online chưa mở trên Mân Đàn.FC.</p>}
    </div>
  );

  const locationText = court.catalogImported
    ? court.address
    : `${court.address}, ${court.district}, ${court.city}`;
  const gallery =
    Array.isArray(court.gallery) && court.gallery.length
      ? court.gallery
      : court.imageUrl
        ? [court.imageUrl]
        : [];
  const hasPriceRange =
    Number.isFinite(court.minPricePerHour) &&
    Number.isFinite(court.maxPricePerHour) &&
    court.minPricePerHour < court.maxPricePerHour;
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

  return (
    <div className="container page-space page-enter court-detail-page">
      <Link to="/" state={{ restoreHome: true }} className="back-link">
        <ArrowLeft size={16} /> Tất cả sân
      </Link>
      <div className="detail-heading">
        <div>
          <span className="category-text">{court.sport}</span>
          <h1>{court.name}</h1>
          <p>
            <MapPin size={17} /> {locationText}
            <CourtMapLink name={court.name} address={locationText} />
          </p>
        </div>
        <div className="detail-price">
          {hasPriceRange && <small className="price-from">Từ </small>}
          <strong>
            {money(hasPriceRange ? court.minPricePerHour : court.pricePerHour)}
          </strong>
          <span> / giờ</span>
        </div>
      </div>

      <div className="detail-layout">
        <div className="detail-main">
          <CourtVisual court={court} className="detail-cover" />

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
            <span>
              <ShieldCheck size={18} /> {court.catalogImported ? "Lịch trên Mân Đàn.FC" : "Xác nhận lịch trực tuyến"}
            </span>
            {reviewsState.ratingCount > 0 && (
              <span>
                <Star size={18} /> {reviewsState.ratingAverage.toFixed(1)} ({reviewsState.ratingCount} đánh giá)
              </span>
            )}
          </div>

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
                <h2>Chọn sân con và khung giờ</h2>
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

              {linkError && <ErrorNotice message={linkError} />}
              {slotError ? (
                <ErrorNotice message={slotError} />
              ) : slotsLoading ? (
                <div className="skeleton skeleton-slots" />
              ) : visibleTimes.length === 0 ? (
                <div className="matrix-empty">
                  <p>Hôm nay đã hết khung giờ đặt sân còn lại.</p>
                  {tomorrowDate && (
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
                      <i /> Còn trống (hiển thị giá / 30p)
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
                    <span className="slot-live-clock">
                      <Clock3 size={13} /> Hiện tại: {currentTimeLabel(now)}
                    </span>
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
                          <th className="matrix-sticky">Sân / giờ</th>
                          {visibleTimes.map((startMinute) => (
                            <th key={startMinute}>{time(startMinute)}</th>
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
                              const slotLabel = slot.tournamentReserved ? "Đã dành cho giải đấu" : slot.locked ? "Khóa" : slot.booked ? "Đã đặt" : money(slot.price);
                              return (
                                <td key={`${row.subCourt}-${slot.startMinute}`}>
                                  <button
                                    type="button"
                                    className={`slot matrix-cell ${statusClass}`}
                                    disabled={!slot.available}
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
                                    {slot.tournamentReserved ? slotLabel : slot.locked
                                      ? "Khóa"
                                      : slot.booked
                                        ? "Đã đặt"
                                        : `${Math.round(slot.price / 1000)}k`}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          )}

          {tab === "pricing" && (
            <section className="panel tab-panel">
              <div className="section-heading compact">
                <div>
                  <h2>Đơn giá thuê sân</h2>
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

        <aside className="booking-summary">
          <div className="summary-card">
            <span className="summary-label">LỊCH BẠN ĐÃ CHỌN</span>
            <h2>Thông tin đặt sân</h2>
            <div className="summary-line">
              <span>Ngày chơi</span>
              <strong>{formatDate(date)}</strong>
            </div>
            <div className="summary-line">
              <span>Thời lượng</span>
              <strong>
                {selected.length
                  ? `${selected.length} khung (${formatDuration(selected.length)})`
                  : "Chưa chọn"}
              </strong>
            </div>
            {selected.length > 0 && (
              <div className="summary-selected-list">
                {selected.map((item) => (
                  <div
                    className="summary-selected-item"
                    key={`${item.subCourt}-${item.startMinute}`}
                  >
                    <span>
                      {item.subCourt} · {time(item.startMinute)}–
                      {time(item.startMinute + 30)}
                    </span>
                    <strong>{money(item.price)}</strong>
                  </div>
                ))}
              </div>
            )}
            <div className="summary-total">
              <span>Tạm tính</span>
              <strong>{money(totalSelected)}</strong>
            </div>
            <button
              className="button button-primary button-wide"
              disabled={!selected.length || !cart.ready}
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
