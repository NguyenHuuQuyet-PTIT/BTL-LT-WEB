import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, CircleDollarSign, MessageCircle, Plus, Send, UsersRound } from "lucide-react";
import { useAuth } from "../AuthContext";
import { api } from "../lib/api";
import { money } from "../lib/format";
import { ErrorNotice } from "../components/Common";
import "../social.css";

const idOf = (value) => String(value?._id || value || "");

export default function Teams() {
  const { user } = useAuth();
  const [teams, setTeams] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState(null);
  const [newName, setNewName] = useState("");
  const [drafts, setDrafts] = useState({});
  const [invitationNotices, setInvitationNotices] = useState({});
  const [teamActionErrors, setTeamActionErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const activeIdRef = useRef("");
  const pendingDetailRef = useRef(null);
  const listSequenceRef = useRef(0);
  const actionRef = useRef(false);
  const mountedRef = useRef(true);

  const selectTeam = useCallback((value) => {
    const nextId = idOf(value);
    if (activeIdRef.current === nextId) { setError(""); return; }
    activeIdRef.current = nextId;
    pendingDetailRef.current?.controller.abort();
    pendingDetailRef.current = null;
    setActiveId(nextId);
    setDetail(null);
    setDetailError(null);
    setError("");
  }, []);

  function updateDraft(teamId, changes) {
    if (!mountedRef.current) return;
    setDrafts((current) => ({ ...current, [teamId]: { ...current[teamId], ...changes } }));
  }

  function clearSubmittedDraft(teamId, submitted) {
    if (!mountedRef.current) return;
    setDrafts((current) => {
      const draft = current[teamId] || {};
      if (Object.entries(submitted).some(([key, value]) => draft[key] !== value)) return current;
      return { ...current, [teamId]: { ...draft, ...Object.fromEntries(Object.keys(submitted).map((key) => [key, ""])) } };
    });
  }

  function beginAction(teamId = "") {
    if (actionRef.current) return false;
    actionRef.current = true;
    setBusy(true);
    setError("");
    if (teamId) setTeamActionErrors((current) => ({ ...current, [teamId]: "" }));
    return true;
  }

  function recordTeamError(teamId, message) {
    if (mountedRef.current) setTeamActionErrors((current) => ({ ...current, [teamId]: message }));
  }

  function endAction() {
    actionRef.current = false;
    if (mountedRef.current) setBusy(false);
  }

  function selectedTeamId() {
    const teamId = activeIdRef.current;
    return teamId && detail?.teamId === teamId && idOf(detail.data?.team) === teamId ? teamId : "";
  }

  const loadTeams = useCallback(async () => {
    const sequence = ++listSequenceRef.current;
    try {
      const [data, invites] = await Promise.all([api("/community/teams"), api("/community/teams/invitations")]);
      if (!mountedRef.current || sequence !== listSequenceRef.current) return;
      setTeams(data.teams || []);
      setInvitations(invites.invitations || []);
      if (!activeIdRef.current && data.teams?.[0]?._id) selectTeam(data.teams[0]._id);
    } catch (err) {
      if (mountedRef.current && sequence === listSequenceRef.current) setError(err.message);
    }
  }, [selectTeam]);

  const loadActiveTeam = useCallback(async (teamId, { force = false } = {}) => {
    if (!teamId || activeIdRef.current !== teamId || !mountedRef.current) return;
    const pending = pendingDetailRef.current;
    if (pending?.teamId === teamId && !force) return;
    pending?.controller.abort();
    const current = { teamId, controller: new AbortController() };
    pendingDetailRef.current = current;
    setDetailError((previous) => previous?.teamId === teamId ? null : previous);
    try {
      const data = await api("/community/teams/" + teamId, { signal: current.controller.signal });
      if (!mountedRef.current || activeIdRef.current !== teamId || pendingDetailRef.current !== current || current.controller.signal.aborted) return;
      if (idOf(data?.team) !== teamId) throw new Error("Không tải được đúng nhóm. Vui lòng thử lại.");
      setDetail({ teamId, data });
    } catch (err) {
      if (mountedRef.current && activeIdRef.current === teamId && pendingDetailRef.current === current && !current.controller.signal.aborted)
        setDetailError({ teamId, message: err.message });
    } finally {
      if (pendingDetailRef.current === current) pendingDetailRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      listSequenceRef.current += 1;
      pendingDetailRef.current?.controller.abort();
      pendingDetailRef.current = null;
    };
  }, []);

  useEffect(() => {
    loadTeams();
    const timer = setInterval(loadTeams, 15000);
    return () => clearInterval(timer);
  }, [loadTeams]);

  useEffect(() => {
    if (!activeId) return undefined;
    loadActiveTeam(activeId, { force: true });
    const timer = setInterval(() => loadActiveTeam(activeId), 12000);
    return () => {
      clearInterval(timer);
      if (pendingDetailRef.current?.teamId === activeId) {
        pendingDetailRef.current.controller.abort();
        pendingDetailRef.current = null;
      }
    };
  }, [activeId, loadActiveTeam]);

  async function createTeam(event) {
    event.preventDefault();
    if (!newName.trim() || !beginAction()) return;
    try {
      const data = await api("/community/teams", { method: "POST", body: { name: newName.trim() } });
      if (!mountedRef.current) return;
      setNewName("");
      selectTeam(data.team._id);
      await loadTeams();
    } catch (err) {
      if (mountedRef.current) setError(err.message);
    } finally {
      endAction();
    }
  }

  async function sendInvitation(event) {
    event.preventDefault();
    const teamId = selectedTeamId();
    if (!teamId || !searchQuery.trim() || !beginAction(teamId)) return;
    try {
      const data = await api(`/community/teams/${teamId}/invitations`, { method: "POST", body: { identity: searchQuery.trim() } });
      clearSubmittedDraft(teamId, { searchQuery });
      if (mountedRef.current) setInvitationNotices((current) => ({ ...current, [teamId]: data.message }));
    } catch (err) {
      recordTeamError(teamId, err.message);
    } finally {
      endAction();
    }
  }

  async function respondToInvitation(teamId, action) {
    if (!beginAction()) return;
    const previousTeamId = activeIdRef.current;
    try {
      await api(`/community/teams/invitations/${teamId}/${action}`, { method: "POST", body: {} });
      if (!mountedRef.current) return;
      if (action === "accept" && activeIdRef.current === previousTeamId) selectTeam(teamId);
      await loadTeams();
    } catch (err) {
      if (mountedRef.current) setError(err.message);
    } finally {
      endAction();
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    const teamId = selectedTeamId();
    if (!teamId || !message.trim() || !beginAction(teamId)) return;
    try {
      await api("/community/teams/" + teamId + "/messages", { method: "POST", body: { body: message.trim() } });
      clearSubmittedDraft(teamId, { message });
      if (activeIdRef.current === teamId) await loadActiveTeam(teamId, { force: true });
    } catch (err) {
      recordTeamError(teamId, err.message);
    } finally {
      endAction();
    }
  }

  async function createExpense(event) {
    event.preventDefault();
    const teamId = selectedTeamId();
    const amount = Number(expenseAmount);
    if (!teamId) return;
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000000) {
      recordTeamError(teamId, "Nhập số tiền nguyên từ 1 đến 1.000.000.000 đồng.");
      return;
    }
    if (!beginAction(teamId)) return;
    try {
      await api("/community/teams/" + teamId + "/expenses", {
        method: "POST",
        body: { title: expenseTitle.trim(), amount },
      });
      clearSubmittedDraft(teamId, { expenseTitle, expenseAmount });
      if (activeIdRef.current === teamId) await loadActiveTeam(teamId, { force: true });
    } catch (err) {
      recordTeamError(teamId, err.message);
    } finally {
      endAction();
    }
  }

  async function reportShare(expenseId) {
    const teamId = selectedTeamId();
    if (!teamId || !beginAction(teamId)) return;
    try {
      await api("/community/teams/" + teamId + "/expenses/" + expenseId + "/report", { method: "PATCH", body: {} });
      if (activeIdRef.current === teamId) await loadActiveTeam(teamId, { force: true });
    } catch (err) {
      recordTeamError(teamId, err.message);
    } finally { endAction(); }
  }

  async function confirmShare(expenseId, memberId) {
    const teamId = selectedTeamId();
    if (!teamId || !beginAction(teamId)) return;
    try {
      await api("/community/teams/" + teamId + "/expenses/" + expenseId + "/confirm", { method: "PATCH", body: { userId: memberId } });
      if (activeIdRef.current === teamId) await loadActiveTeam(teamId, { force: true });
    } catch (err) {
      recordTeamError(teamId, err.message);
    } finally { endAction(); }
  }

  const currentDetail = detail?.teamId === activeId ? detail.data : null;
  const currentDetailError = detailError?.teamId === activeId ? detailError.message : "";
  const activeTeam = currentDetail?.team;
  const messages = currentDetail?.messages || [];
  const expenses = currentDetail?.expenses || [];
  const { searchQuery = "", message = "", expenseTitle = "", expenseAmount = "" } = drafts[activeId] || {};
  const invitationNotice = invitationNotices[activeId] || "";
  const isCreator = idOf(activeTeam?.createdBy) === idOf(user?.id);

  return (
    <div className="container page-space page-enter social-page team-page">
      <div className="social-page-heading">
        <div><span className="social-eyebrow">TÀI KHOẢN KHÁCH · ĐỘI NHÓM</span><h1>Đội nhóm của bạn</h1><p>Tập hợp bạn chơi, trò chuyện và chia chi phí minh bạch.</p></div>
        <span className="social-heading-icon"><UsersRound size={25} /></span>
      </div>
      {error && <ErrorNotice message={error} />}
      {teamActionErrors[activeId] && <ErrorNotice message={teamActionErrors[activeId]} />}
      {currentDetailError && activeTeam && <ErrorNotice message={currentDetailError} onRetry={() => loadActiveTeam(activeId, { force: true })} />}
      <div className="team-layout">
        <aside className="team-sidebar">
          <section className="social-panel team-create">
            <h2><Plus size={18} /> Tạo đội nhóm</h2>
            <form onSubmit={createTeam}><label className="field"><span>Tên nhóm</span><input required minLength={2} maxLength={70} value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Ví dụ: Cầu lông thứ bảy" /></label><button className="button button-primary button-wide" disabled={busy}>Tạo nhóm</button></form>
          </section>
          {invitations.length > 0 && <section className="social-panel team-create"><h2><Bell size={18} /> Lời mời vào nhóm</h2>{invitations.map((invite) => <div key={invite._id}><p><strong>{invite.name}</strong> · {invite.createdBy?.name || "Người tạo nhóm"}</p><p>Chấp nhận để tham gia và xem nội dung nhóm.</p><button className="button button-primary" type="button" disabled={busy} onClick={() => respondToInvitation(invite._id, "accept")}>Chấp nhận</button>{" "}<button className="button button-secondary" type="button" disabled={busy} onClick={() => respondToInvitation(invite._id, "decline")}>Từ chối</button></div>)}</section>}
          <section className="team-list">
            <h2>Nhóm của tôi <span>{teams.length}</span></h2>
            {!teams.length && <div className="social-panel social-muted">Bạn chưa có nhóm nào.</div>}
            {teams.map((team) => <button type="button" className={"team-list-item " + (activeId === team._id ? "is-active" : "")} key={team._id} onClick={() => selectTeam(team._id)}>
              <span className="team-list-avatar"><UsersRound size={18} /></span><span className="team-list-copy"><strong>{team.name}</strong><small>{team.members?.length || 0} thành viên</small></span>
              {team.unreadCount > 0 && <span className="team-unread" aria-label={team.unreadCount + " thông báo chưa đọc"}>{team.unreadCount}</span>}
            </button>)}
          </section>
        </aside>

        {!activeTeam ? activeId && currentDetailError ? (
          <div className="social-panel team-empty"><h2>Chưa tải được nhóm</h2><ErrorNotice message={currentDetailError} onRetry={() => loadActiveTeam(activeId, { force: true })} /></div>
        ) : activeId ? (
          <div className="social-panel team-empty" role="status"><MessageCircle size={28} /><h2>Đang tải thông tin nhóm…</h2></div>
        ) : (
          <div className="social-panel team-empty"><MessageCircle size={28} /><h2>Mở cuộc trò chuyện nhóm</h2><p>Tạo nhóm mới hoặc chọn một nhóm ở danh sách để bắt đầu.</p></div>
        ) : (
          <section className="social-panel team-workspace">
            <header className="team-header"><div><span className="social-eyebrow">NHÓM RIÊNG TƯ</span><h2>{activeTeam.name}</h2><p>{activeTeam.members?.length || 0} thành viên · tin nhắn tự cập nhật mỗi 12 giây</p></div><span className="team-header-icon"><Bell size={18} /></span></header>
            <div className="team-members"><strong>Thành viên</strong><div className="team-member-chips">{(activeTeam.members || []).map((member) => <span className="team-member-chip" key={idOf(member)}><span className="social-avatar">{member.name?.slice(0, 1).toUpperCase()}</span>{member.name}{idOf(member) === idOf(activeTeam.createdBy) && <small>tạo nhóm</small>}</span>)}</div>
              {isCreator && <form className="team-add-member" onSubmit={sendInvitation}><label className="field"><span>Mời người chơi bằng email hoặc số điện thoại</span><div className="inline-input"><input required value={searchQuery} onChange={(event) => { updateDraft(activeId, { searchQuery: event.target.value }); setInvitationNotices((current) => ({ ...current, [activeId]: "" })); }} maxLength={254} placeholder="email@example.com hoặc số điện thoại" /><button className="button button-secondary" disabled={busy}>Gửi lời mời</button></div></label>{invitationNotice && <p role="status">{invitationNotice}</p>}</form>}
            </div>

            <div className="team-columns">
              <section className="team-chat">
                <div className="team-section-title"><h3><MessageCircle size={17} /> Trò chuyện & thông báo</h3><small>Nhóm tự cập nhật</small></div>
                <div className="team-message-list">
                  {messages.map((item) => <article className={"team-message " + (item.kind === "notice" ? "is-notice" : idOf(item.sender) === idOf(user?.id) ? "is-own" : "")} key={item._id}>
                    {item.kind === "notice" ? <><Bell size={14} /><p>{item.body}</p></> : <><strong>{item.sender?.name || "Bạn"}</strong><p>{item.body}</p><time>{new Date(item.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</time></>}
                  </article>)}
                  {!messages.length && <p className="social-muted">Chưa có tin nhắn trong nhóm.</p>}
                </div>
                <form className="team-message-form" onSubmit={sendMessage}><input value={message} onChange={(event) => updateDraft(activeId, { message: event.target.value })} maxLength={500} placeholder="Viết tin nhắn cho nhóm…" /><button type="submit" className="button button-primary" disabled={busy || !message.trim()} aria-label="Gửi tin nhắn"><Send size={17} /></button></form>
              </section>

              <aside className="team-expenses">
                <div className="team-section-title"><h3><CircleDollarSign size={18} /> Chia chi phí</h3></div>
                <form className="team-expense-form" onSubmit={createExpense}><label className="field"><span>Khoản chi</span><input required minLength={2} maxLength={100} value={expenseTitle} onChange={(event) => updateDraft(activeId, { expenseTitle: event.target.value })} placeholder="Thuê sân, cầu, nước…" /></label><label className="field"><span>Tổng tiền (đ)</span><input required type="number" min="1" max="1000000000" step="1" value={expenseAmount} onChange={(event) => updateDraft(activeId, { expenseAmount: event.target.value })} placeholder="Ví dụ: 240000" /></label><button className="button button-primary button-wide" disabled={busy}>Chia đều cho {activeTeam.members?.length || 1} người</button></form>
                <p className="team-expense-note">Đây là bảng theo dõi chia tiền thủ công, không tự chuyển tiền. Thành viên tự báo đã chuyển; người tạo nhóm xác nhận.</p>
                <div className="team-expense-list">{expenses.map((expense) => <article className="team-expense-card" key={expense._id}><div className="team-expense-heading"><div><strong>{expense.title}</strong><small>Tạo bởi {expense.createdBy?.name || "thành viên"}</small></div><b>{money(expense.amount)}</b></div><div className="team-share-list">{expense.shares.map((share) => {
                  const mine = idOf(share.member) === idOf(user?.id);
                  return <div className="team-share-row" key={idOf(share.member)}><span>{share.member?.name || "Thành viên"}</span><strong>{money(share.amount)}</strong><span className={"team-share-status status-" + share.status}>{share.status === "confirmed" ? "Đã xác nhận" : share.status === "reported" ? "Đã báo chuyển" : "Chưa báo"}</span>{mine && share.status === "unpaid" && <button type="button" className="social-text-button" disabled={busy} onClick={() => reportShare(expense._id)}>Tôi đã chuyển</button>}{isCreator && share.status === "reported" && <button type="button" className="social-text-button" disabled={busy} onClick={() => confirmShare(expense._id, idOf(share.member))}><Check size={14} /> Xác nhận</button>}</div>;
                })}</div></article>)}
                  {!expenses.length && <p className="social-muted">Chưa có khoản chi nào được tạo.</p>}
                </div>
              </aside>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
