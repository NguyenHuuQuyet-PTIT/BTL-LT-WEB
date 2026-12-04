import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { useLocation, useMatch } from "react-router-dom";
import { api } from "../lib/api";
import BrandIcon from "./BrandIcon";
import { useWeatherContext } from "./WeatherContext";
import { recommendWeatherSlots } from "../lib/weather-suggestions";
import { formatDate, time } from "../lib/format";
import "./AIChatWidget.css";

const greeting = { role: "assistant", content: "Chào bạn! Mình có thể gợi ý sân và giải thích cách đặt lịch trên Mân Đàn.FC." };

export default function AIChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [position, setPosition] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [suggestionRefresh, setSuggestionRefresh] = useState(0);
  const widgetRef = useRef(null);
  const dragRef = useRef(null);
  const autoOpenRef = useRef(false);
  const logRef = useRef(null);
  const composerRef = useRef(null);
  const launcherRef = useRef(null);
  const courtMatch = useMatch("/courts/:id");
  const { pathname } = useLocation();
  const { context } = useWeatherContext();
  const showWeatherSuggestion = Boolean(context && (pathname === "/" || courtMatch));
  const suggestionKey = context ? `${context.city}|${context.district}|${context.date}|${context.courtId}` : "";
  const currentSuggestion = suggestion?.key === suggestionKey ? suggestion : null;
  const transcript = [greeting, ...messages];
  const panelHeight = typeof window === "undefined" ? 490 : Math.min(window.innerWidth <= 600 ? 580 : 490, window.innerHeight - 126);
  const safePosition = position && open ? {
    right: Math.min(position.right, Math.max(8, window.innerWidth - Math.min(390, window.innerWidth - 24) - 8)),
    bottom: Math.min(position.bottom, Math.max(8, window.innerHeight - panelHeight - 88)),
  } : position;

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, busy, error, open, currentSuggestion]);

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
    if (!open || !showWeatherSuggestion || !context?.city || !context.date) return undefined;
    const controller = new AbortController();
    setSuggestion({ key: suggestionKey, status: "loading" });
    const query = new URLSearchParams({ city: context.city, district: context.district || "" });
    const weather = api(`/weather?${query}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) });
    const availability = context.courtId
      ? api(`/courts/${encodeURIComponent(context.courtId)}/availability?date=${encodeURIComponent(context.date)}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) })
      : Promise.resolve(null);
    Promise.allSettled([weather, availability]).then(([forecastResult, availabilityResult]) => {
      if (controller.signal.aborted) return;
      if (forecastResult.status !== "fulfilled") return setSuggestion({ key: suggestionKey, status: "weather-error" });
      if (context.courtId && (availabilityResult.status !== "fulfilled" || !Array.isArray(availabilityResult.value?.matrix))) {
        return setSuggestion({ key: suggestionKey, status: "availability-error" });
      }
      const forecast = forecastResult.value;
      const result = recommendWeatherSlots({ date: context.date, hours: forecast.hours, matrix: availabilityResult.value?.matrix });
      setSuggestion({ key: suggestionKey, ...result, location: forecast.location || context.city, updatedAt: forecast.updatedAt });
    });
    return () => controller.abort();
  }, [open, showWeatherSuggestion, suggestionKey, suggestionRefresh, context?.city, context?.district, context?.date, context?.courtId]);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (event) => {
      if (!widgetRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [open]);

  useEffect(() => {
    const clamp = () => setPosition((current) => current && ({
      right: Math.max(8, Math.min(current.right, window.innerWidth - 76)),
      bottom: Math.max(8, Math.min(current.bottom, window.innerHeight - 76)),
    }));
    window.addEventListener("resize", clamp);
    return () => window.removeEventListener("resize", clamp);
  }, []);

  function startDrag(event) {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = { x: event.clientX, y: event.clientY, right: window.innerWidth - rect.right, bottom: window.innerHeight - rect.bottom, moved: false };
    const move = (nextEvent) => moveDrag(nextEvent);
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  function moveDrag(event) {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) < 5 && !drag.moved) return;
    drag.moved = true;
    setPosition({ right: Math.max(8, Math.min(drag.right - dx, window.innerWidth - 76)), bottom: Math.max(8, Math.min(drag.bottom - dy, window.innerHeight - 76)) });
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
    const normalized = message.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
    const asksWeather = /\b(?:thoi tiet|du bao|gio nao|gio dep|luc nao|troi mua|mua khong)\b/.test(normalized);
    const asksForTime = /\b(?:goi y|de xuat|phu hop|thich hop)\b/.test(normalized) && /\b(?:gio|ca|san)\b/.test(normalized);
    if (showWeatherSuggestion && (asksWeather || asksForTime)) {
      setError("");
      setMessages((current) => [...current, { role: "assistant", content: suggestionText(context, currentSuggestion) }]);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await api("/assistant/chat", {
        method: "POST",
        body: {
          message,
          history: messages.slice(-8).map(({ role, content }) => ({ role, content: content.slice(0, 1200) })),
          courtId: courtMatch?.params.id,
        },
      });
      const reply = typeof data?.reply === "string" ? data.reply.trim() : "";
      if (!reply) throw new Error("Phản hồi từ chatbot không hợp lệ. Vui lòng thử lại.");
      setMessages((current) => [...current, { role: "assistant", content: reply }]);
    } catch (sendError) {
      setError(sendError.message || "Chưa gửi được tin nhắn. Bạn thử lại nhé.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={widgetRef} className="ai-chat-widget" style={safePosition || undefined}>
      {open && (
        <section
          id="ai-chat-panel"
          className="ai-chat-panel"
          aria-label="Trợ lý Mân Đàn.FC"
          onKeyDown={(event) => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              closeChat();
            }
          }}
        >
          <header className="ai-chat-header">
            <BrandIcon />
            <div className="ai-chat-heading">
              <strong>Trợ lý Mân Đàn</strong>
              <span>Gợi ý sân và cuộc chơi</span>
            </div>
            <button className="ai-chat-close" type="button" onClick={closeChat} aria-label="Đóng chatbot">
              <X size={19} />
            </button>
          </header>

          <div ref={logRef} className="ai-chat-messages" role="log" aria-label="Tin nhắn chatbot">
            {transcript.map((item, index) => (
              <div className={`ai-chat-message ${item.role === "user" ? "is-user" : "is-assistant"}`} key={`${item.role}-${index}`}>
                {item.role === "assistant" && <span className="ai-chat-message-icon"><Sparkles size={14} /></span>}
                <p>{item.content}</p>
              </div>
            ))}
            {showWeatherSuggestion && <WeatherSuggestion context={context} suggestion={currentSuggestion} onRefresh={() => setSuggestionRefresh((value) => value + 1)} />}
            {busy && <div className="ai-chat-thinking"><span /><span /><span /><span className="sr-only">Trợ lý đang trả lời</span></div>}
          </div>

          {error && <p className="ai-chat-error" role="alert">{error}</p>}
          <form className="ai-chat-composer" onSubmit={sendMessage}>
            <textarea
              ref={composerRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              maxLength={1200}
              rows={1}
              placeholder="Hỏi về sân hoặc cách đặt lịch..."
              aria-label="Tin nhắn gửi trợ lý"
            />
            <button type="submit" disabled={busy || !draft.trim()} aria-label="Gửi tin nhắn">
              <Send size={18} />
            </button>
          </form>
        </section>
      )}

      <button
        ref={launcherRef}
        className={`ai-chat-launcher ${open ? "is-open" : ""}`}
        type="button"
        aria-label={open ? "Đóng trợ lý Mân Đàn" : "Mở trợ lý Mân Đàn"}
        aria-expanded={open}
        aria-controls={open ? "ai-chat-panel" : undefined}
        onPointerDown={startDrag}
        onPointerCancel={() => { dragRef.current = null; }}
        onDragStart={(event) => event.preventDefault()}
        onClick={() => { if (dragRef.current?.moved) { dragRef.current = null; return; } dragRef.current = null; open ? closeChat() : setOpen(true); }}
      >
        <BrandIcon />
      </button>
    </div>
  );
}

function suggestionText(context, suggestion) {
  if (!context?.city) return "Bạn hãy chọn thành phố trong phần tìm sân hoặc mục Thời tiết để mình gợi ý khung giờ nhé.";
  if (!suggestion || suggestion.status === "loading") return "Mình đang xem dự báo cho ngày đã chọn. Bạn chờ một chút nhé.";
  if (suggestion.status === "weather-error" || suggestion.status === "missing") return "Mình chưa có đủ dự báo theo giờ cho ngày đã chọn, nên chưa thể gợi ý chính xác. Bạn hãy thử lại hoặc chọn ngày gần hơn.";
  if (suggestion.status === "availability-error") return "Mình chưa kiểm tra được lịch trống của sân này. Bạn hãy thử lại trước khi đặt nhé.";
  if (suggestion.status === "no-availability") return "Chưa thấy hai ca 30 phút liên tiếp còn trống ở sân này vào ngày đã chọn.";
  if (suggestion.status === "unfavorable") return "Chưa thấy khung giờ có dự báo phù hợp trong ngày đã chọn. Bạn thử xem ngày khác nhé.";
  const slots = suggestion.options.map((slot) => `${time(slot.startMinute)}–${time(slot.startMinute + 60)}${slot.subCourt ? ` (${slot.subCourt})` : ""}, khả năng mưa ${Math.round(slot.rain)}%`).join("; ");
  return `Ngày ${formatDate(context.date)} tại ${suggestion.location}, bạn có thể tham khảo: ${slots}. ${context.courtId ? "Lịch trống có thể thay đổi, hãy kiểm tra lại trước khi đặt." : "Đây là gợi ý theo thời tiết; hãy chọn sân để kiểm tra lịch trống."} Dự báo có thể thay đổi.`;
}

function WeatherSuggestion({ context, suggestion, onRefresh }) {
  return <aside className="ai-chat-weather" aria-label="Gợi ý giờ theo thời tiết" aria-live="polite">
    <div className="ai-chat-weather-title"><Sparkles size={15} /><strong>Gợi ý giờ chơi</strong>{context?.city && <button type="button" onClick={onRefresh} disabled={suggestion?.status === "loading"}>Cập nhật</button>}</div>
    {suggestion?.status === "ok" ? <>
      <p>{formatDate(context.date)} · {suggestion.location}</p>
      <ul className="ai-chat-weather-slots">{suggestion.options.map((slot) => <li key={`${slot.startMinute}-${slot.subCourt || ""}`}><strong>{time(slot.startMinute)}–{time(slot.startMinute + 60)}</strong>{slot.subCourt && <span>{slot.subCourt}</span>}<small>Mưa {Math.round(slot.rain)}% · {Math.round(slot.temperature)}°C</small></li>)}</ul>
      <p>{context.courtId ? "Lịch trống có thể thay đổi, hãy kiểm tra lại trước khi đặt." : "Gợi ý theo thời tiết; hãy chọn sân để kiểm tra lịch trống."}</p>
      <span className="ai-chat-weather-source">Dự báo từng giờ · Open-Meteo · Có thể thay đổi</span>
    </> : <p>{suggestionText(context, suggestion)}</p>}
  </aside>;
}
