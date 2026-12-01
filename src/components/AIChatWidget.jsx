import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, Sparkles, X } from "lucide-react";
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
  const logRef = useRef(null);
  const composerRef = useRef(null);
  const launcherRef = useRef(null);
  const courtMatch = useMatch("/courts/:id");
  const transcript = [greeting, ...messages];
  if (busy) transcript.push({ role: "user", content: draft.trim() });

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, busy, error, open]);

  useEffect(() => {
    if (open) composerRef.current?.focus({ preventScroll: true });
  }, [open]);

  function closeChat() {
    setOpen(false);
    launcherRef.current?.focus({ preventScroll: true });
  }

  async function sendMessage(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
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
      setMessages((current) => [...current, { role: "user", content: message }, { role: "assistant", content: reply }]);
      setDraft("");
    } catch (sendError) {
      setError(sendError.message || "Chưa gửi được tin nhắn. Bạn thử lại nhé.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ai-chat-widget">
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
          <p className="ai-chat-disclosure">Tin nhắn được gửi tới OpenAI để tạo câu trả lời. Đừng gửi mật khẩu, OTP hoặc thông tin thanh toán.</p>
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
              readOnly={busy}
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
        onClick={() => open ? closeChat() : setOpen(true)}
      >
        <BrandIcon />
        {!open && <span className="ai-chat-launcher-label"><MessageCircle size={14} /> Hỗ trợ</span>}
      </button>
    </div>
  );
}
