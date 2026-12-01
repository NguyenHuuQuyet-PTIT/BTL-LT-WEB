import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Clock3, Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, Droplet, Frown, GripHorizontal, Smile, Snowflake, Sun, X } from "lucide-react";
import CityPicker from "./CityPicker";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import useWeatherPosition from "./useWeatherPosition";
import "./WeatherForecast.css";

const refreshInterval = 10 * 60 * 1000;
const forecastRegions = ["Đà Nẵng", "Gia Lai", "Hà Nội", "Hồ Chí Minh", "Khánh Hòa"];
const daysPerPage = 7;
const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "short", timeZone: "UTC" });
const rainCautionThreshold = 70;
const heavyRainCodes = new Set([65, 82]);
const freezingWeatherCodes = new Set([56, 57, 66, 67, 71, 73, 75, 77, 85, 86]);

function useWeatherForecast(city, district, today) {
  const query = new URLSearchParams({ city: city || "", district: district || "" }).toString();
  const key = `${query}:${today}`;
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!city) return;
    let currentRequest;

    function load() {
      currentRequest?.abort();
      const controller = new AbortController();
      currentRequest = controller;
      api(`/weather?${query}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]) })
        .then(({ days }) => {
          if (!controller.signal.aborted) setResult({ key, days });
        })
        .catch((error) => {
          if (controller.signal.aborted) return;
          const invalidLocation = error.code === "WEATHER_LOCATION_NOT_FOUND" || error.code === "WEATHER_LOCATION_INVALID";
          setResult({ key, error: invalidLocation ? error.message : "Chưa tải được dự báo thời tiết.", invalidLocation });
        });
    }

    load();
    const interval = window.setInterval(load, refreshInterval);
    window.addEventListener("online", load);
    return () => {
      currentRequest?.abort();
      window.clearInterval(interval);
      window.removeEventListener("online", load);
    };
  }, [city, key, query, retry]);

  if (!city) return { error: "Địa điểm dự báo không hợp lệ.", invalidLocation: true };
  return {
    ...(result?.key === key ? result : {}),
    retry: () => {
      setResult(null);
      setRetry((value) => value + 1);
    },
  };
}

function weatherIcon(forecast) {
  if (forecast?.extended) {
    if (forecast.rain >= 50) return [CloudRain, "Có thể mưa", "rain"];
    if (forecast.cloud >= 75) return [Cloud, "Nhiều mây", "cloud"];
    if (forecast.cloud >= 25) return [CloudSun, "Có mây", "cloud"];
    return [Sun, "Có thể nắng", "sun"];
  }
  const code = forecast?.code;
  if (code === undefined) return [Cloud, "", "cloud"];
  if (code === 0 || code === 1) return [Sun, "Nắng", "sun"];
  if (code === 2) return [CloudSun, "Có mây", "cloud"];
  if (code === 3) return [Cloud, "Nhiều mây", "cloud"];
  if (code === 45 || code === 48) return [CloudFog, "Sương mù", "cloud"];
  if (code >= 95) return [CloudLightning, "Dông", "storm"];
  if ([71, 73, 75, 77, 85, 86].includes(code)) return [Snowflake, "Tuyết", "cloud"];
  return [CloudRain, "Mưa", "rain"];
}

function temperatureRange(forecast) {
  const min = Math.round(forecast.min);
  const max = Math.round(forecast.max);
  return min === max ? `${max}°C` : `${min}–${max}°C`;
}

function bookingAdvice({ code, rain }) {
  if (code >= 95) return "Dự báo có dông.";
  if (heavyRainCodes.has(code)) return "Dự báo có mưa lớn.";
  if (freezingWeatherCodes.has(code)) return "Dự báo có băng hoặc tuyết.";
  if (rain >= rainCautionThreshold) return `Khả năng mưa trong ngày lên tới ${Math.round(rain)}%.`;
  return "";
}

function bookingAdviceForDay(forecast) {
  if (forecast.extended) return {
    state: "extended",
    label: "Dự báo xa",
    fullLabel: "Kiểm tra lại gần ngày đặt",
    reason: "Dự báo xa chỉ dùng để tham khảo.",
    Icon: Clock3,
  };
  const reason = bookingAdvice(forecast);
  const label = reason ? "Không nên đặt" : "Nên đặt";
  return { state: reason ? "avoid" : "possible", label, fullLabel: `${label} sân ngoài trời`, reason, Icon: reason ? Frown : Smile };
}

function BookingAdviceBadge({ advice, compact = false }) {
  return (
    <span className="weather-advice" data-advice={advice.state}>
      <advice.Icon size={16} aria-hidden="true" />
      <span>{compact ? advice.label : advice.fullLabel}</span>
    </span>
  );
}

const rainDescription = (forecast) => forecast.extended ? "Ước tính khả năng mưa trong ngày" : "Khả năng mưa cao nhất";

function RainChance({ forecast }) {
  const rain = Math.round(forecast.rain);
  return (
    <span className="weather-rain" title={`${rainDescription(forecast)} ${rain}%`}>
      <span className="sr-only">{rainDescription(forecast)} </span>
      <Droplet aria-hidden="true" size={13} /> {rain}%
    </span>
  );
}

function ForecastWeek({ days, selectedDate, onSelect }) {
  const coldest = Math.min(...days.map(([, day]) => day.min)) - 1;
  const hottest = Math.max(...days.map(([, day]) => day.max)) + 1;
  const height = (temperature) => 12 + (hottest - temperature) / (hottest - coldest) * 76;
  const columns = days.map(([date, forecast], index) => ({
    date,
    forecast,
    x: (index + 0.5) / days.length * 100,
    high: height(forecast.max),
    low: height(forecast.min),
  }));
  const profile = (key) => {
    const points = [[0, columns[0][key]], ...columns.map((column) => [column.x, column[key]]), [100, columns.at(-1)[key]]];
    return `polygon(${points.map(([x, y]) => `${x}% ${y}%`).join(", ")}, 100% 100%, 0 100%)`;
  };
  return (
    <div className="weather-week-scroll">
      <div className="weather-week" style={{ "--weather-columns": days.length }}>
        <div className="weather-week-days" role="group" aria-label="Chọn ngày dự báo">
          {columns.map(({ date, forecast }) => {
            const [Icon, condition, tone] = weatherIcon(forecast);
            const advice = bookingAdviceForDay(forecast);
            return (
              <button key={date} type="button" data-tone={tone} className="weather-day" aria-pressed={date === selectedDate}
                onClick={() => onSelect(date)} aria-label={`${formatDate(date)}, ${condition}, ${temperatureRange(forecast)}. ${rainDescription(forecast)} ${Math.round(forecast.rain)}%. ${advice.fullLabel}`}>
                <strong>{weekday.format(new Date(`${date}T12:00:00Z`))}</strong>
                <time dateTime={date}>{formatDate(date).slice(0, 5)}</time>
                <Icon aria-hidden="true" size={24} />
                <span className="weather-day-condition">{condition}</span>
                <RainChance forecast={forecast} />
                <span className="weather-day-advice" data-advice={advice.state} aria-hidden="true" title={advice.fullLabel}>
                  <advice.Icon size={14} />
                </span>
              </button>
            );
          })}
        </div>
        <div className="weather-graph" aria-hidden="true">
          <div className="weather-graph-area weather-graph-high" style={{ clipPath: profile("high") }} />
          <div className="weather-graph-area weather-graph-low" style={{ clipPath: profile("low") }} />
          {columns.map(({ date, x, high, low, forecast }) => (
            <div key={date} className="weather-graph-column" style={{ left: `${x}%` }}>
              <span className="weather-graph-dot weather-graph-dot-high" style={{ top: `${high}%` }}>
                <span>{Math.round(forecast.max)}°</span>
              </span>
              <span className="weather-graph-dot weather-graph-dot-low" style={{ top: `${low}%` }}>
                <span>{Math.round(forecast.min)}°</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function WeatherForecast({ city, district, today, date }) {
  const panelId = useId();
  const position = useWeatherPosition();
  const { triggerPosition, panelPosition } = position;
  const [region, setRegion] = useState("");
  const [preview, setPreview] = useState(null);
  const venueRegion = city?.replace(/^(?:TP\.?\s*|Thành phố\s+)/i, "");
  const regionOptions = venueRegion && !forecastRegions.includes(venueRegion) ? [venueRegion, ...forecastRegions] : forecastRegions;
  const selectedRegion = region || venueRegion || forecastRegions[0];
  const venueWeather = useWeatherForecast(city, district, today);
  const otherWeather = useWeatherForecast(region, "", today);
  const { days, error, invalidLocation, retry } = region ? otherWeather : venueWeather;
  const activePreview = preview?.bookingDate === date ? preview : null;
  const selectedDate = activePreview?.date ?? date;
  const forecast = days?.[selectedDate];
  const forecastAdvice = forecast && bookingAdviceForDay(forecast);
  const [Icon, condition, tone] = weatherIcon(forecast);
  const venueForecast = venueWeather.days?.[date];
  const venueAdvice = venueForecast && bookingAdviceForDay(venueForecast);
  const [TriggerIcon, triggerCondition, triggerTone] = weatherIcon(venueForecast);
  const temperature = venueForecast ? `${Math.round(venueForecast.max)}°C` : "—";
  const forecastDays = Object.entries(days ?? {});
  const dayOffset = forecastDays.findIndex(([day]) => day === selectedDate);
  const lastStart = Math.max(0, forecastDays.length - daysPerPage);
  const previewStart = activePreview?.start;
  const start = previewStart <= lastStart && dayOffset >= previewStart && dayOffset < previewStart + daysPerPage
    ? previewStart
    : Math.min(Math.floor(Math.max(0, dayOffset) / daysPerPage) * daysPerPage, lastStart);
  const week = forecastDays.slice(start, start + daysPerPage);
  const selectDay = (day, nextStart = start) => setPreview({ bookingDate: date, date: day, start: nextStart });
  const selectWeek = (nextStart) => selectDay(forecastDays[nextStart][0], nextStart);

  return createPortal(
    <div
      className="weather-widget"
      data-dragging={position.dragging || undefined}
      data-opens-below={triggerPosition?.opensBelow || undefined}
      data-badge-on-left={triggerPosition?.badgeOnLeft || undefined}
      style={triggerPosition ? {
        "--weather-left": `${triggerPosition.left}px`,
        "--weather-bottom": `${triggerPosition.bottom}px`,
      } : undefined}
    >
      <button
        ref={position.triggerRef}
        type="button"
        className="weather-trigger"
        data-tone={triggerTone}
        popoverTarget={panelId}
        aria-label={venueForecast ? `Dự báo thời tiết: ${triggerCondition}, cao nhất ${temperature}. ${venueAdvice.fullLabel}` : "Dự báo thời tiết"}
        aria-describedby={`${panelId}-move`}
        title={venueForecast ? `${triggerCondition} · Cao nhất ${temperature} · ${formatDate(date)}` : "Dự báo thời tiết"}
        {...position.dragHandlers("trigger")}
        onClickCapture={position.allowTriggerClick}
        onKeyDown={position.moveWithKeyboard}
      >
        <TriggerIcon size={24} aria-hidden="true" />
        <strong>{temperature}</strong>
        {triggerCondition && <span className="weather-trigger-condition">{triggerCondition}</span>}
        {venueAdvice && <BookingAdviceBadge advice={venueAdvice} compact />}
      </button>
      <span id={`${panelId}-move`} className="sr-only">Kéo để di chuyển. Có thể giữ Shift và dùng phím mũi tên.</span>

      <section
        ref={position.panelRef}
        className="weather-panel"
        id={panelId}
        popover="auto"
        aria-labelledby={`${panelId}-title`}
        data-detached={Boolean(panelPosition) || undefined}
        style={panelPosition ? {
          "--weather-drag-left": `${panelPosition.left}px`,
          "--weather-drag-top": `${panelPosition.top}px`,
        } : undefined}
      >
        <header className="weather-panel-header">
          <h2 id={`${panelId}-title`} {...position.dragHandlers("panel")}>
            <GripHorizontal size={15} aria-hidden="true" /> Dự báo thời tiết
          </h2>
          <div className="weather-region">
            <CityPicker
              value={selectedRegion}
              fixedOptions={regionOptions}
              onChange={(name) => setRegion(name === venueRegion ? "" : name)}
            />
          </div>
          <button type="button" className="weather-close" popoverTarget={panelId} popoverTargetAction="hide" aria-label="Đóng dự báo">
            <X size={19} aria-hidden="true" />
          </button>
        </header>
        <div className="weather-content">
          <section className="weather-hero" data-tone={tone} aria-live="polite">
            <div className="weather-hero-reading">
              <h3>{selectedRegion}</h3>
              <time className="weather-hero-date" dateTime={selectedDate}>{formatDate(selectedDate)}</time>
              {forecast && (
                <>
                  <div className="weather-hero-temperature" title="Open-Meteo">
                    <Icon size={43} aria-hidden="true" />
                    <strong>{temperatureRange(forecast)}</strong>
                  </div>
                  <div className="weather-hero-condition"><span>{condition}</span><RainChance forecast={forecast} /></div>
                  <div className="weather-hero-advice">
                    <BookingAdviceBadge advice={forecastAdvice} />
                    {forecastAdvice.reason && <p>{forecastAdvice.reason}</p>}
                  </div>
                </>
              )}
            </div>
            <img className="weather-scene" src="/images/weather-city-diorama.jpg" alt="" width="800" height="533" decoding="async" />
          </section>
          <section className="weather-outlook" aria-label="Dự báo từng ngày">
            {error ? (
              <div className="weather-status" role="status">
                <span>{error}</span>
                {!invalidLocation && <button type="button" className="text-link" onClick={retry}>Thử lại</button>}
              </div>
            ) : !days ? (
              <p className="weather-status" role="status">Đang tải dự báo…</p>
            ) : (
              <>
                {!forecast && <p className="weather-status" role="status">Chưa có dự báo cho ngày đã chọn.</p>}
                {week.length > 0 && (
                  <>
                    <div className="weather-outlook-heading">
                      <h3>{formatDate(week[0][0]).slice(0, 5)} – {formatDate(week.at(-1)[0]).slice(0, 5)}</h3>
                      <div className="weather-week-navigation">
                        <button type="button" aria-label="Các ngày trước" disabled={start === 0} onClick={() => selectWeek(Math.floor((start - 1) / daysPerPage) * daysPerPage)}><ChevronLeft size={18} /></button>
                        <button type="button" aria-label="Các ngày tiếp theo" disabled={start >= lastStart} onClick={() => selectWeek(Math.min(start + daysPerPage, lastStart))}><ChevronRight size={18} /></button>
                      </div>
                    </div>
                    <ForecastWeek days={week} selectedDate={selectedDate} onSelect={selectDay} />
                  </>
                )}
              </>
            )}
          </section>
        </div>
      </section>
    </div>,
    document.body,
  );
}
