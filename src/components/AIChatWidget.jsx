import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, CloudSun, MapPin, Send, Sparkles, X } from "lucide-react";
import { Link, useLocation, useMatch } from "react-router-dom";
import { api } from "../lib/api";
import { fetchWeather } from "../lib/fetch-weather";
import { formatDate, formatDateTime, money, time, today } from "../lib/format";
import BrandIcon from "./BrandIcon";
import { useWeatherContext } from "./WeatherContext";
import "./AIChatWidget.css";

const sports = ["Cầu lông", "Bóng đá", "Tennis", "Pickleball", "Bóng rổ"];
const greeting = "Chào bạn! Mình sẽ xem thời tiết và gợi ý sân, giờ chơi phù hợp. Bạn muốn chơi môn nào?";
const normalized = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
function weatherLabel(code) {
  if (code === 0 || code === 1) return "trời quang";
  if (code === 2) return "có mây";
  if (code === 3) return "nhiều mây";
  if (code === 45 || code === 48) return "sương mù";
  if (code >= 95) return "có dông";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "có tuyết";
  if (code >= 51 && code <= 82) return "có mưa";
  return "";
}

function requestedDate(message, selectedDate) {
  const text = normalized(message);
  const base = today();
  const writtenDate = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b/.exec(text);
  if (writtenDate) {
    const year = Number(writtenDate[3] || base.slice(0, 4));
    const month = Number(writtenDate[2]);
    const day = Number(writtenDate[1]);
    const value = new Date(Date.UTC(year, month - 1, day));
    if (value.getUTCFullYear() === year && value.getUTCMonth() === month - 1 && value.getUTCDate() === day) return value.toISOString().slice(0, 10);
  }
  if (/\b(?:ngay mai|mai)\b/.test(text)) {
    const date = new Date(`${base}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
  }
  if (/\b(?:hom nay|hnay|hn)\b/.test(text)) return base;
  return selectedDate || base;
}

async function loadSuggestions(context, signal, weatherOnly) {
  if (weatherOnly) return { status: "weather-only", forecast: await fetchWeather(context, signal) };
  return api("/assistant/recommendations", { method: "POST", signal, body: {
    city: context.city || "", district: context.district || "", date: context.date,
    sport: context.sport || "", courtId: context.courtId || "", coordinates: context.coordinates || null,
  } });
}

export default function AIChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [side, setSide] = useState(() => {
    try { return localStorage.getItem("mandan-chat-side") === "left" ? "left" : "right"; }
    catch { return "right"; }
  });
  const [dragPosition, setDragPosition] = useState(null);
  const [snapping, setSnapping] = useState(false);
  const [trail, setTrail] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [suggestionRefresh, setSuggestionRefresh] = useState(0);
  const [adviceDate, setAdviceDate] = useState(null);
  const [adviceSport, setAdviceSport] = useState(null);
  const widgetRef = useRef(null);
  const suppressClickRef = useRef(false);
  const autoOpenRef = useRef(false);
  const logRef = useRef(null);
  const composerRef = useRef(null);
  const launcherRef = useRef(null);
  const snapTimerRef = useRef(null);
  const snapFrameRef = useRef(null);
  const dragCleanupRef = useRef(null);
  const confirmingRef = useRef(new Set());
  const courtMatch = useMatch("/courts/:id");
  const { pathname } = useLocation();
  const { context: baseContext, locationStatus, locationError, requestDeviceLocation } = useWeatherContext();
  const contextBasis = baseContext ? `${baseContext.city}|${baseContext.date}|${baseContext.courtId}|${baseContext.sport}` : "";
  const context = useMemo(() => baseContext ? { ...baseContext,
    ...(adviceDate?.basis === contextBasis ? { date: adviceDate.date } : {}),
    ...(adviceSport?.basis === contextBasis ? { sport: adviceSport.sport } : {}),
  } : baseContext, [adviceDate, adviceSport, contextBasis, baseContext]);
  const management = /^\/(?:owner|admin)(?:\/|$)/.test(pathname);
  const showWeatherSuggestion = Boolean(context && (pathname === "/" || courtMatch || management));
  const suggestionKey = context ? `${context.city}|${context.district}|${context.date}|${context.courtId}|${context.sport}|${context.coordinates?.latitude}|${context.coordinates?.longitude}` : "";
  const currentSuggestion = suggestion?.key === suggestionKey ? suggestion : null;

  useEffect(() => {
    try { localStorage.setItem("mandan-chat-side", side); } catch { /* The button still works without storage. */ }
  }, [side]);

  useEffect(() => () => {
    clearTimeout(snapTimerRef.current);
    cancelAnimationFrame(snapFrameRef.current);
    dragCleanupRef.current?.();
  }, []);

  useEffect(() => {
    if (pathname !== "/") return;
    try {
      if (sessionStorage.getItem("mandan-chat-greeted")) return;
      sessionStorage.setItem("mandan-chat-greeted", "1");
    } catch { /* The greeting still works when storage is disabled. */ }
    autoOpenRef.current = true;
    setOpen(true);
  }, [pathname]);

  useEffect(() => {
    if (!messages.length && !busy && !error) return;
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, busy, error]);

  useEffect(() => {
    if (open && !autoOpenRef.current) composerRef.current?.focus({ preventScroll: true });
    if (open) autoOpenRef.current = false;
  }, [open]);

  useEffect(() => {
    if (pathname !== "/" || !context) return undefined;
    const suggestForSearch = () => {
      if (!open) autoOpenRef.current = true;
      setOpen(true);
    };
    window.addEventListener("mandan:find-courts", suggestForSearch);
    return () => window.removeEventListener("mandan:find-courts", suggestForSearch);
  }, [pathname, context, open]);

  useEffect(() => {
    if (!open || !showWeatherSuggestion || (!context?.city && !context?.coordinates) || !context.date) return undefined;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(18000)]);
    setSuggestion({ key: suggestionKey, status: "loading" });
    loadSuggestions(context, signal, management)
      .then((result) => { if (!controller.signal.aborted) setSuggestion({ key: suggestionKey, ...result }); })
      .catch(() => { if (!controller.signal.aborted) setSuggestion({ key: suggestionKey, status: "error" }); });
    return () => controller.abort();
  }, [open, showWeatherSuggestion, suggestionKey, suggestionRefresh, management]);

  useEffect(() => {
    if (!open || !showWeatherSuggestion) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setSuggestionRefresh((value) => value + 1);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [open, showWeatherSuggestion]);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (event) => { if (!widgetRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [open]);

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const interruptedSnap = snapping;
    clearTimeout(snapTimerRef.current);
    cancelAnimationFrame(snapFrameRef.current);
    if (snapping) setDragPosition({ right: innerWidth - rect.right, bottom: innerHeight - rect.bottom });
    setSnapping(false);
    setTrail(null);
    const drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, right: innerWidth - rect.right, bottom: innerHeight - rect.bottom, moved: false };
    suppressClickRef.current = false;
    const move = (next) => {
      if (next.pointerId !== drag.pointerId) return;
      const dx = next.clientX - drag.x;
      const dy = next.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      setOpen(false);
      setDragPosition({
        right: Math.max(8, Math.min(drag.right - dx, innerWidth - rect.width - 8)),
        bottom: Math.max(8, Math.min(drag.bottom - dy, innerHeight - rect.height - 8)),
      });
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      dragCleanupRef.current = null;
    };
    const stop = (next) => {
      if (next.pointerId !== drag.pointerId) return;
      cleanup();
      if (drag.moved) {
        const centre = Math.max(0, Math.min(innerWidth, rect.left + (next.clientX - drag.x) + rect.width / 2));
        const nextSide = centre < innerWidth / 2 ? "left" : "right";
        setSide(nextSide);
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          setDragPosition(null);
          return;
        }
        const start = launcherRef.current.getBoundingClientRect();
        const edge = innerWidth <= 600 ? 12 : 22;
        const targetRight = nextSide === "left" ? innerWidth - rect.width - edge : edge;
        const target = { right: targetRight, bottom: edge };
        setDragPosition({ right: innerWidth - start.right, bottom: innerHeight - start.bottom });
        setSnapping(true);
        setTrail({ x1: start.left + rect.width / 2, y1: start.top + rect.height / 2,
          x2: innerWidth - targetRight - rect.width / 2, y2: innerHeight - edge - rect.height / 2 });
        snapFrameRef.current = requestAnimationFrame(() => {
          snapFrameRef.current = requestAnimationFrame(() => setDragPosition(target));
        });
        snapTimerRef.current = setTimeout(() => { setSnapping(false); setDragPosition(null); setTrail(null); }, 1020);
      } else if (interruptedSnap) setDragPosition(null);
      const touchTap = next.pointerType === "touch" && next.type === "pointerup" && !drag.moved;
      if (touchTap) launcherRef.current?.click();
      suppressClickRef.current = drag.moved || touchTap;
    };
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  function closeChat() {
    setOpen(false);
    launcherRef.current?.focus({ preventScroll: true });
  }

  async function sendMessage(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    setDraft("");
    setMessages((current) => [...current, { role: "user", content: message }]);
    const targetDate = requestedDate(message, context?.date);
    const targetSport = sports.find((sport) => normalized(message).includes(normalized(sport)));
    const relevant = /\b(?:thoi tiet|du bao|mua|nang|san|dat|choi|gio)\b/.test(normalized(message));
    if (context && relevant && targetDate !== context.date) setAdviceDate({ basis: contextBasis, date: targetDate });
    if (context && targetSport && !context.courtId) setAdviceSport({ basis: contextBasis, sport: targetSport });
    setBusy(true);
    setError("");
    try {
      const data = await api(management ? "/management/assistant/chat" : "/assistant/chat", {
        method: "POST",
        body: {
          message,
          history: messages.slice(-8).map(({ role, content }) => ({ role, content: content.slice(0, 1200) })),
          courtId: courtMatch?.params.id,
          ...(context && { weatherContext: {
            city: context.city, district: context.district, sport: targetSport || context.sport, date: targetDate,
            coordinates: context.coordinates,
          } }),
        },
      });
      const reply = typeof data?.reply === "string" ? data.reply.trim() : "";
      if (!reply) throw new Error("Phản hồi từ chatbot không hợp lệ. Vui lòng thử lại.");
      setMessages((current) => [...current, { role: "assistant", content: reply, ...(management && { report: data.report, availability: data.availability, proposal: data.proposal }) }]);
    } catch (sendError) {
      setError(sendError.message || "Chưa gửi được tin nhắn. Bạn thử lại nhé.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmProposal(id) {
    if (confirmingRef.current.has(id)) return;
    confirmingRef.current.add(id);
    const update = (fields) => setMessages((current) => current.map((item) => item.proposal?.id === id ? { ...item, ...fields } : item));
    update({ confirming: true, confirmError: "" });
    try {
      await api(`/management/assistant/proposals/${encodeURIComponent(id)}/confirm`, { method: "POST", body: {} });
      update({ confirmed: true, confirming: false });
    } catch (confirmError) {
      update({ confirming: false, confirmError: confirmError.message || "Chưa thực hiện được thao tác. Bạn hãy kiểm tra lại." });
    } finally { confirmingRef.current.delete(id); }
  }

  return (
    <>
    {trail && <svg className="ai-chat-trail" aria-hidden="true"><line className="ai-chat-trail-glow" {...trail} pathLength="100" /><line className="ai-chat-trail-line" {...trail} pathLength="100" /></svg>}
    <div ref={widgetRef} className={`ai-chat-widget is-${side}${management ? " is-management" : ""}${dragPosition && !snapping ? " is-dragging" : ""}${snapping ? " is-snapping" : ""}`}
      style={dragPosition ? { right: dragPosition.right, left: "auto", bottom: dragPosition.bottom } : undefined}>
      {open && <section id="ai-chat-panel" className="ai-chat-panel" aria-label="Trợ lý Mân Đàn.FC"
        onKeyDown={(event) => { if (event.key === "Escape" && !event.nativeEvent.isComposing) { event.preventDefault(); closeChat(); } }}>
        <header className="ai-chat-header">
          <BrandIcon />
          <div className="ai-chat-heading"><strong>{management ? "Trợ lý quản lý" : "Trợ lý Mân Đàn"}</strong><span>{management ? "Báo cáo · Lịch sân · Giải đấu" : "Thời tiết · Sân chơi · Đặt lịch"}</span></div>
          <button className="ai-chat-close" type="button" onClick={closeChat} aria-label="Đóng chatbot"><X size={19} /></button>
        </header>
        <div ref={logRef} className="ai-chat-messages" role="log" aria-label="Tin nhắn chatbot">
          <Message role="assistant" content={management ? "Chào bạn! Mình có thể giúp xem báo cáo, lịch trống và chuẩn bị thao tác quản lý sân." : greeting} />
          {showWeatherSuggestion && <WeatherSuggestion context={context} suggestion={currentSuggestion} locationStatus={locationStatus} locationError={locationError}
            onLocation={requestDeviceLocation} onRefresh={() => setSuggestionRefresh((value) => value + 1)} />}
          {messages.map((item, index) => <Message key={`${item.role}-${index}`} {...item} onConfirm={confirmProposal} />)}
          {busy && <div className="ai-chat-thinking"><span /><span /><span /><span className="sr-only">Trợ lý đang trả lời</span></div>}
        </div>
        {error && <p className="ai-chat-error" role="alert">{error}</p>}
        <form className="ai-chat-composer" onSubmit={sendMessage}>
          <textarea ref={composerRef} value={draft} onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
            maxLength={1200} rows={1} placeholder={management ? "Hỏi về lịch sân, doanh thu, giải đấu..." : "Hỏi về sân, thời tiết, đặt lịch..."} aria-label="Tin nhắn gửi trợ lý" />
          <button type="submit" disabled={busy || !draft.trim()} aria-label="Gửi tin nhắn"><Send size={18} /></button>
        </form>
      </section>}
      <button ref={launcherRef} className={`ai-chat-launcher ${open ? "is-open" : ""}`} type="button"
        aria-label={open ? "Đóng trợ lý Mân Đàn" : "Mở trợ lý Mân Đàn"} aria-expanded={open}
        aria-controls={open ? "ai-chat-panel" : undefined} onPointerDown={startDrag}
        onPointerMove={(event) => { if (event.pointerType !== "mouse") return; const box = event.currentTarget.getBoundingClientRect(); event.currentTarget.style.setProperty("--hover-x", `${event.clientX - box.left}px`); event.currentTarget.style.setProperty("--hover-y", `${event.clientY - box.top}px`); }}
        onDragStart={(event) => event.preventDefault()}
        onClick={(event) => { if (suppressClickRef.current && event.detail !== 0) { suppressClickRef.current = false; return; } suppressClickRef.current = false; open ? closeChat() : setOpen(true); }}>
        <BrandIcon />
      </button>
    </div>
    </>
  );
}

function Message({ role, content, report, availability, proposal, confirmed, confirming, confirmError, onConfirm }) {
  return <><div className={`ai-chat-message is-${role}`}>{role === "assistant" && <span className="ai-chat-message-icon"><Sparkles size={14} /></span>}<p>{content}</p></div>
    {report && <div className="ai-manage-card"><strong>Báo cáo sân của bạn</strong><dl><div><dt>Sân đang hoạt động</dt><dd>{report.courtCount}</dd></div><div><dt>Lượt đặt</dt><dd>{report.totalBookings}</dd></div><div><dt>Đã thanh toán</dt><dd>{money(report.paidRevenue)}</dd></div><div><dt>Doanh thu dự kiến</dt><dd>{money(report.estimatedRevenue)}</dd></div></dl></div>}
    {availability && <div className="ai-manage-card"><strong>{availability.court.name} · {formatDate(availability.date)}</strong><p>{availability.free.length ? `${availability.free.length} khung giờ trống (30 phút):` : "Không có khung giờ trống."}</p><div className="ai-manage-slots">{availability.free.slice(0, 12).map(({ subCourt, startMinute }) => <span key={`${subCourt}:${startMinute}`}>{subCourt} · {time(startMinute)}</span>)}</div>{availability.free.length > 12 && <small>Và {availability.free.length - 12} khung giờ khác trong lịch quản lý.</small>}</div>}
    {proposal && <ProposalCard proposal={proposal} confirmed={confirmed} confirming={confirming} error={confirmError} onConfirm={onConfirm} />}
  </>;
}

function ProposalCard({ proposal, confirmed, confirming, error, onConfirm }) {
  const { action, court, preview, id, expiresAt } = proposal;
  const title = { visibility: preview.visible ? "Hiện sân" : "Ẩn sân", lock: "Khóa giờ trống", unlock: "Mở giờ đã khóa", tournament: "Tạo giải đấu" }[action];
  return <section className="ai-manage-card ai-proposal" aria-label="Chi tiết đề xuất quản lý">
    <strong>{title} · {court}</strong>
    {action === "visibility" && <p>{preview.visible ? "Sân sẽ hiển thị để khách tìm và đặt lịch." : "Sân sẽ được ẩn; lịch đã đặt vẫn được giữ nguyên."}</p>}
    {(action === "lock" || action === "unlock") && <><p>Ngày {formatDate(preview.date)} · {preview.slots.length} khung giờ, mỗi khung 30 phút.</p>
      <div className="ai-proposal-list">{preview.slots.map(({ subCourt, startMinute }) => <span key={`${subCourt}:${startMinute}`}>{subCourt}: {time(startMinute)}–{time(startMinute + 30)}</span>)}</div>
      {preview.skipped?.length > 0 && <details><summary>{preview.skipped.length} khung giờ không thay đổi</summary><div className="ai-proposal-list">{preview.skipped.map(({ subCourt, startMinute, reason }) => <span key={`${subCourt}:${startMinute}`}>{subCourt}: {time(startMinute)}–{time(startMinute + 30)} · {reason}</span>)}</div></details>}</>}
    {action === "tournament" && <dl><div><dt>Tên giải</dt><dd>{preview.name}</dd></div><div><dt>Ngày bắt đầu</dt><dd>{formatDate(preview.startDate)}</dd></div><div><dt>Hạn đăng ký</dt><dd>{formatDate(preview.registrationDeadline)}</dd></div><div><dt>Số đội</dt><dd>{preview.maxTeams}</dd></div><div><dt>Người mỗi đội</dt><dd>{preview.teamSize}</dd></div><div><dt>Luân lưu</dt><dd>{preview.penaltyShootout ? "Có" : "Không"}</dd></div><div><dt>Điều lệ</dt><dd>{preview.rules}</dd></div></dl>}
    {confirmed ? <p className="ai-proposal-done" role="status">Đã xác nhận và thực hiện.</p> : <><small>Đề xuất hết hạn lúc {formatDateTime(expiresAt)}. Lịch có thể thay đổi trước khi xác nhận.</small>
      {error && <p className="ai-proposal-error" role="alert">{error}</p>}
      <button type="button" disabled={confirming} onClick={() => onConfirm(id)}>{confirming ? "Đang thực hiện…" : "Xác nhận thực hiện"}</button></>}
  </section>;
}

function WeatherSuggestion({ context, suggestion, locationStatus, locationError, onLocation, onRefresh }) {
  const forecast = suggestion?.forecast;
  const date = formatDate(context.date);
  return <aside className="ai-chat-weather" aria-label="Gợi ý sân theo thời tiết" aria-live="polite">
    <div className="ai-chat-weather-title"><CloudSun size={17} /><strong>Góc thời tiết & sân chơi</strong>
      {(context.city || context.coordinates) && <button type="button" onClick={onRefresh} disabled={suggestion?.status === "loading"}>Cập nhật</button>}
    </div>
    {!context.city && !context.coordinates ? <>
      <p>{locationStatus === "locating" ? "Mình đang xác định khu vực; bạn cũng có thể chọn thành phố ở mục Thời tiết." : locationError || "Chưa xác định được khu vực qua IP. Bạn có thể chọn thành phố ở mục Thời tiết hoặc dùng vị trí thiết bị."}</p>
      {locationStatus !== "locating" && <button type="button" className="ai-weather-location" onClick={onLocation}><MapPin size={14} /> Dùng vị trí của tôi</button>}
      <span className="ai-chat-weather-source">Khu vực được ước tính từ địa chỉ IP và có thể không trùng với nơi bạn đang ở.</span>
    </> : suggestion?.status === "loading" || !suggestion ? <p>Đang xem thời tiết và kiểm tra lịch sân cho bạn…</p> : suggestion.status === "error" ? <p>Chưa lấy được dự báo. Bạn hãy bấm cập nhật hoặc thử lại sau nhé.</p> : <>
      <p className="ai-weather-place"><MapPin size={13} /> {context.usingLocation ? context.locationLabel || context.city || "Khu vực của bạn" : context.city}{context.usingLocation ? context.locationSource === "device" ? " · vị trí thiết bị" : " · ước tính theo IP" : ""} <span>· {date}</span></p>
      {forecast?.current && <p><strong>Hiện tại khoảng {Math.round(forecast.current.temperature)}°C{weatherLabel(forecast.current.code) ? `, ${weatherLabel(forecast.current.code)}` : ""}</strong> · dữ liệu mô hình Open-Meteo</p>}
      {suggestion.status === "weather-only" && forecast?.days?.[context.date] && <p>Dự báo ngày {date}: {Math.round(forecast.days[context.date].min)}–{Math.round(forecast.days[context.date].max)}°C · khả năng mưa cao nhất {Math.round(forecast.days[context.date].rain)}%.</p>}
      {suggestion.status === "choose-city" && <p>Chọn thành phố trong mục Thời tiết để mình tìm sân gần bạn nhé.</p>}
      {suggestion.status === "ok" && <ul className="ai-chat-weather-slots">{suggestion.recommendations.map(({ court, slot }) =>
        <li key={`${court._id}:${slot.subCourt}:${slot.startMinute}`}>
          <Link to={`/courts/${court._id}?date=${context.date}`}><span>{court.sport || "Sân bạn chọn"}</span><strong>{court.name || context.courtName}</strong><ArrowUpRight size={15} /></Link>
          <small>{time(slot.startMinute)}–{time(slot.endMinute ?? slot.startMinute + 60)} · {slot.subCourt} · Mưa {Math.round(slot.rain)}% · {Math.round(slot.temperature)}°C</small>
        </li>)}</ul>}
      {suggestion.status === "none" && <p>Chưa tìm thấy ca trống có dự báo đạt tiêu chí gợi ý trong các sân đã kiểm tra. Bạn vẫn có thể xem lịch trực tiếp, nhất là sân trong nhà.</p>}
      {suggestion.status === "partial" && <p>Chưa đủ dữ liệu để chọn giờ phù hợp. Bạn có thể cập nhật lại hoặc xem lịch trực tiếp của sân.</p>}
      {suggestion.missingWeather && <p>Một số giờ trống chưa có dự báo theo giờ.</p>}
      {suggestion.status === "missing-weather" && <p>Chưa có dự báo theo giờ cho ngày này; bạn hãy chọn ngày gần hơn hoặc thử lại sau.</p>}
      {suggestion.failed && suggestion.status === "ok" && <p>Một số sân chưa kiểm tra được lịch.</p>}
      <span className="ai-chat-weather-source">{Number.isInteger(suggestion.checked) ? `Đã kiểm tra ${suggestion.checked}${Number.isInteger(suggestion.total) && suggestion.total !== suggestion.checked ? `/${suggestion.total}` : ""} sân. ` : ""}{suggestion.checkedAt && formatDateTime(suggestion.checkedAt) ? `Kiểm tra lúc ${formatDateTime(suggestion.checkedAt)}. ` : ""}Dự báo có thể khác tại sân; lịch trống có thể thay đổi.{context.usingLocation && context.locationSource === "ip" ? " Khu vực ước tính theo IP có thể chưa chính xác." : ""}</span>
    </>}
  </aside>;
}
