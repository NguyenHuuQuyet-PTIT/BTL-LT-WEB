import { useEffect, useId, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../AuthContext";
import { ErrorNotice } from "../components/Common";
import { MatchCard, TournamentCatalog, TournamentFacts, TournamentHero, TournamentPageHeading, TournamentStatus, TournamentTree } from "../components/TournamentView";
import { api } from "../lib/api";
import { footballPositions, maxTournamentPlayers } from "../../shared/tournament-roster";

function useTournamentData(path, watch = false) {
  const { pathname } = useLocation();
  const [state, setState] = useState(null);
  const [reload, setReload] = useState(0);
  const key = `${pathname}:${path}:${reload}`;
  useEffect(() => {
    let active = true;
    let loading = false;
    async function load(background = false) {
      if (loading) return;
      loading = true;
      try {
        const data = await api(path);
        if (active) setState({ key, data });
      } catch (error) {
        if (active && (!background || error.status === 404)) setState({ key, error: error.message });
      } finally {
        loading = false;
      }
    }

    load();
    if (!watch) return () => { active = false; };
    function refresh() {
      if (!document.hidden) load(true);
    }
    const timer = window.setInterval(refresh, 4000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [path, key, watch]);
  return { ...(state?.key === key ? state : {}), retry: () => setReload((value) => value + 1) };
}

export function TournamentList() {
  const [page, setPage] = useState(1);
  const { data, error, retry } = useTournamentData(`/tournaments?page=${page}`);
  return <div className="container page-space tournament-page">
    <TournamentHero />
    {error ? <ErrorNotice message={error} onRetry={retry} /> : !data ? <p role="status">Đang tải giải đấu…</p> :
      <TournamentCatalog tournaments={data.tournaments} base="/tournaments" />}
    {data?.pages > 1 && <nav className="pagination" aria-label="Trang giải đấu">
      <button className="button button-secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Trang trước</button>
      <span>Trang {page} / {data.pages}</span>
      <button className="button button-secondary" disabled={page >= data.pages} onClick={() => setPage((value) => value + 1)}>Trang sau</button>
    </nav>}
  </div>;
}

const initialFootballPositions = ["goalkeeper", "defender", "defender", "defender", "defender", "midfielder", "midfielder", "midfielder", "midfielder"];

function newPlayer(index, selected, football) {
  return { selected, name: "", shirtNumber: String(index + 1), position: football ? initialFootballPositions[index] || "forward" : "" };
}

function PlayerRoster({ roster, setRoster, teamSize, football, busy }) {
  const statusId = useId();
  const selected = roster.filter((player) => player.selected).length;

  function updatePlayer(index, patch) {
    setRoster((current) => current.map((player, playerIndex) => playerIndex === index ? { ...player, ...patch } : player));
  }

  return <fieldset className="tournament-roster tournament-wide" disabled={busy} aria-describedby={statusId}>
    <legend>Danh sách cầu thủ</legend>
    <div className="tournament-roster-table" data-football={football || undefined}>
      <div className="tournament-roster-row tournament-roster-header" aria-hidden="true">
        <span /> <span>Số áo</span><span>{football ? "Tên trên áo" : "Tên cầu thủ"}</span>{football && <span>Vị trí</span>}
      </div>
      {roster.map((player, index) => {
        const label = `Cầu thủ ${index + 1}`;
        return <div className="tournament-roster-row" data-selected={player.selected} key={index}>
          <input className="tournament-roster-check" type="checkbox" aria-label={`Chọn ${label.toLowerCase()}`} checked={player.selected}
            onChange={(event) => updatePlayer(index, { selected: event.target.checked })} />
          <label className="field tournament-roster-number">
            <input type="number" min={1} max={99} step={1} aria-label={`Số áo ${label.toLowerCase()}`} value={player.shirtNumber}
              required={player.selected} disabled={!player.selected} onChange={(event) => updatePlayer(index, { shirtNumber: event.target.value })} />
          </label>
          <label className="field tournament-roster-name">
            <input aria-label={`Tên ${label.toLowerCase()}`} placeholder={label} value={player.name} maxLength={80}
              required={player.selected} disabled={!player.selected} onChange={(event) => updatePlayer(index, { name: event.target.value })} />
          </label>
          {football && <label className="field tournament-roster-position">
            <select aria-label={`Vị trí ${label.toLowerCase()}`} value={player.position} required={player.selected} disabled={!player.selected}
              onChange={(event) => updatePlayer(index, { position: event.target.value })}>
              {Object.entries(footballPositions).map(([position, title]) => <option value={position} key={position}>{title}</option>)}
            </select>
          </label>}
        </div>;
      })}
    </div>
    <div className="tournament-roster-footer">
      <small id={statusId} role="status">Đã chọn {selected} cầu thủ · Cần từ {teamSize} đến {maxTournamentPlayers}.</small>
      {roster.length < maxTournamentPlayers && <button type="button" className="button button-secondary"
        onClick={() => setRoster((current) => [...current, newPlayer(current.length, true, football)])}>Thêm cầu thủ</button>}
    </div>
  </fieldset>;
}

function TeamApplication({ tournament, user, onRegistered, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const football = tournament.sport === "Bóng đá";
  const [roster, setRoster] = useState(() => Array.from({ length: football ? Math.max(11, tournament.teamSize) : tournament.teamSize },
    (_, index) => newPlayer(index, index < tournament.teamSize, football)));
  const selectedPlayers = roster.filter((player) => player.selected);
  async function submit(event) {
    event.preventDefault();
    if (busy || selectedPlayers.length < tournament.teamSize) return;
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api(`/tournaments/${tournament._id}/teams`, { method: "POST", body: {
        ...values, players: selectedPlayers.map(({ name, shirtNumber, position }) => ({ name: name.trim(), shirtNumber: Number(shirtNumber), position })),
      } });
      onRegistered();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <form className="form-stack tournament-form" onSubmit={submit}>
    <label className="field"><span>Tên đội</span><input name="name" required maxLength={80} /></label>
    <label className="field"><span>Người liên hệ</span><input name="contactName" required maxLength={80} defaultValue={user.name} /></label>
    <label className="field"><span>Số điện thoại</span><input type="tel" name="contactPhone" required maxLength={25} defaultValue={user.phone || ""} /></label>
    <label className="field"><span>Email liên hệ (tùy chọn)</span><input type="email" name="email" maxLength={120} defaultValue={user.email || ""} /></label>
    <PlayerRoster roster={roster} setRoster={setRoster} teamSize={tournament.teamSize} football={football} busy={busy} />
    {error && <div className="tournament-wide"><ErrorNotice message={error} /></div>}
    <div className="tournament-actions tournament-wide"><button className="button button-primary" disabled={busy || selectedPlayers.length < tournament.teamSize}>Gửi đơn đăng ký</button>
      <button className="button button-secondary" type="button" disabled={busy} onClick={onCancel}>Hủy</button></div>
  </form>;
}

export function TournamentDetail({ bracket = false }) {
  const { id } = useParams();
  const { hash, search } = useLocation();
  const { user, loading: authLoading } = useAuth();
  const [registering, setRegistering] = useState(false);
  const { data, error, retry } = useTournamentData(`/tournaments/${id}${user?.id ? "?my=1" : ""}`, bracket);
  const tournament = data?.tournament;
  const detailPath = `/tournaments/${id}`;
  const bracketLocation = { pathname: `${detailPath}/bracket`, search };
  const showSample = new URLSearchParams(search).get("so-do-mau") === "1";
  const own = tournament?.myTeam;
  const champion = tournament?.teams.find((team) => team._id === tournament.champion);
  const firstMatch = own?.status === "approved" && ["scheduled", "completed"].includes(tournament.status)
    && tournament.matches.find((match) => match.homeTeam === own._id || match.awayTeam === own._id);
  if (!bracket && hash === "#tournament-bracket") return <Navigate to={bracketLocation} replace />;

  return <div className="container page-space tournament-page">
    <Link className="back-link" to={bracket ? detailPath : "/tournaments"}>{bracket ? "Về trang giải đấu" : "Tất cả giải đấu"}</Link>
    {error ? <ErrorNotice message={error} onRetry={retry} /> : !tournament ? <p role="status">Đang tải giải đấu…</p> : bracket ? <>
      <TournamentPageHeading tournament={tournament} />
      <TournamentTree tournament={tournament} highlightTeam={own?._id} champion={champion} showSample={showSample}
        pendingSchedule={tournament.status === "drafting"} />
    </> : <>
      <TournamentHero tournament={tournament}>
        {tournament.maxTeams && <Link className="tournament-hero-link" to={bracketLocation}>
          Xem sơ đồ thi đấu <ArrowRight size={16} aria-hidden="true" />
        </Link>}
      </TournamentHero>
      <div className="tournament-info-grid">
        <section className="panel tournament-section"><h2>Thông tin giải</h2><TournamentFacts tournament={tournament} />
          <h3>Điều lệ</h3><p className="tournament-rules">{tournament.rules || "Đang cập nhật."}</p>
        </section>
        <section className="panel tournament-section"><h2>Đăng ký đội</h2>
          {own ? <div className="tournament-actions"><strong>{own.name}</strong><TournamentStatus status={own.status} /></div>
            : !tournament.canRegister ? <p>{tournament.isDemo ? "Giải chưa mở đăng ký. Thông tin sẽ được cập nhật khi ban tổ chức công bố." : "Giải hiện đã đóng đăng ký hoặc đủ đội được duyệt."}</p>
              : authLoading ? <p role="status">Đang tải thông tin tài khoản…</p>
                : !user ? <Link className="button button-primary" to={`/login?next=${encodeURIComponent(`/tournaments/${id}`)}`}>Đăng nhập để đăng ký</Link>
                  : registering ? <TeamApplication tournament={tournament} user={user} onCancel={() => setRegistering(false)}
                    onRegistered={() => { setRegistering(false); retry(); }} />
                    : <button className="button button-primary" onClick={() => setRegistering(true)}>Đăng ký tham gia</button>}
          {firstMatch && <div className="tournament-first-match"><h3>Trận đầu của đội bạn</h3><MatchCard tournament={tournament} match={firstMatch} related /></div>}
        </section>
      </div>
      <section className="panel tournament-section tournament-participants" aria-labelledby="tournament-participants-heading">
        <h2 id="tournament-participants-heading">Đội tham gia</h2>
        {tournament.teams.length ? <ul className="tournament-participants-list" role="list">
          {tournament.teams.map((team) => <li key={team._id}>{team.name}</li>)}
        </ul> : <p>Chưa có đội được duyệt.</p>}
      </section>
    </>}
  </div>;
}
