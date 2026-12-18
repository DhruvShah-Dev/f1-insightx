import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Crown,
  Flag,
  Flame,
  Gauge,
  Medal,
  Rocket,
  ShieldAlert,
  Sparkles,
  Swords,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { team } from "@/data/teams";
import {
  boardFor,
  constructorsAt,
  seasonStory,
  shortRace,
  standingsAt,
  teamInk,
  teammateDuels,
  type BoardKey,
  type ResultRow,
  type SeasonInput,
} from "@/lib/championship-stats";
import type { getChampionship } from "@/lib/f1.functions";

export type ChampionshipData = NonNullable<Awaited<ReturnType<typeof getChampionship>>>;

const nf = new Intl.NumberFormat("en-US");
const css = (vars: Record<string, string | number>) => vars as CSSProperties;
const faceFile = (code: string) => (code === "LIN" ? "arv" : code.toLowerCase());
const headshot = (code: string) => `/assets/drivers/2026/headshots/${faceFile(code)}.png`;
const fullBody = (code: string) => `/assets/drivers/2026/full-body/front/${faceFile(code)}.webp`;

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** Adds `.in` once the element scrolls into view; drives every entrance animation. */
export function Reveal({ children, className = "", delay = 0, as: Tag = "div" }: { children: ReactNode; className?: string; delay?: number; as?: "div" | "section" | "li" }) {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setShown(true);
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setShown(true); io.disconnect(); }
    }, { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref as never} className={`rwx-reveal ${shown ? "in" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</Tag>;
}

export function Count({ to, prefix = "", suffix = "" }: { to: number; prefix?: string; suffix?: string }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(to);
  useEffect(() => {
    if (reduced) return setValue(to);
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    setValue(0);
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 1200);
        setValue(to * (1 - Math.pow(1 - t, 4)));
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.3 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to, reduced]);
  return <span ref={ref}>{prefix}{nf.format(Math.round(value))}{suffix}</span>;
}

function Face({ code, className = "" }: { code: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return failed
    ? <span className={`rwx-face rwx-face-fallback ${className}`}>{code}</span>
    : <img className={`rwx-face ${className}`} src={headshot(code)} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

export function SectionHead({ icon: Icon, kicker, title, note }: { icon: LucideIcon; kicker: string; title: string; note?: string | undefined }) {
  return <Reveal className="rwx-head">
    <span className="rwx-kicker"><Icon size={15} strokeWidth={2.2} /> {kicker}</span>
    <h2>{title}</h2>
    {note ? <p>{note}</p> : null}
  </Reveal>;
}

export function useSeason(data: ChampionshipData) {
  const input = useMemo<SeasonInput>(() => ({
    drivers: data.drivers,
    rounds: data.rounds.filter((r) => r.round <= data.round),
    results: data.results as ResultRow[],
    progression: data.progression,
    constructorProgression: data.constructorProgression,
  }), [data]);
  const story = useMemo(() => seasonStory(input), [input]);
  const info = useMemo(() => new Map(data.drivers.map((d) => [d.code, d])), [data.drivers]);
  const last = story.done || data.round;
  const drivers = useMemo(() => standingsAt(input, last), [input, last]);
  const teams = useMemo(() => constructorsAt(input, last), [input, last]);
  const complete = last >= data.rounds.length && data.rounds.length > 0;
  return { input, story, info, last, drivers, teams, complete };
}

type Season = ReturnType<typeof useSeason>;

/* ---------------------------- champions hero ---------------------------- */

export function ChampionsPodium({ data, season }: { data: ChampionshipData; season: Season }) {
  const { drivers, teams, info, story, complete } = season;
  const top = drivers.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean) as typeof top;
  const topTeam = teams[0];
  const topTeamId = team(topTeam?.name);
  if (!top.length) return null;
  return <Reveal className="rwx-podium-wrap">
    <div className="rwx-podium">
      {order.map((row) => {
        const d = info.get(row.code);
        const ink = teamInk(d?.team ?? "");
        const place = row.position;
        return <article key={row.code} className={`rwx-pod rwx-pod-${place}`} style={css({ "--team": ink })}>
          <div className="rwx-pod-medal">{place === 1 ? <Crown size={18} /> : <Medal size={16} />}<b>P{place}</b></div>
          <img className="rwx-pod-img" src={fullBody(row.code)} alt={d?.name ?? row.code} loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
          <div className="rwx-pod-info">
            <span className="rwx-pod-team">{team(d?.team).short}</span>
            <h3>{d?.name ?? row.code}</h3>
            <p><b><Count to={row.points} /></b> pts · {row.wins} win{row.wins === 1 ? "" : "s"}</p>
          </div>
        </article>;
      })}
    </div>
    <aside className="rwx-teamcard" style={css({ "--team": teamInk(topTeam?.name ?? "") })}>
      <span className="rwx-chip"><Trophy size={14} /> {complete ? "Constructors’ champion" : "Constructors’ leader"}</span>
      {topTeamId.logoSvg ? <img src={topTeamId.logoSvg} alt="" /> : null}
      <h3>{topTeamId.name}</h3>
      <p><b><Count to={topTeam?.points ?? 0} /></b> pts</p>
      <small>{story.clinch && complete ? `Drivers’ title sealed in round ${story.clinch.round} · ${shortRace(story.clinch.name)}` : `${data.rounds.length} rounds`}</small>
    </aside>
  </Reveal>;
}

/* ------------------------------ story tiles ----------------------------- */

export function StoryTiles({ data, season }: { data: ChampionshipData; season: Season }) {
  const { story, info } = season;
  const climb = story.biggestClimb;
  const tiles: { icon: LucideIcon; value: number; suffix?: string; label: string; sub: string }[] = [
    { icon: Flag, value: data.rounds.length, label: "Rounds", sub: `${story.sprintWeekends} sprint weekends` },
    { icon: Crown, value: story.winnerCount, label: "Different winners", sub: "Race victories shared" },
    { icon: Swords, value: story.leadChanges, label: "Lead changes", sub: "Championship top spot" },
    { icon: Target, value: story.poleToWinPct, suffix: "%", label: "Pole to win", sub: `${story.poleToWin} of ${story.poleCount} poles converted` },
    { icon: Medal, value: story.podiumDrivers, label: "Podium finishers", sub: "Drivers who stood on it" },
    { icon: ShieldAlert, value: story.retirements, label: "Retirements", sub: "On-track DNFs" },
  ];
  return <div className="rwx-tiles">
    {tiles.map((t, i) => <Reveal key={t.label} delay={i * 60} className="rwx-tile">
      <t.icon size={20} strokeWidth={1.9} className="rwx-tile-icon" />
      <b><Count to={t.value} suffix={t.suffix ?? ""} /></b>
      <span>{t.label}</span>
      <small>{t.sub}</small>
    </Reveal>)}
    {climb ? <Reveal delay={360} className="rwx-tile rwx-tile-wide">
      <Rocket size={20} strokeWidth={1.9} className="rwx-tile-icon" />
      <b>+{climb.climb}</b>
      <span>Biggest climb</span>
      <small>{info.get(climb.code)?.name ?? climb.code} · P{climb.grid} → P{climb.finish} · {shortRace(data.rounds.find((r) => r.round === climb.round)?.name ?? "")}</small>
    </Reveal> : null}
  </div>;
}

/* ------------------------------ standings ------------------------------- */

export function StandingsBoard({ data, season }: { data: ChampionshipData; season: Season }) {
  const { drivers, teams, info } = season;
  const [mode, setMode] = useState<"drivers" | "teams">("drivers");
  const maxD = drivers[0]?.points || 1;
  const maxT = teams[0]?.points || 1;
  return <div className="rwx-standings">
    <div className="rwx-toggle" role="tablist" aria-label="Standings">
      {(["drivers", "teams"] as const).map((m) => <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
        {m === "drivers" ? <Trophy size={14} /> : <Users size={14} />} {m === "drivers" ? "Drivers" : "Constructors"}
      </button>)}
    </div>
    <ol key={mode} className="rwx-rows">
      {mode === "drivers" ? drivers.slice(0, 22).map((row, i) => {
        const d = info.get(row.code);
        const move = row.prevPosition == null ? 0 : row.prevPosition - row.position;
        return <li key={row.code} style={css({ "--team": teamInk(d?.team ?? ""), "--i": i, "--w": `${(row.points / maxD) * 100}%` })}>
          <span className="rwx-pos">{row.position}</span>
          <Face code={row.code} />
          <span className="rwx-who"><strong>{d?.name ?? row.code}</strong><small>{team(d?.team).name}</small></span>
          <span className="rwx-bar"><i /></span>
          <span className="rwx-wins" title="Wins"><Trophy size={12} /> {row.wins}</span>
          <span className={`rwx-move ${move > 0 ? "up" : move < 0 ? "down" : ""}`}>{move > 0 ? `▲${move}` : move < 0 ? `▼${-move}` : "–"}</span>
          <b className="rwx-pts">{nf.format(row.points)}</b>
        </li>;
      }) : teams.map((row, i) => {
        const t = team(row.name);
        return <li key={row.id} style={css({ "--team": teamInk(row.name), "--i": i, "--w": `${(row.points / maxT) * 100}%` })}>
          <span className="rwx-pos">{row.position}</span>
          {t.logoSvg ? <img className="rwx-face rwx-logo" src={t.logoSvg} alt="" loading="lazy" /> : <span className="rwx-face rwx-face-fallback">{t.short}</span>}
          <span className="rwx-who"><strong>{t.name}</strong><small>{row.gap ? `−${row.gap} to leader` : "Constructors’ champion"}</small></span>
          <span className="rwx-bar"><i /></span>
          <span className="rwx-wins" title="Wins"><Trophy size={12} /> {row.wins}</span>
          <span className="rwx-move" />
          <b className="rwx-pts">{nf.format(row.points)}</b>
        </li>;
      })}
    </ol>
  </div>;
}

/* ----------------------------- points race ------------------------------ */

export function PointsRace({ data, season }: { data: ChampionshipData; season: Season }) {
  const { input, info, drivers } = season;
  const [hover, setHover] = useState<string | null>(null);
  const lines = drivers.slice(0, 6).map((d) => d.code);
  const W = 920, H = 380, L = 44, R = 20, T = 18, B = 34;
  const rounds = input.progression.map((p) => p.round);
  const maxPts = Math.max(1, ...input.progression.flatMap((p) => p.entries.filter((e) => lines.includes(e.code)).map((e) => e.points)));
  const x = (round: number) => L + ((round - 1) / Math.max(1, rounds.length - 1)) * (W - L - R);
  const y = (pts: number) => T + (1 - pts / maxPts) * (H - T - B);
  const series = lines.map((code) => {
    const pts = input.progression.map((p) => ({ round: p.round, points: p.entries.find((e) => e.code === code)?.points ?? 0 }));
    return { code, ink: teamInk(info.get(code)?.team ?? ""), d: pts.map((p, i) => `${i ? "L" : "M"}${x(p.round).toFixed(1)} ${y(p.points).toFixed(1)}`).join(" "), end: pts.at(-1)! };
  });
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxPts * f));
  return <Reveal className="rwx-chart-card">
    <div className="rwx-legend">
      {series.map((s) => <button key={s.code} onMouseEnter={() => setHover(s.code)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(s.code)} onBlur={() => setHover(null)} className={hover && hover !== s.code ? "dim" : ""} style={css({ "--team": s.ink })}>
        <i />{info.get(s.code)?.name.split(" ").slice(-1)[0] ?? s.code}
      </button>)}
    </div>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Points progression for the top six drivers across the season">
      {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="rwx-grid" /><text x={L - 8} y={y(t) + 4} textAnchor="end" className="rwx-axis">{t}</text></g>)}
      {data.rounds.filter((r) => r.round <= data.round && (r.round === 1 || r.round % 4 === 0 || r.round === data.round)).map((r) => <text key={r.round} x={x(r.round)} y={H - 10} textAnchor="middle" className="rwx-axis">R{r.round}</text>)}
      {[...series].reverse().map((s) => <g key={s.code} className={`rwx-line ${hover && hover !== s.code ? "dim" : ""}`} style={css({ "--team": s.ink })}>
        <path d={s.d} pathLength={1} />
        <circle cx={x(s.end.round)} cy={y(s.end.points)} r={5} />
        <text x={x(s.end.round) - 9} y={y(s.end.points) - 9} textAnchor="end" className="rwx-end">{s.code}</text>
      </g>)}
    </svg>
  </Reveal>;
}

/* ------------------------------- records -------------------------------- */

const BOARDS: { key: BoardKey; label: string; icon: LucideIcon; unit: string }[] = [
  { key: "wins", label: "Race wins", icon: Trophy, unit: "wins" },
  { key: "poles", label: "Pole positions", icon: Target, unit: "poles" },
  { key: "podiums", label: "Podiums", icon: Medal, unit: "podiums" },
  { key: "fastest", label: "Fastest laps", icon: Timer, unit: "laps" },
  { key: "sprintWins", label: "Sprint wins", icon: Flame, unit: "wins" },
  { key: "gained", label: "Places gained", icon: TrendingUp, unit: "places" },
  { key: "avgFinish", label: "Average finish", icon: Gauge, unit: "avg" },
  { key: "dnf", label: "Retirements", icon: ShieldAlert, unit: "DNFs" },
];

export function Records({ season }: { season: Season }) {
  const { input, info } = season;
  const boards = useMemo(() => BOARDS.map((b) => ({ ...b, rows: boardFor(input, b.key).slice(0, 5) })).filter((b) => b.rows.length), [input]);
  return <div className="rwx-boards">
    {boards.map((b, bi) => {
      const max = Math.max(...b.rows.map((r) => r.value), 1);
      const ascending = b.key === "avgFinish";
      return <Reveal key={b.key} delay={(bi % 4) * 70} className="rwx-board">
        <h3><b.icon size={16} /> {b.label}</h3>
        <ol>
          {b.rows.map((r, i) => {
            const d = info.get(r.code);
            const w = ascending ? (1 - (r.value - b.rows[0]!.value) / Math.max(1, b.rows.at(-1)!.value - b.rows[0]!.value + 2)) : r.value / max;
            return <li key={r.code} style={css({ "--team": teamInk(d?.team ?? ""), "--w": `${Math.max(8, w * 100)}%`, "--i": i })}>
              <span className="rwx-pos">{i + 1}</span><Face code={r.code} /><strong>{r.code}</strong>
              <span className="rwx-bar"><i /></span><b>{r.display}</b>
            </li>;
          })}
        </ol>
      </Reveal>;
    })}
  </div>;
}

/* ------------------------------- teammates ------------------------------ */

export function Duels({ season }: { season: Season }) {
  const { input, info } = season;
  const duels = useMemo(() => teammateDuels(input), [input]);
  return <div className="rwx-duels">
    {duels.map((d, i) => {
      const total = Math.max(1, d.pointsA + d.pointsB);
      const ink = teamInk(info.get(d.a)?.team ?? "");
      return <Reveal key={d.team} delay={(i % 3) * 70} className="rwx-duel">
        <header style={css({ "--team": ink })}><span>{team(info.get(d.a)?.team).name}</span></header>
        <div className="rwx-duel-pair">
          <div><Face code={d.a} /><strong>{d.a}</strong><b>{nf.format(d.pointsA)}</b></div>
          <Swords size={16} className="rwx-vs" />
          <div className="r"><b>{nf.format(d.pointsB)}</b><strong>{d.b}</strong><Face code={d.b} /></div>
        </div>
        <div className="rwx-split" style={css({ "--team": ink, "--w": `${(d.pointsA / total) * 100}%` })}><i /></div>
        <dl>
          <div><dt>Race</dt><dd>{d.raceA}–{d.raceB}</dd></div>
          <div><dt>Quali</dt><dd>{d.qualiA}–{d.qualiB}</dd></div>
        </dl>
      </Reveal>;
    })}
  </div>;
}

/* ----------------------------- race winners ----------------------------- */

export function WinnersStrip({ data, season }: { data: ChampionshipData; season: Season }) {
  const { info } = season;
  const winners = data.rounds.filter((r) => r.round <= data.round).map((r) => {
    const win = data.results.find((x) => x.round === r.round && x.finish === 1);
    const pole = data.results.find((x) => x.round === r.round && x.quali === 1);
    return { r, win, pole };
  });
  return <ol className="rwx-calendar">
    {winners.map(({ r, win, pole }, i) => <Reveal as="li" key={r.round} delay={(i % 6) * 40} className="rwx-race" >
      <div style={css({ "--team": teamInk(win ? info.get(win.code)?.team ?? "" : "") })}>
        <span className="rwx-round">R{String(r.round).padStart(2, "0")}{r.sprint ? <Zap size={11} aria-label="Sprint weekend" /> : null}</span>
        <strong>{shortRace(r.name)}</strong>
        {win ? <span className="rwx-winner"><Face code={win.code} /><em>{win.code}</em>{pole?.code === win.code ? <Sparkles size={12} aria-label="Pole to win" /> : null}</span> : <span className="rwx-winner">—</span>}
      </div>
    </Reveal>)}
  </ol>;
}

