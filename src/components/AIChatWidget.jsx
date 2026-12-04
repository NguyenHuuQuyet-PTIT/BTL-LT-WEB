import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { useMatch } from "react-router-dom";
import { api } from "../lib/api";
import BrandIcon from "./BrandIcon";
import "./AIChatWidget.css";

const greeting = { role: "assistant", content: "Chào bạn! Mình có thể gợi ý sân và giải thích cách đặt lịch trên Mân Đàn.FC." };

export default function AIChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [position, setPosition] = useState(null);
  const widgetRef = useRef(null);
  const dragRef = useRef(null);
  const logRef = useRef(null);
  const composerRef = useRef(null);
  const launcherRef = useRef(null);
  const courtMatch = useMatch("/courts/:id");
  const transcript = [greeting, ...messages];
  const panelHeight = typeof window === "undefined" ? 490 : Math.min(window.innerWidth <= 600 ? 580 : 490, window.innerHeight - 126);
  const safePosition = position && open ? {
    right: Math.min(position.right, Math.max(8, window.innerWidth - Math.min(390, window.innerWidth - 24) - 8)),
    bottom: Math.min(position.bottom, Math.max(8, window.innerHeight - panelHeight - 88)),
  } : position;

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, busy, error, open]);

  useEffect(() => {
    if (open) composerRef.current?.focus({ preventScroll: true });
  }, [open]);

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
