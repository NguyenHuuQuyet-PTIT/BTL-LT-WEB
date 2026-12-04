import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, Droplet, MapPin, Snowflake, Sun, Wind, X } from "lucide-react";
import CityPicker from "./CityPicker";
import { useWeatherContext } from "./WeatherContext";
import { fetchWeather } from "../lib/fetch-weather";
import { weatherLandmark } from "../lib/weather-landmarks";
import { currentTimeLabel, formatDate, formatDateTime, today } from "../lib/format";
import "./WeatherForecast.css";

const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "short", timeZone: "UTC" });
const shortDay = (date) => formatDate(date).slice(0, 5);
const rounded = (value) => Math.round(value);

function conditionFor(forecast) {
  if (!forecast) return [CloudSun, "", "cloud"];
  if (forecast.extended) {
    if (forecast.rain >= 50) return [CloudRain, "Có thể mưa", "rain"];
    if (forecast.cloud >= 75) return [Cloud, "Nhiều mây", "cloud"];
    if (forecast.cloud >= 25) return [CloudSun, "Có mây", "cloud"];
    return [Sun, "Có thể nắng", "sun"];
  }
  const code = forecast.code;
  if (code === 0 || code === 1) return [Sun, "Nắng", "sun"];
  if (code === 2) return [CloudSun, "Có mây", "cloud"];
  if (code === 3) return [Cloud, "Nhiều mây", "cloud"];
  if (code === 45 || code === 48) return [CloudFog, "Sương mù", "cloud"];
  if (code >= 95) return [CloudLightning, "Dông", "storm"];
  if ([71, 73, 75, 77, 85, 86].includes(code)) return [Snowflake, "Tuyết", "cloud"];
  return [CloudRain, "Mưa", "rain"];
}

export default function WeatherForecast() {
  const { context, setContext, locationStatus, locationError, requestLocation, requestDeviceLocation } = useWeatherContext();
  const id = useId();
  const [selection, setSelection] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const [opened, setOpened] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [hourScroll, setHourScroll] = useState({ previous: false, next: false });
  const hoursRef = useRef(null);
  const city = selection?.basis === context.city ? selection.city : context.city;
  const district = city === context.city ? context.district : "";
  const coordinates = city === context.city ? context.coordinates : null;
  const usingLocation = city === context.city && context.usingLocation;
  const date = preview?.basis === context.date ? preview.date : (context.date || today());
  const key = `${city}|${district}|${coordinates?.latitude ?? ""}|${coordinates?.longitude ?? ""}`;
  const data = result?.key === key ? result.data : null;
  const error = result?.key === key ? result.error : "";
  const forecast = data?.days?.[date];
  const landmark = weatherLandmark(city);
  const [Icon, condition, tone] = conditionFor(forecast);
  const days = Object.entries(data?.days || {});
  const selectedIndex = Math.max(0, days.findIndex(([day]) => day === date));
  const start = Math.min(Math.floor(selectedIndex / 7) * 7, Math.max(0, days.length - 7));
  const week = days.slice(start, start + 7);
  const todayDate = today(clock);
  const currentTime = date === todayDate ? currentTimeLabel(clock) : "";
  const currentHour = currentTime ? `${currentTime.slice(0, 2)}:00` : "";
  const nextDate = new Date(`${date}T00:00:00Z`);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const tomorrow = Number.isNaN(nextDate.getTime()) ? "" : nextDate.toISOString().slice(0, 10);
  const hours = (data?.hours || []).filter((hour) =>
    (hour.time.startsWith(`${date}T`) && (!currentHour || hour.time.slice(11, 16) >= currentHour)) ||
    (currentTime && hour.time.startsWith(`${tomorrow}T`)),
  ).slice(0, 24);

  useEffect(() => {
    if (!opened || (!city && !coordinates)) return undefined;
    const controller = new AbortController();
    fetchWeather({ city, district, coordinates }, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
      .then((data) => { if (!controller.signal.aborted) setResult({ key, data }); })
      .catch((err) => { if (!controller.signal.aborted) setResult({ key, error: err.message || "Chưa tải được dự báo." }); });
    return () => controller.abort();
  }, [city, district, coordinates, key, retry, opened]);

  useEffect(() => {
    if (!opened) return undefined;
    const updateClock = () => setClock(new Date());
    updateClock();
    const clockTimer = window.setInterval(updateClock, 30 * 1000);
    window.addEventListener("focus", updateClock);
    return () => { window.clearInterval(clockTimer); window.removeEventListener("focus", updateClock); };
  }, [opened]);

  useEffect(() => {
    const element = hoursRef.current;
    if (!opened || !element) return undefined;
    const update = () => setHourScroll({ previous: element.scrollLeft > 3, next: element.scrollLeft + element.clientWidth < element.scrollWidth - 3 });
    update();
    element.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => { element.removeEventListener("scroll", update); observer.disconnect(); };
  }, [opened, data, date, currentTime, hours.length]);

  useEffect(() => {
    if (!opened) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setRetry((value) => value + 1);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [opened]);

  function chooseCity(next) {
    if (context.courtId) setSelection({ basis: context.city, city: next });
    else {
      setSelection(null);
      setContext((current) => ({ ...current, city: next, district: "" }));
    }
  }
  function chooseDate(next) { setPreview({ basis: context.date, date: next }); }
  function moveWeek(next) { if (days[next]) chooseDate(days[next][0]); }
  function moveHours(direction) {
    const element = hoursRef.current;
    if (element) element.scrollBy({ left: direction * Math.max(80, element.clientWidth * .8), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return (
    <div className="weather-nav">
      <button type="button" className="weather-nav-trigger" popoverTarget={id} aria-label="Mở dự báo thời tiết">
        <CloudSun size={18} aria-hidden="true" /><span>Thời tiết</span>
      </button>
      <section className="weather-panel" id={id} popover="auto" aria-labelledby={`${id}-title`} onToggle={(event) => setOpened(event.currentTarget.matches(":popover-open"))}>
        <header className="weather-panel-header">
          <div><span className="weather-kicker">DỰ BÁO THỜI TIẾT</span><h2 id={`${id}-title`}>Thời tiết sân chơi</h2></div>
          <button type="button" className="weather-close" popoverTarget={id} popoverTargetAction="hide" aria-label="Đóng dự báo"><X size={20} /></button>
        </header>
        <div className="weather-panel-body">
          {opened && <>
          <div className="weather-place"><MapPin size={17} aria-hidden="true" /><span>Khu vực</span><CityPicker value={city || ""} onChange={chooseCity} allLabel="Chọn tỉnh / thành" /></div>
          {!city && !coordinates ? <div className="weather-empty"><CloudSun size={28} /><strong>{locationStatus === "locating" ? "Đang xác định khu vực…" : "Chọn khu vực để xem dự báo"}</strong><span>{locationError || "Bạn có thể chọn thành phố hoặc dùng vị trí thiết bị."}</span>{locationStatus !== "locating" && <><button className="weather-retry" type="button" onClick={requestDeviceLocation}>Dùng vị trí của tôi</button><button className="weather-retry" type="button" onClick={requestLocation}>Thử lại qua IP</button></>}</div> : error ? (
            <div className="weather-empty" role="status"><strong>Chưa tải được dự báo</strong><span>{error}</span><button className="weather-retry" type="button" onClick={() => setRetry((value) => value + 1)}>Thử lại</button></div>
          ) : !data ? <div className="weather-empty" role="status">Đang tải dự báo…</div> : (
            <>
              <div className="weather-overview">
              <figure className="weather-landmark" data-weather-landmark={landmark ? "city" : "fallback"}>
                {landmark && <img className="weather-landmark-image" src={landmark.image} alt={landmark.alt} />}
                <div className="weather-landmark-wash" aria-hidden="true" />
                <figcaption className="weather-landmark-caption">
                  <span><MapPin size={15} /> {city || data.location || "Khu vực của bạn"}</span>
                  <strong>{landmark?.name || "Thời tiết quanh bạn"}</strong>
                </figcaption>
              </figure>
              <div className="weather-overview-details">
              <div className="weather-current" data-tone={tone}>
                <div className="weather-current-place"><span><MapPin size={15} /> {usingLocation ? `${context.locationLabel || city || "Khu vực của bạn"} · ${context.locationSource === "device" ? "vị trí thiết bị" : "ước tính theo IP"}` : data.location || city}</span><time dateTime={date}><CalendarDays size={15} /> {formatDate(date)}</time></div>
                {data.current && <p className="weather-footnote">Hiện tại: {rounded(data.current.temperature)}°C · {data.current.code <= 1 ? "Trời quang" : conditionFor(data.current)[1]} · Ước tính theo mô hình{data.current.time ? ` lúc ${data.current.time.slice(11, 16)}` : ""}</p>}
                {forecast ? <div className="weather-current-reading"><Icon size={48} aria-hidden="true" /><div><strong>{rounded(forecast.min)}–{rounded(forecast.max)}°</strong><p>{condition} <span>·</span> <Droplet size={14} /> Mưa {rounded(forecast.rain)}%</p></div></div> : <p className="weather-no-day">Chưa có dự báo cho ngày này.</p>}
                {forecast?.extended && <p className="weather-footnote">Dự báo xa mang tính tham khảo, hãy kiểm tra lại gần ngày chơi.</p>}
              </div>
              {week.length > 0 && <div className="weather-days-section"><div className="weather-section-heading"><div><span>NHỮNG NGÀY TỚI</span><h3>{shortDay(week[0][0])} – {shortDay(week.at(-1)[0])}</h3></div><div className="weather-navigation"><button type="button" aria-label="Các ngày trước" disabled={start === 0} onClick={() => moveWeek(Math.max(0, start - 7))}><ChevronLeft size={17} /></button><button type="button" aria-label="Các ngày tiếp theo" disabled={start + 7 >= days.length} onClick={() => moveWeek(Math.min(start + 7, days.length - 1))}><ChevronRight size={17} /></button></div></div>
                <div className="weather-days" role="group" aria-label="Chọn ngày dự báo">{week.map(([day, item]) => { const [DayIcon, label] = conditionFor(item); return <button key={day} type="button" className="weather-day" aria-pressed={day === date} onClick={() => chooseDate(day)} aria-label={`${formatDate(day)}, ${label}, ${rounded(item.min)} đến ${rounded(item.max)} độ, khả năng mưa ${rounded(item.rain)} phần trăm`}><strong>{weekday.format(new Date(`${day}T12:00:00Z`))}</strong><time dateTime={day}>{shortDay(day)}</time><DayIcon size={23} aria-hidden="true" /><b>{rounded(item.max)}° <small>{rounded(item.min)}°</small></b><span><Droplet size={12} /> {rounded(item.rain)}%</span></button>; })}</div>
              </div>}
              </div>
              </div>
              {hours.length > 0 && <div className="weather-hours-section"><div className="weather-section-heading"><div><span>CHI TIẾT</span><h3>Dự báo theo giờ</h3></div><div className="weather-hours-controls"><small>Giờ Việt Nam</small><div className="weather-navigation"><button type="button" aria-label="Các giờ trước" disabled={!hourScroll.previous} onClick={() => moveHours(-1)}><ChevronLeft size={17} /></button><button type="button" aria-label="Các giờ tiếp theo" disabled={!hourScroll.next} onClick={() => moveHours(1)}><ChevronRight size={17} /></button></div></div></div><div ref={hoursRef} className="weather-hours" role="region" aria-label="Dự báo từng giờ" tabIndex={0}>{hours.map((hour) => { const [HourIcon, label, hourTone] = conditionFor(hour); return <div className="weather-hour" data-tone={hourTone} key={hour.time} title={`${label}, mưa ${rounded(hour.rain)}%`}><time dateTime={hour.time}>{hour.time.slice(0, 10) !== date && <small>{shortDay(hour.time.slice(0, 10))}</small>}{hour.time.slice(11, 16)}</time><HourIcon size={21} aria-label={label} /><strong>{rounded(hour.temperature)}°</strong><span><Droplet size={11} />{rounded(hour.rain)}%</span></div>; })}</div><p className="weather-hour-note"><Wind size={14} /> Xác suất mưa phản ánh khoảng một giờ trước mốc hiển thị.</p></div>}
              {!hours.length && <p className="weather-no-day">Chưa có dự báo theo giờ cho ngày này.</p>}
              <p className="weather-source">Dữ liệu Open-Meteo{data.updatedAt ? ` · Cập nhật ${formatDateTime(data.updatedAt)}` : ""}</p>
              {landmark && <details className="weather-photo-credit"><summary>Thông tin ảnh</summary><span>Ảnh: <a href={landmark.source} target="_blank" rel="noreferrer">{landmark.author}</a> · <a href={landmark.licenseUrl} target="_blank" rel="noreferrer">{landmark.license}</a></span></details>}
            </>
          )}
          </>}
        </div>
      </section>
    </div>
  );
}
