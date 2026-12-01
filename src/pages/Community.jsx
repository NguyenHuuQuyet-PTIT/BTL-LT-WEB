import { useCallback, useEffect, useState } from "react";
import { CalendarDays, MapPin, MessageCircle, Plus, UsersRound } from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { today } from "../lib/format";
import { ErrorNotice } from "../components/Common";
import "../social.css";

const sports = ["Cầu lông", "Bóng đá", "Tennis", "Pickleball", "Bóng rổ"];
const skillLabels = { any: "Mọi trình độ", beginner: "Mới chơi", intermediate: "Trung bình", advanced: "Nâng cao" };
const idOf = (value) => String(value?._id || value || "");

export default function Community() {
  const { user } = useAuth();
  const [matches, setMatches] = useState([]);
  const [sportFilter, setSportFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState(null);
  const [reply, setReply] = useState("");
  const [form, setForm] = useState({ title: "", sport: sports[0], city: "", playDate: today(), startTime: "18:00", endTime: "20:00", skillLevel: "any", maxPlayers: "4", description: "" });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams();
      if (sportFilter) query.set("sport", sportFilter);
      if (cityFilter.trim()) query.set("city", cityFilter.trim());
      const data = await api("/community/matches?" + query.toString());
      setMatches(data.matches || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [sportFilter, cityFilter]);

  useEffect(() => { loadMatches(); }, [loadMatches]);

  async function openDetail(id) {
    setSelectedId(id);
    setFormError("");
    try {
      const data = await api("/community/matches/" + id);
      setDetail(data.match);
    } catch (err) {
      setFormError(err.message);
    }
  }

  async function createMatch(event) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      const data = await api("/community/matches", { method: "POST", body: { ...form, maxPlayers: Number(form.maxPlayers) } });
      setDetail(data.match);
      setSelectedId(data.match._id);
      setForm((current) => ({ ...current, title: "", city: "", description: "" }));
      await loadMatches();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function isMember(match) {
    return (match?.players || []).some((player) => idOf(player) === idOf(user?.id));
  }

  async function joinMatch(match) {
    setFormError("");
    try {
      const data = await api("/community/matches/" + match._id + "/join", { method: isMember(match) ? "DELETE" : "POST" });
      setDetail(data.match);
      await loadMatches();
    } catch (err) {
      setFormError(err.message);
      await openDetail(match._id);
      await loadMatches();
    }
  }

  async function submitReply(event) {
    event.preventDefault();
    if (!detail || !reply.trim()) return;
    setBusy(true);
    setFormError("");
    try {
      const data = await api("/community/matches/" + detail._id + "/replies", { method: "POST", body: { body: reply.trim() } });
      setDetail(data.match);
      setReply("");
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function closeMatch() {
    if (!detail) return;
    try {
      await api("/community/matches/" + detail._id + "/close", { method: "POST", body: {} });
      setDetail((current) => current ? { ...current, status: "cancelled" } : current);
      await loadMatches();
    } catch (err) {
      setFormError(err.message);
    }
  }

  const activeDetail = detail && detail._id === selectedId ? detail : null;

  return (
    <div className="container page-space page-enter social-page">
      <div className="social-page-heading">
        <div><span className="social-eyebrow">CỘNG ĐỒNG MÂN ĐÀN</span><h1>Tìm đồng đội</h1><p>Tạo trận, rủ thêm người chơi và trao đổi ngay dưới bài đăng.</p></div>
        <span className="social-heading-icon"><UsersRound size={25} /></span>
      </div>

      {formError && <ErrorNotice message={formError} />}

      <div className="community-layout">
        <section className="community-feed">
          <div className="social-panel community-create">
            <div className="social-panel-heading"><div><h2><Plus size={18} /> Tạo trận tìm người chơi</h2><p>Người tạo trận được tự động tham gia.</p></div></div>
            <form className="social-form-grid" onSubmit={createMatch}>
              <label className="field social-span-2"><span>Tên bài tìm người</span><input required minLength={4} maxLength={100} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Ví dụ: Đánh cầu lông tối thứ bảy" /></label>
              <label className="field"><span>Môn thể thao</span><select value={form.sport} onChange={(event) => setForm({ ...form, sport: event.target.value })}>{sports.map((sport) => <option key={sport}>{sport}</option>)}</select></label>
              <label className="field"><span>Khu vực</span><input required maxLength={80} value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} placeholder="Quận hoặc thành phố" /></label>
              <label className="field"><span>Ngày chơi</span><input required type="date" min={today()} value={form.playDate} onChange={(event) => setForm({ ...form, playDate: event.target.value })} /></label>
              <div className="social-time-fields">
                <label className="field"><span>Bắt đầu</span><input required type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} /></label>
                <label className="field"><span>Kết thúc</span><input required type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} /></label>
              </div>
              <label className="field"><span>Trình độ</span><select value={form.skillLevel} onChange={(event) => setForm({ ...form, skillLevel: event.target.value })}>{Object.entries(skillLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
              <label className="field"><span>Tổng số người</span><input required type="number" min="2" max="20" value={form.maxPlayers} onChange={(event) => setForm({ ...form, maxPlayers: event.target.value })} /></label>
              <label className="field social-span-2"><span>Lời nhắn</span><textarea maxLength={800} rows={2} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Mức phí dự kiến, yêu cầu hoặc ghi chú khác" /></label>
              <div className="social-span-2 social-form-actions"><button className="button button-primary" disabled={busy}>{busy ? "Đang đăng..." : "Đăng bài tìm người"}</button></div>
            </form>
          </div>

          <div className="social-filter-row">
            <label className="field"><span>Môn</span><select value={sportFilter} onChange={(event) => setSportFilter(event.target.value)}><option value="">Tất cả môn</option>{sports.map((sport) => <option key={sport}>{sport}</option>)}</select></label>
            <label className="field"><span>Khu vực</span><input value={cityFilter} onChange={(event) => setCityFilter(event.target.value)} onKeyDown={(event) => event.key === "Enter" && loadMatches()} placeholder="Lọc khu vực" /></label>
            <button type="button" className="button button-secondary" onClick={loadMatches}>Lọc bài</button>
          </div>

          {loading ? <div className="social-panel social-empty">Đang tải bài tìm người…</div> : error ? <ErrorNotice message={error} /> : matches.length === 0 ? (
            <div className="social-panel social-empty"><UsersRound size={26} /><h3>Chưa có trận nào đang tìm người</h3><p>Hãy tạo bài đầu tiên để rủ mọi người cùng chơi.</p></div>
          ) : (
            <div className="community-post-list">
              {matches.map((match) => {
                const joined = isMember(match);
                return (
                  <article className={"social-panel match-card " + (selectedId === match._id ? "is-selected" : "")} key={match._id}>
                    <button type="button" className="match-card-main" onClick={() => openDetail(match._id)}>
                      <div className="match-card-top"><span className="social-chip">{match.sport}</span><span className={"social-status " + (match.status === "full" ? "is-full" : "")}>{match.status === "full" ? "Đủ người" : "Đang tìm người"}</span></div>
                      <h3>{match.title}</h3>
                      <p className="match-meta"><MapPin size={15} /> {match.city} <span>·</span> <CalendarDays size={15} /> {match.playDate} · {match.startTime}–{match.endTime}</p>
                      <p className="match-meta"><UsersRound size={15} /> {match.playerCount}/{match.maxPlayers} người <span>·</span> {skillLabels[match.skillLevel] || skillLabels.any}</p>
                      <span className="match-card-owner">Tạo bởi {match.creator?.name || "Người chơi"}</span>
                    </button>
                    <div className="match-card-actions">
                      <button type="button" className="social-text-button" onClick={() => openDetail(match._id)}><MessageCircle size={16} /> Trao đổi</button>
                      {joined ? <span className="social-joined">Bạn đã tham gia</span> : <button type="button" className="button button-primary" disabled={match.status !== "open"} onClick={() => joinMatch(match)}>Tham gia</button>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="community-detail">
          {!activeDetail ? (
            <div className="social-panel social-detail-placeholder"><MessageCircle size={26} /><h2>Góc trao đổi trận</h2><p>Chọn một bài đăng để xem người tham gia và trò chuyện.</p></div>
          ) : (
            <section className="social-panel match-detail">
              <div className="social-panel-heading"><div><span className="social-eyebrow">{activeDetail.sport} · {activeDetail.city}</span><h2>{activeDetail.title}</h2></div><button type="button" className="social-text-button" onClick={() => { setSelectedId(""); setDetail(null); }}>Đóng</button></div>
              <p className="match-detail-info"><CalendarDays size={16} /> {activeDetail.playDate} · {activeDetail.startTime}–{activeDetail.endTime}</p>
              <p>{activeDetail.description || "Người tạo chưa thêm ghi chú."}</p>
              <div className="match-player-list"><strong>Người tham gia ({activeDetail.players?.length || 0}/{activeDetail.maxPlayers})</strong><div>{(activeDetail.players || []).map((player) => <span className="social-avatar" key={idOf(player)} title={player.name}>{player.name?.slice(0, 1).toUpperCase()}</span>)}</div></div>
              <div className="match-detail-actions">
                {activeDetail.status !== "cancelled" && (isMember(activeDetail) && idOf(activeDetail.creator) !== idOf(user?.id) ? <button type="button" className="button button-secondary" onClick={() => joinMatch(activeDetail)}>Rời trận</button> : <button type="button" className="button button-primary" disabled={activeDetail.status === "full" || isMember(activeDetail)} onClick={() => joinMatch(activeDetail)}>{activeDetail.status === "full" ? "Đã đủ người" : isMember(activeDetail) ? "Đã tham gia" : "Tham gia trận"}</button>)}
                {idOf(activeDetail.creator) === idOf(user?.id) && activeDetail.status !== "cancelled" && <button type="button" className="button button-secondary" onClick={closeMatch}>Đóng bài</button>}
              </div>
              <div className="match-replies"><h3>Trao đổi</h3><div className="match-reply-list">{(activeDetail.replies || []).map((item) => <div className="match-reply" key={item._id}><strong>{item.user?.name || "Người chơi"}</strong><p>{item.body}</p></div>)}{!activeDetail.replies?.length && <p className="social-muted">Chưa có trao đổi. Hãy gửi lời chào đầu tiên.</p>}</div>
                <form className="match-reply-form" onSubmit={submitReply}><input value={reply} onChange={(event) => setReply(event.target.value)} maxLength={500} placeholder="Viết bình luận…" /><button className="button button-primary" disabled={busy || !reply.trim()}>Gửi</button></form>
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
