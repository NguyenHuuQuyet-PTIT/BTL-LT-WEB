import { useEffect, useId, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Flag, Plus, Trophy, UsersRound } from "lucide-react";
import { ConfirmDialog, ErrorNotice } from "../components/Common";
import { matchTeam, TournamentBracket, TournamentCatalog, TournamentFacts, TournamentHero, TournamentPageHeading, TournamentStatus, TournamentTree } from "../components/TournamentView";
import { api } from "../lib/api";
import { time, today } from "../lib/format";
import { footballPositions } from "../../shared/tournament-roster";

const endpoint = "/tournaments/manage";

function useManagementData(path) {
  const { pathname } = useLocation();
  const [state, setState] = useState(null);
  const [reload, setReload] = useState(0);
  const key = `${pathname}:${path}:${reload}`;
  useEffect(() => {
    let active = true;
    api(path).then((data) => { if (active) setState({ key, data }); })
      .catch((error) => { if (active) setState({ key, error: error.message }); });
    return () => { active = false; };
  }, [key, path]);
  return { ...(state?.key === key ? state : {}), retry: () => setReload((count) => count + 1) };
}

function CreateTournament({ courts, base, existing, onCompleted }) {
  const navigate = useNavigate();
  const [courtId, setCourtId] = useState(courts[0]._id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sport = courts.find((court) => court._id === courtId)?.sport;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const { tournament } = await api(existing ? `${endpoint}/${existing._id}/complete` : endpoint, { method: "POST", body: {
        ...data, maxTeams: Number(data.maxTeams), teamSize: Number(data.teamSize), penaltyShootout: data.penaltyShootout === "on",
      } });
      if (existing) onCompleted();
      else navigate(`${base}/${tournament._id}`, { replace: true });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <section className="panel tournament-section" aria-label={existing ? "Hoàn thiện thông tin giải" : undefined} aria-labelledby={existing ? undefined : "tournament-create-heading"}>
    <form className="form-stack tournament-form" onSubmit={submit}>
      <label className="field"><span>Tên giải</span><input name="name" required maxLength={100} defaultValue={existing?.name || ""} /></label>
      <label className="field"><span>Địa điểm thi đấu</span><select name="courtId" value={courtId} onChange={(event) => setCourtId(event.target.value)}>
        {courts.map((court) => <option key={court._id} value={court._id}>{court.name} · {court.sport}</option>)}
      </select></label>
      <label className="field"><span>Ngày bắt đầu giải</span><input type="date" name="startDate" required min={today()} /></label>
      <label className="field"><span>Hạn đăng ký</span><input type="date" name="registrationDeadline" required min={today()} /></label>
      <label className="field"><span>Số đội tối đa</span><select name="maxTeams" defaultValue="8">
        {[2, 4, 8, 16, 32].map((count) => <option key={count} value={count}>{count} đội</option>)}
      </select></label>
      <label className="field"><span>Số người thi đấu mỗi đội</span><input key={sport} name="teamSize" type="number" min={1} max={25} required
        defaultValue={sport === "Bóng đá" ? 5 : sport === "Bóng rổ" ? 5 : 2} /></label>
      <label className="field tournament-wide"><span>Điều lệ loại trực tiếp</span><textarea name="rules" required rows={4} maxLength={4000} /></label>
      {sport === "Bóng đá" && <label className="tournament-check tournament-wide"><input type="checkbox" name="penaltyShootout" defaultChecked /> Đá luân lưu khi hòa</label>}
      {error && <div className="tournament-wide"><ErrorNotice message={error} /></div>}
      <div className="tournament-wide"><button className="button button-primary" disabled={busy}>{existing ? "Lưu và mở đăng ký" : "Đăng giải đấu"}</button></div>
    </form>
  </section>;
}

export function ManageTournamentList({ admin = false }) {
  const base = `/${admin ? "admin" : "owner"}/tournaments`;
  const { state } = useLocation();
  const { data, error, retry } = useManagementData(endpoint);
  const [filter, setFilter] = useState("all");
  const [sport, setSport] = useState("all");
  const hasActiveCourt = data?.courts.some((court) => court.active);
  const tournaments = data?.tournaments || [];
  const visible = tournaments.filter((item) => (sport === "all" || item.sport === sport) && (filter === "all" || (filter === "waiting" ? item.isDemo : !item.isDemo && item.status === filter)));
  const filters = [["all", "Tất cả trạng thái"], ["waiting", "Chưa mở đăng ký"], ["registration", "Đang đăng ký"], ["drafting", "Xếp lịch"], ["scheduled", "Đã công bố"], ["completed", "Đã kết thúc"]];
  const sports = ["Cầu lông", "Bóng đá", "Tennis", "Pickleball", "Bóng rổ"];
  return <div className="tournament-page tournament-manager-list">
    <TournamentHero management>{hasActiveCourt && <Link className="tournament-hero-link" to={`${base}/new`}><Plus size={16} /> Mở giải mới</Link>}</TournamentHero>
    {state?.tournamentNotice && <p className="notice notice-success" role="status">{state.tournamentNotice}</p>}
    {error ? <ErrorNotice message={error} onRetry={retry} /> : !data ? <p role="status">Đang tải giải đấu…</p> : <>
      {!hasActiveCourt && <p className="notice">Cần có sân đang hoạt động để mở giải.</p>}
      <div className="tournament-overview-stats" aria-label="Tổng quan giải đấu">
        <div><span className="tournament-stat-icon"><Trophy size={19} /></span><span><small>Tổng số giải</small><strong>{tournaments.length}</strong></span></div>
        <div><span className="tournament-stat-icon is-blue"><Flag size={19} /></span><span><small>Đang đăng ký</small><strong>{tournaments.filter((item) => !item.isDemo && item.status === "registration").length}</strong></span></div>
        <div><span className="tournament-stat-icon is-green"><UsersRound size={19} /></span><span><small>Đội đã duyệt</small><strong>{tournaments.reduce((sum, item) => sum + (Number(item.approvedCount) || 0), 0)}</strong></span></div>
      </div>
      <div className="tournament-list-heading"><div><h2>Danh sách giải đấu</h2><p>{admin ? "Các giải đấu trên toàn hệ thống." : "Các giải đấu tại sân bạn quản lý."}</p></div><span className="tournament-list-count">{visible.length} giải</span></div>
      {tournaments.length > 0 && <div className="tournament-filter-bar"><div className="tournament-filter" role="group" aria-label="Lọc theo môn thể thao">
        {[["all", "Tất cả"], ...sports.map((item) => [item, item])].map(([value, label]) => <button type="button" key={value} aria-pressed={sport === value} onClick={() => setSport(value)}>{label}</button>)}
      </div><label className="tournament-status-filter"><span>Trạng thái</span><select aria-label="Trạng thái giải đấu" value={filter} onChange={(event) => setFilter(event.target.value)}>{filters.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label></div>}
      {visible.length || !tournaments.length ? <TournamentCatalog tournaments={visible} base={base} /> :
        <div className="tournament-empty"><span><Trophy size={25} /></span><h2>Chưa có giải phù hợp</h2><p>Hãy thử chọn môn hoặc trạng thái khác.</p><button type="button" onClick={() => { setFilter("all"); setSport("all"); }}>Xem tất cả giải</button></div>}
    </>}
  </div>;
}

export function ManageTournamentCreate({ admin = false }) {
  const base = `/${admin ? "admin" : "owner"}/tournaments`;
  const { data, error, retry } = useManagementData(endpoint);
  const courts = data?.courts.filter((court) => court.active) || [];
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  return <div className="tournament-page">
    <Link className="back-link" to={base}>Tất cả giải đấu</Link>
    <header className="tournament-page-heading"><h1 id="tournament-create-heading">Mở giải đấu</h1></header>
    {error ? <ErrorNotice message={error} onRetry={retry} /> : !data ? <p role="status">Đang tải danh sách sân…</p> :
      courts.length ? <CreateTournament courts={courts} base={base} /> : <p className="notice">Cần có sân đang hoạt động để mở giải.</p>}
  </div>;
}

function ScheduleForm({ match, tournament, court, submit, busy }) {
  const schedule = match.schedule;
  const subCourts = court.subCourts?.length ? court.subCourts : ["Sân 1"];
  const hours = Array.from({ length: (court.closeMinute - court.openMinute) / 30 + 1 }, (_, i) => court.openMinute + i * 30);
  async function save(event) {
    event.preventDefault();
    const { date, subCourt, startMinute, endMinute } = Object.fromEntries(new FormData(event.currentTarget));
    await submit(`/matches/${match.key}/schedule`, "PATCH", { date, subCourt, startMinute: Number(startMinute), endMinute: Number(endMinute) },
      tournament.status === "scheduled" ? "Đã đổi lịch và cập nhật giờ giữ sân." : "Đã lưu giờ trận đấu.");
  }
  return <form className="form-stack tournament-match-form" onSubmit={save}>
    <label className="field"><span>Ngày thi đấu</span><input type="date" name="date" required min={tournament.startDate > today() ? tournament.startDate : today()}
      defaultValue={schedule?.date || tournament.startDate} /></label>
    <label className="field"><span>Sân con</span><select name="subCourt" defaultValue={schedule?.subCourt || subCourts[0]}>
      {subCourts.map((courtName) => <option key={courtName}>{courtName}</option>)}
    </select></label>
    <label className="field"><span>Bắt đầu</span><select name="startMinute" defaultValue={schedule?.startMinute ?? hours[0]}>
      {hours.slice(0, -1).map((hour) => <option key={hour} value={hour}>{time(hour)}</option>)}
    </select></label>
    <label className="field"><span>Kết thúc</span><select name="endMinute" defaultValue={schedule?.endMinute ?? Math.min(court.openMinute + 60, court.closeMinute)}>
      {hours.slice(1).map((hour) => <option key={hour} value={hour}>{time(hour)}</option>)}
    </select></label>
    <button className="button button-secondary tournament-wide" disabled={busy}>{tournament.status === "scheduled" ? "Lưu đổi lịch" : "Lưu giờ trận"}</button>
  </form>;
}

function ResultForm({ match, tournament, submit, busy }) {
  const groupName = useId();
  const [chosenWinner, setChosenWinner] = useState(match.winner || "");
  const [home, setHome] = useState(match.score?.home ?? "");
  const [away, setAway] = useState(match.score?.away ?? "");
  const [pending, setPending] = useState(null);
  const tied = tournament.penaltyShootout && home !== "" && away !== "" && Number(home) === Number(away);
  const homeName = matchTeam(tournament, match, "home");
  const awayName = matchTeam(tournament, match, "away");
  const next = tournament.matches.find(({ homeFrom, awayFrom }) => homeFrom === match.key || awayFrom === match.key);

  function saveResult(body) {
    const draft = tournament.status === "drafting";
    return submit(`/matches/${match.key}/result`, match.winner ? "PATCH" : "POST",
      { ...body, expectedVersion: tournament.__v }, draft ? "Đã lưu kết quả thử." : "Đã lưu kết quả trận.");
  }

  function chooseResult(body, winner) {
    if (next?.winner && winner !== match.winner) {
      setPending({ ...body, resetFollowingResults: true });
      return;
    }
    return saveResult(body);
  }

  function saveScore(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = {
      home: Number(home), away: Number(away),
      ...(tied ? { penaltyHome: Number(data.get("penaltyHome")), penaltyAway: Number(data.get("penaltyAway")) } : {}),
    };
    const homeWins = tied ? body.penaltyHome > body.penaltyAway : body.home > body.away;
    chooseResult(body, homeWins ? match.homeTeam : match.awayTeam);
  }

  return <>
    <fieldset className="tournament-winner-picker" disabled={busy}>
      <legend>{match.winner ? "Đổi đội thắng" : "Chọn đội thắng"}</legend>
      {[[match.homeTeam, homeName], [match.awayTeam, awayName]].map(([id, name]) => (
        <label className="tournament-winner-option" data-selected={chosenWinner === id} key={id}>
          <input type="radio" name={groupName} checked={chosenWinner === id} onChange={() => setChosenWinner(id)} />
          <span>{name}</span>
          {chosenWinner && <small aria-hidden="true">{chosenWinner === id ? "Thắng" : "Thua"}</small>}
        </label>
      ))}
      <button type="button" className="button button-primary" disabled={!chosenWinner || chosenWinner === match.winner}
        onClick={() => chooseResult({ winner: chosenWinner }, chosenWinner)}>Lưu đội thắng</button>
    </fieldset>
    <details className="tournament-match-details">
      <summary>{match.score ? "Sửa tỷ số" : "Nhập tỷ số"}</summary>
      <form className="form-stack tournament-match-form" onSubmit={saveScore}>
        <label className="field"><span>Điểm {homeName}</span><input type="number" required min={0} max={999} value={home} onChange={(event) => setHome(event.target.value)} /></label>
        <label className="field"><span>Điểm {awayName}</span><input type="number" required min={0} max={999} value={away} onChange={(event) => setAway(event.target.value)} /></label>
        {tied && <>
          <label className="field"><span>Luân lưu {homeName}</span><input name="penaltyHome" type="number" required min={0} max={999} defaultValue={match.score?.penaltyHome} /></label>
          <label className="field"><span>Luân lưu {awayName}</span><input name="penaltyAway" type="number" required min={0} max={999} defaultValue={match.score?.penaltyAway} /></label>
        </>}
        <button className="button button-secondary tournament-wide" disabled={busy}>Lưu tỷ số</button>
      </form>
    </details>
    {pending && <ConfirmDialog open title="Đổi đội thắng?" confirmLabel="Đổi đội thắng" busy={busy}
      onCancel={() => setPending(null)} onConfirm={() => { setPending(null); saveResult(pending); }}>
      Kết quả của các trận ở vòng sau bị ảnh hưởng sẽ được đặt lại. Giờ và sân thi đấu vẫn giữ nguyên.
    </ConfirmDialog>}
  </>;
}

function TeamRosterDetails({ team }) {
  const withPositions = team.playerDetails?.some((player) => player.position);
  return <details><summary>Danh sách {team.players.length} cầu thủ</summary>
    {team.playerDetails?.length ? <table className="tournament-roster-review">
      <thead><tr><th scope="col">Số áo</th><th scope="col">Tên cầu thủ</th>{withPositions && <th scope="col">Vị trí</th>}</tr></thead>
      <tbody>{team.playerDetails.map((player) => <tr key={player.shirtNumber}>
        <td>{player.shirtNumber}</td><td>{player.name}</td>{withPositions && <td>{footballPositions[player.position] || "—"}</td>}
      </tr>)}</tbody>
    </table> : <ol>{team.players.map((player, index) => <li key={index}>{player}</li>)}</ol>}
  </details>;
}

function useTournamentChanges(initial, base) {
  const navigate = useNavigate();
  const [tournament, setTournament] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const notice = useRef(null);
  const inFlight = useRef(false);

  async function submit(suffix, method, body, success) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const data = await api(`${endpoint}/${tournament._id}${suffix}`, { method, body });
      if (data === null) {
        navigate(base, { replace: true, state: { tournamentNotice: success } });
      } else {
        setTournament(data.tournament);
        setMessage({ text: success });
      }
    } catch (error) {
      if (error.code === "TOURNAMENT_VERSION_CONFLICT") {
        try { setTournament((await api(`${endpoint}/${tournament._id}`)).tournament); } catch { /* Keep the visible form on a failed refresh. */ }
      }
      setMessage({ text: error.message, error: true });
      requestAnimationFrame(() => notice.current?.scrollIntoView({ block: "nearest" }));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  const feedback = <div ref={notice}>{message && (message.error
    ? <ErrorNotice message={message.text} /> : <p className="notice notice-success" role="status">{message.text}</p>)}</div>;
  return { tournament, busy, submit, feedback };
}

function canEditResult(tournament, match) {
  return Boolean(match.homeTeam && match.awayTeam && ["drafting", "scheduled", "completed"].includes(tournament.status));
}

function CompleteTournamentForm({ tournament, base, onCompleted }) {
  const { data, error, retry } = useManagementData(endpoint);
  const courts = data?.courts.filter((court) => court.active && court.sport === tournament.sport) || [];
  return error ? <ErrorNotice message={error} onRetry={retry} /> : !data ? <p role="status">Đang tải danh sách sân…</p> :
    courts.length ? <CreateTournament courts={courts} base={base} existing={tournament} onCompleted={onCompleted} /> :
      <p className="notice">Chưa có sân {tournament.sport.toLowerCase()} đang hoạt động để mở giải.</p>;
}

function TournamentManagement({ tournament: initial, base, onCompleted }) {
  const { tournament, busy, submit, feedback } = useTournamentChanges(initial, base);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const approved = tournament.teams.filter((team) => team.status === "approved");
  const canCancel = tournament.status !== "completed";
  const previouslyCancelled = tournament.status === "cancelled";

  return <>
    <TournamentHero tournament={tournament} management>
      {tournament.matches.length > 0 && <Link className="button tournament-hero-link" to="bracket">Sơ đồ thi đấu</Link>}
      {!tournament.isDemo && <Link className="button button-secondary" to="schedule">
        Lịch và kết quả <ArrowRight size={16} aria-hidden="true" />
      </Link>}
    </TournamentHero>
    {feedback}
    {tournament.isDemo && <><p className="notice">Giải chưa mở đăng ký. Hãy bổ sung sân, ngày thi đấu và điều lệ khi bạn sẵn sàng tổ chức.</p>
      <details className="tournament-complete" onToggle={(event) => setCompleting(event.currentTarget.open)}><summary>Hoàn thiện và mở đăng ký <ArrowRight size={16} /></summary>
        {completing && <CompleteTournamentForm tournament={tournament} base={base} onCompleted={onCompleted} />}
      </details></>}
    <section className="panel tournament-section"><h2>Thông tin giải</h2><TournamentFacts tournament={tournament} />
      <h3>Điều lệ</h3><p className="tournament-rules">{tournament.rules || "Đang cập nhật."}</p>
    </section>
    <section className="panel tournament-section"><div className="tournament-section-heading"><h2>Đơn đăng ký đội</h2>
      {!tournament.isDemo && tournament.status === "registration" && <button type="button" className="button button-primary" disabled={busy || approved.length !== tournament.maxTeams}
        onClick={() => submit("/draw", "POST", undefined, "Đã bốc thăm. Bạn có thể xếp lịch cho từng trận.")}>Bốc thăm cặp đấu</button>}
    </div>
      {tournament.teams.length ? <div className="tournament-team-list">
        {tournament.teams.map((team) => <article className="tournament-team" key={team._id}>
          <div className="tournament-section-heading"><h3>{team.name}</h3><TournamentStatus status={team.status} /></div>
          <p>{team.contactName} · <a href={`tel:${team.contactPhone.replace(/[\s().-]/g, "")}`}>{team.contactPhone}</a>{team.email ? ` · ${team.email}` : ""}</p>
          <TeamRosterDetails team={team} />
          {team.status === "pending" && tournament.status === "registration" && <div className="tournament-actions">
            <button type="button" className="button button-primary" disabled={busy || approved.length >= tournament.maxTeams}
              onClick={() => submit(`/teams/${team._id}`, "PATCH", { status: "approved" }, "Đã duyệt đội.")}>Duyệt</button>
            <button type="button" className="button button-secondary" disabled={busy}
              onClick={() => submit(`/teams/${team._id}`, "PATCH", { status: "rejected" }, "Đã từ chối đơn.")}>Từ chối</button>
          </div>}
        </article>)}
      </div> : <p>Chưa có đơn đăng ký.</p>}
    </section>
    {canCancel && <div className="tournament-actions tournament-cancel-actions">
      <button type="button" className="button button-danger" disabled={busy} onClick={() => setCancelOpen(true)}>
        {previouslyCancelled ? "Xóa giải đấu" : "Hủy giải đấu"}
      </button>
      {cancelOpen && <ConfirmDialog open title={previouslyCancelled ? "Xóa giải đấu?" : "Hủy và xóa giải đấu?"} confirmLabel="Xác nhận xóa giải" busy={busy}
        onCancel={() => setCancelOpen(false)} onConfirm={() => {
          setCancelOpen(false);
          submit("/cancel", "POST", undefined, `Đã xóa giải ${tournament.name}. Các khung giờ dành riêng cho giải đã được mở lại.`);
        }}>
        Giải {tournament.name} cùng danh sách đội, lịch thi đấu và kết quả sẽ bị xóa. Các khung giờ dành riêng cho giải sẽ được mở lại.
      </ConfirmDialog>}
    </div>}
  </>;
}

function TournamentScheduleManagement({ tournament: initial, court, base }) {
  const { tournament, busy, submit, feedback } = useTournamentChanges(initial, base);
  const [publishOpen, setPublishOpen] = useState(false);
  const champion = tournament.teams.find((team) => team._id === tournament.champion && team.status === "approved");
  const draft = tournament.status === "drafting";
  const hasDraftResults = draft && tournament.matches.some((match) => match.winner);
  const canSchedule = Boolean(court?.active) && (draft || tournament.status === "scheduled");

  function publish(clearDraftResults = false) {
    return submit("/publish", "POST", { clearDraftResults }, "Đã công bố lịch và giữ khung giờ thi đấu.");
  }

  return <>
    <TournamentPageHeading tournament={tournament} />
    {feedback}
    <section className="panel tournament-section tournament-results" id="tournament-results" aria-labelledby="tournament-results-heading">
      <div className="tournament-section-heading">
        <h2 id="tournament-results-heading">Lịch và kết quả</h2>
        {draft && <button type="button" className="button button-primary" disabled={busy || !court?.active || tournament.matches.some((match) => !match.schedule)}
          onClick={() => { if (hasDraftResults) setPublishOpen(true); else publish(); }}>Công bố lịch</button>}
      </div>
      {publishOpen && <ConfirmDialog open title="Công bố lịch thi đấu?" confirmLabel="Công bố lịch" busy={busy}
        onCancel={() => setPublishOpen(false)} onConfirm={() => { setPublishOpen(false); publish(true); }}>
        Kết quả thử sẽ được xóa khi công bố lịch. Các đội trở về cặp bốc thăm ban đầu.
      </ConfirmDialog>}
      {draft && <p className="tournament-draft-note">Kết quả thử hiển thị trên sơ đồ người dùng và sẽ được xóa khi công bố lịch.</p>}
      {champion && <div className="tournament-champion"><Trophy aria-hidden="true" />
        <span>{draft ? "Vô địch dự kiến" : "Vô địch"}</span><strong>{champion.name}</strong>
      </div>}
      {!court?.active && ["drafting", "scheduled"].includes(tournament.status) && <p>Sân đang ẩn. Hãy mở lại sân để xếp lịch.</p>}
      {tournament.matches.length ? <TournamentBracket tournament={tournament} renderActions={(match) => <>
        {canSchedule && (draft || !match.winner) && <details className="tournament-match-details"><summary>{tournament.status === "scheduled" ? "Đổi lịch trận" : "Xếp sân và giờ"}</summary>
          <ScheduleForm key={JSON.stringify(match.schedule)} match={match} tournament={tournament} court={court} busy={busy} submit={submit} />
        </details>}
        {canEditResult(tournament, match) && <ResultForm key={JSON.stringify([match.homeTeam, match.awayTeam, match.winner, match.score])}
          match={match} tournament={tournament} busy={busy} submit={submit} />}
      </>} /> : <p>{tournament.status === "registration" ? "Bốc thăm cặp đấu để bắt đầu xếp lịch." : "Chưa có trận đấu."}</p>}
    </section>
  </>;
}

function TournamentBracketManagement({ tournament: initial, base }) {
  const { tournament, busy, submit, feedback } = useTournamentChanges(initial, base);
  const [selectedKey, setSelectedKey] = useState(null);
  const editorHeading = useRef(null);
  const trigger = useRef(null);
  const match = tournament.matches.find((item) => item.key === selectedKey);
  const champion = tournament.teams.find((team) => team._id === tournament.champion);

  useEffect(() => {
    if (selectedKey && editorHeading.current) {
      editorHeading.current.focus({ preventScroll: true });
      editorHeading.current.scrollIntoView({ block: "start" });
    }
  }, [selectedKey]);

  function closeEditor() {
    setSelectedKey(null);
    trigger.current?.focus();
  }

  return <>
    <TournamentPageHeading tournament={tournament} />
    {tournament.status === "drafting" && <p className="tournament-draft-note">
      Kết quả thử hiển thị trên sơ đồ người dùng và sẽ được xóa khi công bố lịch.
    </p>}
    <TournamentTree tournament={tournament} champion={champion}
      renderMatchAction={tournament.matches.length > 0 ? (item) => canEditResult(tournament, item) && (
        <button type="button" className="tournament-tree-edit" aria-label={`${item.winner ? "Sửa" : "Chọn"} đội thắng ${item.label.toLowerCase()}`}
          aria-expanded={selectedKey === item.key} aria-controls={selectedKey === item.key ? "tournament-match-editor" : undefined}
          onClick={(event) => {
            trigger.current = event.currentTarget;
            if (selectedKey === item.key) closeEditor();
            else setSelectedKey(item.key);
          }}>
          {item.winner ? "Sửa đội thắng" : "Chọn đội thắng"}
        </button>
      ) : undefined} />
    {match && <section className="panel tournament-section tournament-bracket-editor" id="tournament-match-editor" aria-labelledby="tournament-match-editor-title">
      <div className="tournament-section-heading">
        <h2 id="tournament-match-editor-title" ref={editorHeading} tabIndex={-1}>{match.label}</h2>
        <button type="button" className="button button-secondary" onClick={closeEditor}>Về sơ đồ</button>
      </div>
      {feedback}
      {canEditResult(tournament, match) ? <ResultForm
        key={JSON.stringify([match.key, match.homeTeam, match.awayTeam, match.winner, match.score])}
        match={match} tournament={tournament} busy={busy} submit={submit} /> : <p>Chờ xác định đủ hai đội.</p>}
    </section>}
  </>;
}

export function ManageTournamentDetail({ admin = false, view = "overview" }) {
  const { id } = useParams();
  const { hash, search } = useLocation();
  const base = `/${admin ? "admin" : "owner"}/tournaments`;
  const detailPath = `${base}/${id}`;
  const overview = view === "overview";
  const { data, error, retry } = useManagementData(`${endpoint}/${id}`);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [view, id]);
  if (overview && hash === "#tournament-results") return <Navigate replace to={{ pathname: `${detailPath}/schedule`, search }} />;
  return <div className="tournament-page">
    <Link className="back-link" to={overview ? base : detailPath}>{overview ? "Tất cả giải đấu" : "Về trang quản lý giải"}</Link>
    {error ? <ErrorNotice message={error} onRetry={retry} /> : !data ? <p role="status">Đang tải giải đấu…</p> :
      view === "bracket" ? <TournamentBracketManagement key={id} tournament={data.tournament} base={base} /> :
        view === "schedule" ? <TournamentScheduleManagement key={id} tournament={data.tournament} court={data.court} base={base} /> :
          <TournamentManagement key={id} tournament={data.tournament} base={base} onCompleted={retry} />}
  </div>;
}
