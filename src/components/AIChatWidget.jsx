import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, CalendarClock, CloudSun, Copy, MapPin, Send, Sparkles, X } from "lucide-react";
import { Link, useLocation, useMatch } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { assistantMemory, CHAT_MESSAGE_LIMIT, clearAssistantSession, readAssistantSession, saveAssistantSession } from "../lib/assistant-session";
import { fetchWeather } from "../lib/fetch-weather";
import { formatDate, formatDateTime, money, time, today } from "../lib/format";
import { APP_PORTAL, portalUrl } from "../lib/portal";
import BrandIcon from "./BrandIcon";
import { useWeatherContext } from "./WeatherContext";
import "./AIChatWidget.css";

const TournamentStatus = lazy(() => import("./TournamentView").then((module) => ({ default: module.TournamentStatus })));
const sports = ["Cầu lông", "Bóng đá", "Tennis", "Pickleball", "Bóng rổ"];
const greeting = "Chào bạn! Bạn muốn chơi môn gì, ở khu vực nào và ngày nào? Mình sẽ kiểm tra lịch trống và thời tiết. Khi chọn được giờ, bấm Mở để tiếp tục đặt sân nhé.";
const customerEntryPath = APP_PORTAL === "customer" ? window.location.pathname : null;
let welcomeShownOnPageLoad = false;
const normalized = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d");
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

function courtSlotPath(courtId, { date, subCourt, startMinute, endMinute }) {
  if (!/^[a-f\d]{24}$/i.test(courtId ?? "") || !formatDate(date) || typeof subCourt !== "string" || !subCourt.trim()
    || !Number.isInteger(startMinute) || !Number.isInteger(endMinute) || startMinute < 0 || endMinute > 1440
    || endMinute <= startMinute || startMinute % 30 !== 0 || endMinute % 30 !== 0) return "";
  const query = new URLSearchParams({ date, subCourt, start: time(startMinute), end: time(endMinute) });
  return `/courts/${courtId}?${query}`;
}

function visibleSlotDiscovery(context, suggestion) {
  if (!context?.date || suggestion?.status !== "ok" || !Array.isArray(suggestion.recommendations)) return undefined;
  const courts = new Map();
  const links = new Set();
  for (const entry of suggestion.recommendations.slice(0, 5)) {
    const court = entry?.court;
    const slot = entry?.slot;
    if (!sports.includes(court?.sport) || !slot || (slot.date && slot.date !== context.date)
      || typeof slot.subCourt !== "string" || slot.subCourt.length > 40) continue;
    const { subCourt, startMinute, endMinute } = slot;
    const { date } = context;
    const link = courtSlotPath(court._id, { date, subCourt, startMinute, endMinute });
    if (!link || links.has(link)) continue;
    links.add(link);
    if (!courts.has(court._id)) courts.set(court._id, { _id: court._id, name: court.name, sport: court.sport, slots: [] });
    courts.get(court._id).slots.push({ date, subCourt, startMinute, endMinute });
  }
  if (!courts.size) return undefined;
  const onlyCourt = courts.size === 1 ? courts.values().next().value : null;
  const onlySlot = onlyCourt?.slots.length === 1 ? onlyCourt.slots[0] : null;
  return {
    criteria: {
      date: context.date, city: context.city, area: context.district,
      sport: onlyCourt?.sport || context.sport, courtId: onlyCourt?._id || context.courtId,
      ...(onlySlot && { subCourt: onlySlot.subCourt, startMinute: onlySlot.startMinute, endMinute: onlySlot.endMinute }),
    },
    courts: [...courts.values()],
  };
}

function shouldUseVisibleSlots(message, history) {
  const spoken = normalized(message).replace(/[^a-z0-9]+/g, " ").trim();
  const replyReference = /\b(?:(?:san|khung(?: gio)?|gio|ca|cai|muc) (?:ay|y|nay|do|kia|vua (?:chon|goi y)|tren)|(?:dat|chon|lay|mo) (?:nhu|the) (?:tren|nay|do|ay)|(?:san|gio|khung gio) vua roi)\b/.test(spoken);
  const acknowledgement = /^(?:(?:da|vang) )?(?:ok(?:e|ay|ey|ie)?|duoc(?: roi| do)?|dong y|dung roi|chot|nhat tri|lay luon|da|vang|u|uh|um|uhm)(?: (?:nhe|nha|luon|di|a|ban))*$/.test(spoken);
  if (!replyReference && !(history.length === 0 && acknowledgement)) return false;
  return !history.some(({ role, content }) => {
    const candidate = normalized(content);
    return role === "assistant" && /\b(?:goi y|de xuat|con trong)\b/.test(candidate) && /\bsan\b/.test(candidate);
  });
}

function readChatScroll(log) {
  const top = log.scrollTop;
  if (log.scrollHeight - top - log.clientHeight <= 4) return { atBottom: true };
  if (top <= 1) return { top: 0 };
  for (const item of log.querySelectorAll("[data-chat-anchor]")) {
    if (item.offsetTop + item.offsetHeight > top && item.offsetTop < top + log.clientHeight) {
      return { top, anchor: item.dataset.chatAnchor, offset: item.offsetTop - top };
    }
  }
  return { top };
}

export default function AIChatWidget() {
  const { user, loading } = useAuth();
  if (loading) return null;
  const scope = user ? `${user.role}:${user.id}` : "guest";
  return <ChatSession key={`${APP_PORTAL}:${scope}`} scope={scope} user={user} />;
}

function ChatSession({ scope, user }) {
  const { pathname } = useLocation();
  const courtMatch = useMatch("/courts/:id");
  const [stored] = useState(() => readAssistantSession(APP_PORTAL, scope));
  const [showWelcome] = useState(() => pathname === customerEntryPath && (pathname === "/" || courtMatch) && !welcomeShownOnPageLoad);
  const [open, setOpen] = useState(stored.open || showWelcome);
  const [messages, setMessages] = useState(stored.messages);
  const [managementMemory, setManagementMemory] = useState(stored.memory);
  const [discovery, setDiscovery] = useState(stored.discovery);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sessionChanged, setSessionChanged] = useState(false);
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
  const autoOpenRef = useRef(showWelcome);
  const logRef = useRef(null);
  const chatScrollRef = useRef(showWelcome ? { top: 0 } : null);
  const composerRef = useRef(null);
  const launcherRef = useRef(null);
  const snapTimerRef = useRef(null);
  const snapFrameRef = useRef(null);
  const dragCleanupRef = useRef(null);
  const confirmingRef = useRef(new Map());
  const pendingChatRef = useRef(null);
  const { context: baseContext, locationStatus, locationError, requestDeviceLocation } = useWeatherContext();
  const contextBasis = baseContext ? `${baseContext.city}|${baseContext.date}|${baseContext.courtId}|${baseContext.sport}` : "";
  const context = useMemo(() => baseContext ? { ...baseContext,
    ...(adviceDate?.basis === contextBasis ? { date: adviceDate.date } : {}),
    ...(adviceSport?.basis === contextBasis ? { sport: adviceSport.sport } : {}),
  } : baseContext, [adviceDate, adviceSport, contextBasis, baseContext]);
  const management = APP_PORTAL === "management";
  const accountHeaders = management && user ? { "X-Auth-User": user.id, "X-Assistant-Role": user.role } : undefined;
  const showWeatherSuggestion = Boolean(context && (pathname === "/" || courtMatch || management));
  const suggestionKey = context ? `${context.city}|${context.district}|${context.date}|${context.courtId}|${context.sport}|${context.coordinates?.latitude}|${context.coordinates?.longitude}` : "";
  const currentSuggestion = suggestion?.key === suggestionKey ? suggestion : null;

  useEffect(() => {
    try { localStorage.setItem("mandan-chat-side", side); } catch { /* The button still works without storage. */ }
  }, [side]);

  useEffect(() => {
    if (!sessionChanged) saveAssistantSession(APP_PORTAL, scope, open, messages, { memory: managementMemory, discovery });
  }, [scope, open, messages, managementMemory, discovery, sessionChanged]);

  useEffect(() => () => {
    clearTimeout(snapTimerRef.current);
    cancelAnimationFrame(snapFrameRef.current);
    dragCleanupRef.current?.();
    pendingChatRef.current?.abort();
    for (const request of confirmingRef.current.values()) request.abort();
  }, []);

  useLayoutEffect(() => {
    if (showWelcome) welcomeShownOnPageLoad = true;
  }, [showWelcome]);

  useLayoutEffect(() => {
    const log = logRef.current;
    if (!open || !log) return;
    const position = chatScrollRef.current;
    if (position?.atBottom || (!position && messages.length)) {
      log.scrollTop = log.scrollHeight;
      return;
    }
    if (!position) return;
    const anchor = position.anchor && log.querySelector(`[data-chat-anchor="${position.anchor}"]`);
    log.scrollTop = anchor ? anchor.offsetTop - position.offset : position.top;
  }, [open, messages, busy, error, showWeatherSuggestion, currentSuggestion]);

  useEffect(() => {
    if (open && !autoOpenRef.current) composerRef.current?.focus({ preventScroll: true });
    if (!open) autoOpenRef.current = false;
  }, [open]);

  useEffect(() => {
    if (!open || !showWeatherSuggestion || (!context?.city && !context?.coordinates) || !context.date) return undefined;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(18000)]);
    setSuggestion((current) => current?.key === suggestionKey
      ? { ...current, refreshing: true }
      : { key: suggestionKey, status: "loading" });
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
    const onOutside = (event) => { if (!widgetRef.current?.contains(event.target)) hideChat(); };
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
      hideChat();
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

  function hideChat() {
    if (logRef.current) chatScrollRef.current = readChatScroll(logRef.current);
    setOpen(false);
  }

  function closeChat() {
    hideChat();
    launcherRef.current?.focus({ preventScroll: true });
  }

  function resetChangedSession(failure) {
    if (!management || (failure.status !== 401 && failure.code !== "ASSISTANT_SESSION_CHANGED")) return false;
    clearAssistantSession(APP_PORTAL);
    pendingChatRef.current?.abort();
    for (const request of confirmingRef.current.values()) request.abort();
    chatScrollRef.current = { top: 0 };
    setMessages([]);
    setManagementMemory(null);
    setDiscovery(null);
    setDraft("");
    setBusy(false);
    setSessionChanged(true);
    setError("Phiên quản lý đã thay đổi. Bạn hãy tải lại trang.");
    return true;
  }

  async function sendMessage(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sessionChanged || pendingChatRef.current) return;
    const controller = new AbortController();
    pendingChatRef.current = controller;
    const append = (item) => setMessages((current) => [...current, item].slice(-CHAT_MESSAGE_LIMIT));
    const spoken = normalized(message);
    const history = messages.slice(-8);
    const discoveryContext = discovery ??
      (!management && showWeatherSuggestion && shouldUseVisibleSlots(message, history) ? visibleSlotDiscovery(context, currentSuggestion) : undefined);
    setDraft("");
    chatScrollRef.current = { atBottom: true };
    append({ role: "user", content: message });
    const targetDate = requestedDate(message, context?.date);
    const targetSport = sports.find((sport) => spoken.includes(normalized(sport)));
    const relevant = /\b(?:thoi tiet|du bao|mua|nang|san|dat|choi|gio)\b/.test(spoken);
    if (context && relevant && targetDate !== context.date) setAdviceDate({ basis: contextBasis, date: targetDate });
    if (context && targetSport && !context.courtId) setAdviceSport({ basis: contextBasis, sport: targetSport });
    setBusy(true);
    setError("");
    try {
      const data = await api(management ? "/management/assistant/chat" : "/assistant/chat", {
        method: "POST",
        portal: APP_PORTAL,
        headers: accountHeaders,
        signal: controller.signal,
        body: {
          message,
          history: history.map(({ role, content }) => ({ role, content: content.slice(0, 1200) })),
          ...(discoveryContext && { discoveryContext }),
          ...(management && managementMemory && { memory: managementMemory }),
          courtId: courtMatch?.params.id,
          ...(context && { weatherContext: {
            city: context.city, district: context.district, sport: targetSport || context.sport, date: targetDate,
            coordinates: context.coordinates,
          } }),
        },
      });
      if (controller.signal.aborted) return;
      const reply = typeof data?.reply === "string" ? data.reply.trim() : "";
      if (!reply) throw new Error("Phản hồi từ chatbot không hợp lệ. Vui lòng thử lại.");
      if (management && Object.hasOwn(data, "memory")) {
        const token = assistantMemory(data.memory);
        setManagementMemory(token);
        if (!token) setDiscovery(null);
      }
      if (Object.hasOwn(data, "discovery")) setDiscovery(data.discovery ?? null);
      append({ role: "assistant", content: reply, discovery: data.discovery,
        ...(management && { report: data.report, bookingDetails: data.bookingDetails, availability: data.availability, proposal: data.proposal,
          tournaments: data.tournaments, hasMoreTournaments: data.hasMoreTournaments }) });
    } catch (sendError) {
      if (!controller.signal.aborted && !resetChangedSession(sendError)) setError(sendError.message || "Chưa gửi được tin nhắn. Bạn thử lại nhé.");
    } finally {
      pendingChatRef.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function confirmProposal(id) {
    if (!management || sessionChanged || confirmingRef.current.has(id)) return;
    const controller = new AbortController();
    confirmingRef.current.set(id, controller);
    const update = (fields) => setMessages((current) => current.map((item) => item.proposal?.id === id ? { ...item, ...fields } : item));
    update({ confirming: true, confirmError: "" });
    try {
      await api(`/management/assistant/proposals/${encodeURIComponent(id)}/confirm`, {
        method: "POST", portal: APP_PORTAL, headers: accountHeaders, signal: controller.signal, body: {},
      });
      if (!controller.signal.aborted) update({ confirmed: true, confirming: false });
    } catch (confirmError) {
      if (!controller.signal.aborted && !resetChangedSession(confirmError)) update({ confirming: false, confirmError: confirmError.message || "Chưa thực hiện được thao tác. Bạn hãy kiểm tra lại." });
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
        <div ref={logRef} className="ai-chat-messages" role="log" aria-label="Tin nhắn chatbot" tabIndex={0}
          onScroll={(event) => { chatScrollRef.current = readChatScroll(event.currentTarget); }}>
          <Message anchor="greeting" role="assistant" content={management ? "Chào bạn! Mình có thể xem lịch trống, doanh thu và các giải đấu bạn quản lý. Bạn muốn xem mục nào?" : greeting} />
          {showWeatherSuggestion && <WeatherSuggestion context={context} suggestion={currentSuggestion} locationStatus={locationStatus} locationError={locationError}
            onLocation={requestDeviceLocation} onRefresh={() => setSuggestionRefresh((value) => value + 1)} onNavigate={hideChat} />}
          {messages.map((item, index) => <Message key={`${item.role}-${index}`} {...item} anchor={index} management={management} managementRole={user?.role}
            onConfirm={confirmProposal} onNavigate={hideChat} />)}
          {busy && <div className="ai-chat-thinking"><span /><span /><span /><span className="sr-only">Trợ lý đang trả lời</span></div>}
        </div>
        {error && <p className="ai-chat-error" role="alert">{error}</p>}
        <form className="ai-chat-composer" onSubmit={sendMessage}>
          <textarea ref={composerRef} disabled={sessionChanged} value={draft} onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
            maxLength={1200} rows={1} placeholder={management ? "Hỏi về lịch sân, doanh thu, giải đấu..." : "Hỏi về sân, thời tiết, đặt lịch..."} aria-label="Tin nhắn gửi trợ lý" />
          <button type="submit" disabled={sessionChanged || busy || !draft.trim()} aria-label="Gửi tin nhắn"><Send size={18} /></button>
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

function Message({ role, content, report, bookingDetails, availability, proposal, discovery, tournaments, hasMoreTournaments,
  confirmed, confirming, confirmError, anchor, management, managementRole, onConfirm, onNavigate }) {
  return <><div className={`ai-chat-message is-${role}`} data-chat-anchor={anchor}>{role === "assistant" && <span className="ai-chat-message-icon"><Sparkles size={14} /></span>}<p>{content}</p></div>
    {report && <div className="ai-manage-card"><strong>Báo cáo sân của bạn</strong><dl><div><dt>Sân đang hoạt động</dt><dd>{report.courtCount}</dd></div><div><dt>Lượt đặt</dt><dd>{report.totalBookings}</dd></div><div><dt>Đã thanh toán</dt><dd>{money(report.paidRevenue)}</dd></div><div><dt>Doanh thu dự kiến</dt><dd>{money(report.estimatedRevenue)}</dd></div></dl></div>}
    {management && bookingDetails?.items.length > 0 && <div className="ai-manage-card">
      <strong>Lịch đã đặt trong báo cáo</strong>
      <ul className="ai-manage-bookings">
        {bookingDetails.items.map((item) => <li key={item.id}>
          <b>{item.customerName}</b>
          <span>{item.courtName}{item.subCourt ? ` · ${item.subCourt}` : ""}</span>
          <small>{formatDate(item.date)} · {time(item.startMinute)} · {item.paid ? "Đã thanh toán" : "Chưa thanh toán"}</small>
        </li>)}
      </ul>
      {bookingDetails.total > bookingDetails.items.length && <small>Còn {bookingDetails.total - bookingDetails.items.length} khung giờ trong báo cáo.</small>}
    </div>}
    {management && Array.isArray(tournaments) && tournaments.length > 0
      && <TournamentCard tournaments={tournaments} hasMore={hasMoreTournaments} role={managementRole} onNavigate={onNavigate} />}
    {availability && <div className="ai-manage-card"><strong>{availability.court.name} · {formatDate(availability.date)}</strong><p>{availability.free.length ? `${availability.free.length} khung giờ trống (30 phút):` : "Không có khung giờ trống."}</p><div className="ai-manage-slots">{availability.free.slice(0, 12).map(({ subCourt, startMinute }) => <span key={`${subCourt}:${startMinute}`}>{subCourt} · {time(startMinute)}</span>)}</div>{availability.free.length > 12 && <small>Và {availability.free.length - 12} khung giờ khác trong lịch quản lý.</small>}</div>}
    {discovery?.courts?.length > 0 && <DiscoveryCard discovery={discovery} management={management} onNavigate={onNavigate} />}
    {management && proposal && <ProposalCard proposal={proposal} confirmed={confirmed} confirming={confirming} error={confirmError} onConfirm={onConfirm} />}
  </>;
}

function TournamentCard({ tournaments, hasMore, role, onNavigate }) {
  if (role !== "admin" && role !== "owner") return null;
  const list = tournaments.filter((item) => typeof item?.id === "string" && /^[a-f\d]{24}$/i.test(item.id));
  if (!list.length) return null;
  const base = `/${role}/tournaments`;
  return <section className="ai-manage-card ai-manage-tournaments" aria-label="Giải đấu bạn quản lý">
    <strong>Giải đấu bạn quản lý</strong>
    <ul className="ai-manage-bookings">
      {list.map(({ id, name, sport, venueName, startDate, registrationDeadline, status, approvedCount, maxTeams, isDemo }) => {
        const start = formatDate(startDate);
        const deadline = formatDate(registrationDeadline);
        return <li key={id}>
          <b>{name}</b>
          <span>{[sport, venueName].filter(Boolean).join(" · ")}</span>
          {start && <small>Ngày thi đấu {start}</small>}
          {status === "registration" && !isDemo && deadline && <small>Hạn đăng ký {deadline}</small>}
          <div className="ai-manage-tournament-actions">
            <span>
              <Suspense fallback={null}><TournamentStatus status={status} isDemo={isDemo} /></Suspense>
              {!isDemo && Number.isInteger(approvedCount) && Number.isInteger(maxTeams)
                && <small>{approvedCount}/{maxTeams} đội đã duyệt</small>}
            </span>
            <OpenSlotLink url={`${base}/${id}`} label={name} onNavigate={onNavigate} />
          </div>
        </li>;
      })}
    </ul>
    {hasMore && <Link className="ai-chat-open-slot" to={base} onClick={onNavigate}>Xem tất cả giải đấu <ArrowUpRight size={13} aria-hidden="true" /></Link>}
  </section>;
}

function OpenSlotLink({ url, label, external = false, onNavigate }) {
  const content = <>Mở <ArrowUpRight size={13} aria-hidden="true" /></>;
  const props = { className: "ai-chat-open-slot", "aria-label": `Mở ${label}` };
  return external
    ? <a {...props} href={url} target="_blank" rel="noopener noreferrer">{content}</a>
    : <Link {...props} to={url} onClick={onNavigate}>{content}</Link>;
}

function DiscoveryCard({ discovery, management, onNavigate }) {
  const [copyStatus, setCopyStatus] = useState("");
  const date = formatDate(discovery.criteria?.date);
  async function copySlot(url) {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Đã sao chép link đặt sân.");
    } catch {
      setCopyStatus("Chưa sao chép được. Bạn có thể mở link rồi sao chép địa chỉ.");
    }
  }

  return <section className="ai-chat-discovery" aria-label="Sân và giờ trống">
    <header><CalendarClock size={17} /><strong>Sân và giờ trống</strong>{date && <span>{date}</span>}</header>
    <ol className="ai-chat-court-list">
      {discovery.courts.map((court) => <li key={court._id}>
        <strong>{court.name}</strong>
        <p>{[court.sport, court.address || [court.district, court.city].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</p>
        <ul className="ai-chat-court-slots">{(court.slots || []).map((slot) => {
          const path = courtSlotPath(court._id, { ...slot, date: slot.date || discovery.criteria?.date });
          if (!path) return null;
          const url = management ? portalUrl("customer", path) : path;
          const label = `${time(slot.startMinute)}–${time(slot.endMinute)} · ${slot.subCourt}`;
          const weather = [slot.weatherStatus === "unfavorable" ? "Thời tiết kém thuận lợi" : "",
            Number.isFinite(slot.rain) ? `Mưa ${Math.round(slot.rain)}%` : "",
            Number.isFinite(slot.temperature) ? `${Math.round(slot.temperature)}°C` : ""].filter(Boolean).join(" · ");
          const actionLabel = `${court.name}, ${label}, ngày ${formatDate(slot.date || discovery.criteria?.date)}`;
          return <li key={path}>
            <span className="ai-chat-slot-detail"><b>{label}</b>{weather && <small>{weather}</small>}</span>
            {url && <OpenSlotLink url={url} label={actionLabel} external={management} onNavigate={onNavigate} />}
            {management && url && <button type="button" onClick={() => void copySlot(url)} aria-label={`Sao chép link đặt sân ${label}`} title="Sao chép link đặt sân"><Copy size={14} aria-hidden="true" /></button>}
          </li>;
        })}</ul>
      </li>)}
    </ol>
    {copyStatus && <p role="status">{copyStatus}</p>}
  </section>;
}

function ProposalCard({ proposal, confirmed, confirming, error, onConfirm }) {
  const { action, court, preview, id, expiresAt } = proposal;
  const [expired, setExpired] = useState(() => Date.parse(expiresAt) <= Date.now());
  useEffect(() => {
    const updateExpiry = () => setExpired(Date.parse(expiresAt) <= Date.now());
    updateExpiry();
    if (confirmed) return undefined;
    const remaining = Date.parse(expiresAt) - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) return undefined;
    const timer = setTimeout(updateExpiry, Math.min(remaining, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [expiresAt, confirmed]);
  const title = { visibility: preview.visible ? "Hiện sân" : "Ẩn sân", lock: "Khóa giờ trống", unlock: "Mở giờ đã khóa", tournament: "Tạo giải đấu" }[action];
  return <section className="ai-manage-card ai-proposal" aria-label="Chi tiết đề xuất quản lý">
    <strong>{title} · {court}</strong>
    {action === "visibility" && <p>{preview.visible ? "Sân sẽ hiển thị để khách tìm và đặt lịch." : "Sân sẽ được ẩn; lịch đã đặt vẫn được giữ nguyên."}</p>}
    {(action === "lock" || action === "unlock") && <><p>Ngày {formatDate(preview.date)} · {preview.slots.length} khung giờ, mỗi khung 30 phút.</p>
      <div className="ai-proposal-list">{preview.slots.map(({ subCourt, startMinute }) => <span key={`${subCourt}:${startMinute}`}>{subCourt}: {time(startMinute)}–{time(startMinute + 30)}</span>)}</div>
      {preview.skipped?.length > 0 && <details><summary>{preview.skipped.length} khung giờ không thay đổi</summary><div className="ai-proposal-list">{preview.skipped.map(({ subCourt, startMinute, reason }) => <span key={`${subCourt}:${startMinute}`}>{subCourt}: {time(startMinute)}–{time(startMinute + 30)} · {reason}</span>)}</div></details>}</>}
    {action === "tournament" && <dl><div><dt>Tên giải</dt><dd>{preview.name}</dd></div><div><dt>Ngày bắt đầu</dt><dd>{formatDate(preview.startDate)}</dd></div><div><dt>Hạn đăng ký</dt><dd>{formatDate(preview.registrationDeadline)}</dd></div><div><dt>Số đội</dt><dd>{preview.maxTeams}</dd></div><div><dt>Người mỗi đội</dt><dd>{preview.teamSize}</dd></div><div><dt>Luân lưu</dt><dd>{preview.penaltyShootout ? "Có" : "Không"}</dd></div><div><dt>Điều lệ</dt><dd>{preview.rules}</dd></div></dl>}
    {confirmed ? <p className="ai-proposal-done" role="status">Đã xác nhận và thực hiện.</p> : expired && !confirming ?
      <p role="status">Đề xuất đã hết hạn. Bạn có thể yêu cầu trợ lý kiểm tra lại.</p> : <><small>Đề xuất hết hạn lúc {formatDateTime(expiresAt)}. Lịch có thể thay đổi trước khi xác nhận.</small>
      {error && <p className="ai-proposal-error" role="alert">{error}</p>}
      <button type="button" disabled={confirming} onClick={() => onConfirm(id)}>{confirming ? "Đang thực hiện…" : "Xác nhận thực hiện"}</button></>}
  </section>;
}

function WeatherSuggestion({ context, suggestion, locationStatus, locationError, onLocation, onRefresh, onNavigate }) {
  const forecast = suggestion?.forecast;
  const date = formatDate(context.date);
  const hasArea = Boolean(context.city || context.coordinates);
  const estimatedByIp = context.usingLocation && context.locationSource === "ip";
  return <aside className="ai-chat-weather" data-chat-anchor="weather" aria-label="Gợi ý sân theo thời tiết" aria-live="polite">
    <div className="ai-chat-weather-title"><CloudSun size={17} /><strong>Góc thời tiết & sân chơi</strong>
      {hasArea && <button type="button" onClick={onRefresh} disabled={suggestion?.status === "loading" || suggestion?.refreshing}>Cập nhật</button>}
    </div>
    {hasArea && <p className="ai-weather-place"><MapPin size={13} /> {context.usingLocation ? context.locationLabel || context.city || "Khu vực của bạn" : context.city}{context.usingLocation ? context.locationSource === "device" ? " · vị trí thiết bị" : " · ước tính theo IP" : ""} <span>· {date}</span></p>}
    {estimatedByIp && <>
      <button type="button" className="ai-weather-location" disabled={locationStatus === "locating"} onClick={onLocation}>
        <MapPin size={14} /> {locationStatus === "locating" ? "Đang lấy vị trí…" : "Dùng vị trí thiết bị"}
      </button>
      {locationError && <p>{locationError}</p>}
    </>}
    {!hasArea ? <>
      <p>{locationStatus === "locating" ? "Đang xác định khu vực. Bạn cũng có thể chọn tỉnh, thành phố trong mục Thời tiết." : locationError || "Chưa xác định được khu vực qua IP. Bạn có thể chọn tỉnh, thành phố hoặc dùng vị trí thiết bị."}</p>
      {locationStatus !== "locating" && <button type="button" className="ai-weather-location" onClick={onLocation}><MapPin size={14} /> Dùng vị trí của tôi</button>}
    </> : suggestion?.status === "loading" || !suggestion ? <p>Đang xem thời tiết và kiểm tra lịch sân cho bạn…</p> : suggestion.status === "error" ? <p>Chưa lấy được dự báo. Bạn hãy bấm cập nhật hoặc thử lại sau nhé.</p> : <>
      {context.date === today() && forecast?.current && <p><strong>Hiện tại khoảng {Math.round(forecast.current.temperature)}°C{weatherLabel(forecast.current.code) ? `, ${weatherLabel(forecast.current.code)}` : ""}</strong> · dữ liệu mô hình Open-Meteo</p>}
      {suggestion.status === "weather-only" && forecast?.days?.[context.date] && <p>Dự báo ngày {date}: {Math.round(forecast.days[context.date].min)}–{Math.round(forecast.days[context.date].max)}°C · khả năng mưa cao nhất {Math.round(forecast.days[context.date].rain)}%.</p>}
      {suggestion.status === "choose-city" && <p>Chọn thành phố trong mục Thời tiết để mình tìm sân gần bạn nhé.</p>}
      {suggestion.status === "ok" && <ul className="ai-chat-weather-slots">{suggestion.recommendations.map(({ court, slot }) => {
        const slotDate = slot.date || context.date;
        const url = courtSlotPath(court._id, { ...slot, date: slotDate });
        if (!url) return null;
        const name = court.name || context.courtName;
        const label = `${time(slot.startMinute)}–${time(slot.endMinute)} · ${slot.subCourt}`;
        return <li key={url}>
          <div className="ai-chat-weather-court"><span>{court.sport || "Sân bạn chọn"}</span><strong>{name}</strong></div>
          <div className="ai-chat-weather-slot"><small>{label} · Mưa {Math.round(slot.rain)}% · {Math.round(slot.temperature)}°C</small>
            <OpenSlotLink url={url} label={`${name}, ${label}, ngày ${formatDate(slotDate)}`} onNavigate={onNavigate} />
          </div>
        </li>;
      })}</ul>}
      {suggestion.status === "none" && <p>Chưa tìm thấy ca trống có dự báo đạt tiêu chí gợi ý trong các sân đã kiểm tra. Bạn vẫn có thể xem lịch trực tiếp, nhất là sân trong nhà.</p>}
      {suggestion.status === "partial" && <p>Chưa đủ dữ liệu để chọn giờ phù hợp. Bạn có thể cập nhật lại hoặc xem lịch trực tiếp của sân.</p>}
      {suggestion.missingWeather && <p>Một số giờ trống chưa có dự báo theo giờ.</p>}
      {suggestion.status === "missing-weather" && <p>Chưa có dự báo theo giờ cho ngày này; bạn hãy chọn ngày gần hơn hoặc thử lại sau.</p>}
      {suggestion.failed && suggestion.status === "ok" && <p>Một số sân chưa kiểm tra được lịch.</p>}
    </>}
  </aside>;
}
