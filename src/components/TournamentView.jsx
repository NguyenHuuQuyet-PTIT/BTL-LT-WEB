import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarDays, MapPin, Trophy, UsersRound } from "lucide-react";
import { buildKnockoutBracket } from "../../shared/tournament-bracket";
import { formatDate, time } from "../lib/format";
import "./TournamentView.css";

export const teamStatus = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };
const tournamentStatus = { registration: "Đăng ký", drafting: "Đang xếp lịch", scheduled: "Đã công bố lịch", completed: "Đã kết thúc", cancelled: "Đã hủy" };
const sportArt = {
  "Cầu lông": "/images/tournament-badminton.jpg",
  "Bóng đá": "/images/tournament-football.jpg",
  Tennis: "/images/courts/tennis-1.webp",
  Pickleball: "/images/courts/pickleball-1.webp",
  "Bóng rổ": "/images/courts/basketball-1.webp",
};

export function TournamentStatus({ status, isDemo = false }) {
  return <span className="tournament-status" data-status={isDemo ? "demo" : status}>{isDemo ? "Chưa mở đăng ký" : tournamentStatus[status] || teamStatus[status]}</span>;
}

export function TournamentHero({ tournament, management = false, children }) {
  return <header className={management ? "tournament-hero tournament-hero-management" : "tournament-hero"}>
    <div className="tournament-hero-content">
      {tournament && <TournamentStatus status={tournament.status} isDemo={tournament.isDemo} />}
      <h1>{tournament?.name || "Giải đấu"}</h1>
      <p>{tournament ? tournament.isDemo ? `${tournament.sport} · Thông tin giải đang được cập nhật` : `${tournament.sport} · ${tournament.maxTeams} đội · Loại trực tiếp` : management ? "Tổ chức giải đấu, theo dõi từng đội và cùng chờ đón những khoảnh khắc đáng nhớ." : "Tìm một giải đấu phù hợp và sẵn sàng cho cuộc chơi tiếp theo."}</p>
      {children && <div className="tournament-hero-actions">{children}</div>}
    </div>
  </header>;
}

export function TournamentPageHeading({ tournament }) {
  return <header className="tournament-page-heading">
    <h1>{tournament.name}</h1>
    <TournamentStatus status={tournament.status} isDemo={tournament.isDemo} />
  </header>;
}

export function TournamentFacts({ tournament, showApprovedCount = true }) {
  return <dl className="tournament-facts">
    <div><dt><MapPin size={16} /> Địa điểm</dt><dd>{tournament.venueName ? [tournament.venueName, tournament.venueAddress].filter(Boolean).join(" · ") : "Đang cập nhật"}</dd></div>
    <div><dt><CalendarDays size={16} /> Ngày bắt đầu</dt><dd>{formatDate(tournament.startDate) || "Đang cập nhật"}</dd></div>
    <div><dt><CalendarDays size={16} /> Hạn đăng ký</dt><dd>{formatDate(tournament.registrationDeadline) || "Đang cập nhật"}</dd></div>
    {showApprovedCount && <div><dt><UsersRound size={16} /> Số đội đã duyệt</dt><dd>{tournament.isDemo ? "Chưa mở đăng ký" : `${tournament.approvedCount ?? tournament.teams.filter((team) => team.status === "approved").length}/${tournament.maxTeams} đội`}</dd></div>}
    <div><dt><Trophy size={16} /> Thể thức</dt><dd>{tournament.isDemo ? "Đang cập nhật" : `${tournament.sport} · ${tournament.teamSize} người mỗi đội · Loại trực tiếp`}</dd></div>
  </dl>;
}

export function TournamentCatalog({ tournaments, base }) {
  if (!tournaments.length) return <div className="tournament-empty"><span><Trophy size={25} /></span><h2>Chưa có giải đấu</h2><p>Các giải đấu sẽ xuất hiện tại đây khi được tạo.</p></div>;

  return <div className="tournament-catalog-frame">
    <div className="tournament-catalog" data-single={tournaments.length === 1 || undefined}>
      {tournaments.map((tournament, index) => {
        const nameId = `tournament-name-${tournament._id}`;
        return <Link className="panel tournament-catalog-card" key={tournament._id}
          to={`${base}/${tournament._id}`} aria-labelledby={nameId} style={{ "--card-delay": `${Math.min(index, 5) * 60}ms` }}>
          <div className="tournament-card-visual" aria-hidden="true" style={sportArt[tournament.sport] ? { backgroundImage: `linear-gradient(135deg, #123c39a3, transparent 80%), url('${sportArt[tournament.sport]}')` } : undefined}><Trophy size={24} /></div>
          <div className="tournament-card-body">
            <div className="tournament-card-heading"><div><span className="tournament-card-sport">{tournament.sport}</span><h2 id={nameId}>{tournament.name}</h2></div><TournamentStatus status={tournament.status} isDemo={tournament.isDemo} /></div>
            <div className="tournament-card-meta">
              <span><MapPin size={16} /><span><small>Địa điểm</small><strong>{tournament.venueName || "Đang cập nhật"}</strong></span></span>
              <span><CalendarDays size={16} /><span><small>Bắt đầu</small><strong>{formatDate(tournament.startDate) || "Đang cập nhật"}</strong></span></span>
              <span><UsersRound size={16} /><span><small>Đội đã duyệt</small><strong>{tournament.isDemo ? "Chưa mở đăng ký" : `${tournament.approvedCount || 0}/${tournament.maxTeams} đội`}</strong></span></span>
            </div>
            <div className="tournament-card-footer"><span>{tournament.isDemo ? "Thông tin giải đang được cập nhật" : `Hạn đăng ký: ${formatDate(tournament.registrationDeadline)}`}</span><strong>Xem chi tiết <ArrowUpRight size={17} /></strong></div>
          </div>
        </Link>;
      })}
    </div>
  </div>;
}

export function matchTeam(tournament, match, side) {
  const team = tournament.teams.find((item) => item._id === match[`${side}Team`]);
  const source = tournament.matches.find((item) => item.key === match[`${side}From`]);
  if (team) return team.name;
  if (source) return `Thắng ${source.label.toLowerCase()}`;
  return match[`${side}Seed`] ? `Suất ${match[`${side}Seed`]}` : "Chưa xác định";
}

export function MatchCard({ tournament, match, related = false, preview = false, showOutcome = false, children }) {
  const { schedule, score } = match;
  return <article className="tournament-match" data-related={related || undefined}>
    <h4>{match.label}</h4>
    <div className="tournament-match-sides">
      {["home", "away"].map((side) => {
        const name = matchTeam(tournament, match, side);
        const won = match.winner === match[`${side}Team`];
        const outcome = match.winner && (won ? "Thắng" : "Thua");
        return <div key={side} className={match.winner && won ? "is-winner" : undefined}>
          <span title={name}>{name}</span>
          {score && <strong>{score[side]}{outcome && !showOutcome && <span className="sr-only"> {outcome}</span>}</strong>}
          {outcome && (showOutcome || !score) && <small className="tournament-match-outcome">{outcome}</small>}
        </div>;
      })}
    </div>
    {score?.penaltyHome !== undefined && <small>Luân lưu {score.penaltyHome}–{score.penaltyAway}</small>}
    {!preview && <p className="tournament-match-time">{schedule ? <>
      {formatDate(schedule.date)} · {time(schedule.startMinute)}–{time(schedule.endMinute)}
      <span className="tournament-match-court">{schedule.subCourt}</span>
    </> : "Chưa xếp sân và giờ"}</p>}
    {children}
  </article>;
}

const sampleTeamNames = [
  "FC PTIT", "FC Hà Đông", "FC Cầu Giấy", "FC Hoàng Mai",
  "FC Thanh Xuân", "FC Tây Hồ", "FC Ba Đình", "FC Sơn Tây",
];

const celebratedWinners = new Set();
const confettiPieces = Array.from({ length: 22 }, (_, index) => ({
  "--confetti-x": `${(index * 37 + 7) % 100}%`,
  "--confetti-delay": `${(index % 6) * 34}ms`,
  "--confetti-drift": `${((index % 7) - 3) * 11}px`,
}));

function TournamentCelebration({ tournament, champion, match }) {
  const storageKey = `mandan:tournament-winner:${tournament._id}:${champion._id}`;
  const [showConfetti, setShowConfetti] = useState(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || celebratedWinners.has(storageKey)) return false;
    try { return !window.sessionStorage.getItem(storageKey); }
    catch { return true; }
  });

  useEffect(() => {
    if (!showConfetti) return;
    celebratedWinners.add(storageKey);
    try { window.sessionStorage.setItem(storageKey, "1"); } catch { /* The current tab still remembers in memory. */ }
    const timer = window.setTimeout(() => setShowConfetti(false), 2000);
    return () => window.clearTimeout(timer);
  }, [showConfetti, storageKey]);

  const homeWon = match.homeTeam === champion._id;
  const opponent = tournament.teams.find((team) => team._id === (homeWon ? match.awayTeam : match.homeTeam));
  const score = match.score;
  const result = score ? (homeWon ? `${score.home}–${score.away}` : `${score.away}–${score.home}`) : "";
  const penalties = score?.penaltyHome !== undefined && (homeWon
    ? `${score.penaltyHome}–${score.penaltyAway}` : `${score.penaltyAway}–${score.penaltyHome}`);

  return <div className="tournament-champion tournament-celebration">
    {showConfetti && <div className="tournament-confetti" aria-hidden="true">
      {confettiPieces.map((style, index) => <span key={index} style={style} />)}
    </div>}
    <div className="tournament-celebration-emblem"><Trophy size={30} strokeWidth={1.7} aria-hidden="true" /></div>
    <div className="tournament-celebration-content">
      <h3>Chúc mừng <strong>{champion.name}</strong>!</h3>
      <p>Vô địch giải {tournament.name}</p>
      {opponent && <p className="tournament-celebration-result">
        Thắng {opponent.name}{result && ` ${result}`} trong trận chung kết{penalties && ` (luân lưu ${penalties})`}
      </p>}
    </div>
  </div>;
}

export function TournamentTree({ tournament, highlightTeam, champion, showSample = false, pendingSchedule = false, renderMatchAction }) {
  const final = useRef(null);
  if (!tournament.maxTeams) return <section className="tournament-empty"><span><Trophy size={25} /></span><h2>Chưa có sơ đồ thi đấu</h2><p>Thông tin giải đấu đang được cập nhật.</p></section>;
  const preview = tournament.matches.length === 0;
  const sample = preview && showSample;
  const teams = sample ? Array.from({ length: tournament.maxTeams }, (_, index) => ({
    _id: `sample-${index + 1}`,
    name: sampleTeamNames[index] || `FC Mẫu ${index + 1}`,
  })) : tournament.teams;
  const matches = preview
    ? buildKnockoutBracket(tournament.maxTeams, sample ? teams.map((team) => team._id) : [])
    : tournament.matches;
  const rounds = [];
  for (const match of matches) {
    (rounds[match.round] ??= []).push(match);
  }
  const finalRound = rounds.at(-1);
  const earlier = rounds.slice(0, -1);
  const columns = [
    ...earlier.map((round) => ({ side: "left", matches: round.slice(0, round.length / 2) })),
    { side: "final", matches: finalRound },
    ...earlier.map((round) => ({ side: "right", matches: round.slice(round.length / 2) })).reverse(),
  ];
  const treeTournament = { ...tournament, teams, matches };

  function showFinal() {
    final.current.focus({ preventScroll: true });
    final.current.scrollIntoView({ block: "nearest", inline: "center" });
  }

  return <section className="tournament-tree" id="tournament-bracket" aria-labelledby="tournament-tree-heading"
    data-preview={preview || undefined} data-editable={Boolean(renderMatchAction) || undefined}>
    <div className="tournament-tree-header">
      <div>
        <h2 id="tournament-tree-heading">Sơ đồ thi đấu</h2>
        {preview && <p>{sample ? "Đội và cặp đấu minh họa. Lịch thi đấu chưa được công bố." : "Lịch thi đấu chưa được công bố."}</p>}
        {!preview && pendingSchedule && <p>Kết quả tạm thời. Lịch thi đấu chưa được công bố.</p>}
      </div>
      {earlier.length > 0 && <button className="tournament-final-jump" type="button" onClick={showFinal}>
        <Trophy size={16} aria-hidden="true" /> Xem chung kết
      </button>}
    </div>
    {champion && (tournament.status === "completed"
      ? <TournamentCelebration key={`${tournament._id}:${champion._id}`} tournament={tournament} champion={champion} match={finalRound[0]} />
      : <div className="tournament-champion"><Trophy size={20} aria-hidden="true" />
      <span>{tournament.status === "drafting" ? "Vô địch dự kiến" : "Vô địch"}</span><strong>{champion.name}</strong>
    </div>)}
    <div className="tournament-tree-scroll" tabIndex={0} role="region" aria-label="Các vòng đấu loại trực tiếp">
      <div className="tournament-tree-grid" style={{ "--tree-columns": columns.length, "--tree-rows": columns[0].matches.length }}>
        {columns.map(({ side, matches: round }) => {
          const stage = round[0].label.replace(/ \d+$/, "");
          return <section className="tournament-tree-column" key={`${side}-${round[0].round}`} data-side={side}>
            <h3>{side === "final" && <Trophy size={15} aria-hidden="true" />}{stage}</h3>
            <div className="tournament-tree-matches" style={{ "--round-rows": round.length }}>
              {round.map((match) => <div className="tournament-tree-node" key={match.key}
                ref={side === "final" ? final : undefined}
                tabIndex={side === "final" ? -1 : undefined}
                data-later={match.round > 0 || undefined}
                data-single={round.length === 1 || undefined}>
                <MatchCard tournament={treeTournament} match={match} preview={preview || pendingSchedule}
                  showOutcome={Boolean(renderMatchAction) || pendingSchedule}
                  related={Boolean(highlightTeam) && [match.homeTeam, match.awayTeam].includes(highlightTeam)}>
                  {renderMatchAction?.(match)}
                </MatchCard>
              </div>)}
            </div>
          </section>;
        })}
      </div>
    </div>
  </section>;
}

export function TournamentBracket({ tournament, renderActions, highlightTeam }) {
  const rounds = [...new Set(tournament.matches.map((match) => match.round))];
  return <div className={`tournament-bracket${renderActions ? " tournament-bracket-management" : ""}`}>
    {rounds.map((round) => {
      const matches = tournament.matches.filter((match) => match.round === round);
      const title = matches[0].label.replace(/ \d+$/, "");
      return <section className="tournament-round" key={round}>
        <h3>{title}</h3>
        <div className="tournament-round-matches">
          {matches.map((match) => <MatchCard key={match.key} tournament={tournament} match={match} showOutcome={Boolean(renderActions)}
            related={Boolean(highlightTeam) && [match.homeTeam, match.awayTeam].includes(highlightTeam)}>
            {renderActions?.(match)}
          </MatchCard>)}
        </div>
      </section>;
    })}
  </div>;
}
