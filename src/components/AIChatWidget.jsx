import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, Sparkles, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { api } from "../lib/api";
import BrandIcon from "./BrandIcon";
import "./AIChatWidget.css";

const greeting = "Chào bạn! Mình có thể gợi ý sân, giải thích cách đặt lịch hoặc giúp bạn tìm người chơi cùng.";

export default function AIChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([{ role: "assistant", content: greeting }]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);
  const location = useLocation();

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, error, open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function sendMessage(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    const history = [...messages, { role: "user", content: message }];
    setMessages(history);
    setDraft("");
    setBusy(true);
    setError("");
    try {
      const courtMatch = location.pathname.match(/^\/courts\/([a-f\d]{24})$/i);
      const data = await api("/assistant/chat", {
        method: "POST",
        body: {
          message,
          history: messages.slice(-8),
          courtId: courtMatch?.[1],
        },
      });
      setMessages((current) => [...current, { role: "assistant", content: data.reply }]);
    } catch (sendError) {
      setError(sendError.message || "Chưa gửi được tin nhắn. Bạn thử lại nhé.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ai-chat-widget">
      {open && (
        <section id="ai-chat-panel" className="ai-chat-panel" aria-label="Trợ lý Mân Đàn.FC" aria-live="polite">
          <header className="ai-chat-header">
            <BrandIcon />
            <div className="ai-chat-heading">
              <strong>Trợ lý Mân Đàn</strong>
              <span>Gợi ý sân và cuộc chơi</span>
            </div>
            <button className="ai-chat-close" type="button" onClick={() => setOpen(false)} aria-label="Đóng chatbot">
              <X size={19} />
            </button>
          </header>

          <div className="ai-chat-messages" role="log" aria-label="Tin nhắn chatbot">
            {messages.map((item, index) => (
              <div className={`ai-chat-message ${item.role === "user" ? "is-user" : "is-assistant"}`} key={`${item.role}-${index}`}>
                {item.role === "assistant" && <span className="ai-chat-message-icon"><Sparkles size={14} /></span>}
                <p>{item.content}</p>
              </div>
            ))}
            {busy && <div className="ai-chat-thinking"><span /><span /><span /><span className="sr-only">Trợ lý đang trả lời</span></div>}
            <div ref={endRef} />
          </div>

          {error && <p className="ai-chat-error" role="alert">{error}</p>}
          <p className="ai-chat-disclosure">Tin nhắn được gửi tới OpenAI để tạo câu trả lời. Đừng gửi mật khẩu, OTP hoặc thông tin thanh toán.</p>
          <form className="ai-chat-composer" onSubmit={sendMessage}>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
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
        className={`ai-chat-launcher ${open ? "is-open" : ""}`}
        type="button"
        aria-label={open ? "Đóng trợ lý Mân Đàn" : "Mở trợ lý Mân Đàn"}
        aria-expanded={open}
        aria-controls="ai-chat-panel"
        onClick={() => setOpen((value) => !value)}
      >
        <BrandIcon />
        {!open && <span className="ai-chat-launcher-label"><MessageCircle size={14} /> Hỗ trợ</span>}
      </button>
    </div>
  );
}
