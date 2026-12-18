import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  CalendarCheck,
  ChevronDown,
  Crown,
  Flag,
  Flame,
  Gauge,
  Medal,
  Minus,
  Pause,
  Play,
  RotateCcw,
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
import { SiteShell } from "@/components/site-shell";
import { team } from "@/data/teams";
import { getChampionship } from "@/lib/f1.functions";
import {
  boardFor,
  constructorsAt,
  retired,
  seasonStory,
  shortRace,
  standingsAt,
  teamInk,
  teammateDuels,
  type BoardKey,
  type ResultRow,
  type SeasonInput,
} from "@/lib/championship-stats";
import { pageSeo } from "@/lib/seo";
import "./championship.css";

const champQuery = queryOptions({
  queryKey: ["championship"],
  queryFn: () => getChampionship({ data: {} }),
  staleTime: 5 * 60_000,
});

export const Route = createFileRoute("/championship")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(champQuery);
  },
  head: () =>
    pageSeo({
      title: "2026 F1 Driver and Constructor Standings | F1 InsightX",
      description:
        "Follow the 2026 Formula 1 championship: driver and constructor standings, round-by-round points race, results grid, teammate battles and season records.",
      path: "/championship",
    }),
  errorComponent: ({ error }) => (
    <SiteShell fullWidth>
      <div className="cp-error" role="alert">
        Standings unavailable: {error instanceof Error ? error.message : String(error)}
      </div>
    </SiteShell>
  ),
  component: Championship,
});

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

type ChampionshipData = NonNullable<Awaited<ReturnType<typeof getChampionship>>>;
type Mode = "drivers" | "teams";

const nf = new Intl.NumberFormat("en-US");
const fmt = (v: number | null | undefined) => (v == null ? "—" : nf.format(Math.round(v)));
const faceFile = (code: string) => (code === "LIN" ? "arv" : code.toLowerCase());
const headshot = (code: string) => `/assets/drivers/2026/headshots/${faceFile(code)}.png`;
const fullBody = (code: string) => `/assets/drivers/2026/full-body/front/${faceFile(code)}.webp`;
const css = (vars: Record<string, string | number>) => vars as CSSProperties;

function usePrefersReducedMotion() {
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

/** Counts up from zero the first time it scrolls into view. */
function useCountUp(target: number, duration = 1300) {
  const reduced = usePrefersReducedMotion();
  const [value, setValue] = useState(target);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (reduced) {
      setValue(target);
      return;
    }
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    setValue(0);
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        setValue(target * (1 - Math.pow(1 - t, 4)));
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          run();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [target, duration, reduced]);
  return { ref, value };
}

function Count({ to, prefix = "", suffix = "" }: { to: number; prefix?: string | undefined; suffix?: string | undefined }) {
  const { ref, value } = useCountUp(to);
  return (
    <span ref={ref}>
      {prefix}
      {fmt(value)}
      {suffix}
    </span>
  );
}

function Face({ code, className = "" }: { code: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <span className={`cp-face cp-face-fallback ${className}`}>{code}</span>
  ) : (
    <img className={`cp-face ${className}`} src={headshot(code)} alt="" loading="lazy" onError={() => setFailed(true)} />
  );
}

function SectionHead({ icon: Icon, kicker, title, children }: { icon: LucideIcon; kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="cp-section-head">
      <div>
        <span className="cp-kicker">
          <Icon size={15} strokeWidth={2} /> {kicker}
        </span>
        <h2>{title}</h2>
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* page                                                                */
/* ------------------------------------------------------------------ */

function Championship() {
  const { data } = useSuspenseQuery(champQuery);
  const input = useMemo<SeasonInput>(
    () => ({
      drivers: data.drivers,
      rounds: data.rounds.filter((r) => r.round <= data.round),
      results: data.results as ResultRow[],
      progression: data.progression,
      constructorProgression: data.constructorProgression,
    }),
    [data],
  );
  const story = useMemo(() => seasonStory(input), [input]);
  const driverInfo = useMemo(() => new Map(data.drivers.map((d) => [d.code, d])), [data.drivers]);
  const last = story.done || data.round;
  const complete = last >= data.rounds.length && data.rounds.length > 0;
  const finalDrivers = useMemo(() => standingsAt(input, last), [input, last]);
  const finalTeams = useMemo(() => constructorsAt(input, last), [input, last]);

  return (
    <SiteShell fullWidth>
      <div className="cp-page">
        <div className="cp-orb cp-orb-a" aria-hidden />
        <div className="cp-orb cp-orb-b" aria-hidden />
        <div className="cp-container">
          <Hero data={data} complete={complete} story={story} finalDrivers={finalDrivers} finalTeams={finalTeams} driverInfo={driverInfo} />
          <nav className="cp-jump" aria-label="Sections">
            {[
              ["#cp-story", Sparkles, "Season story"],
              ["#cp-standings", Trophy, "Standings"],
              ["#cp-race", TrendingUp, "Points race"],
              ["#cp-grid", Flag, "Results grid"],
              ["#cp-records", Medal, "Records"],
              ["#cp-duels", Swords, "Teammates"],
            ].map(([href, Icon, label]) => {
              const I = Icon as LucideIcon;
              return (
                <a key={href as string} href={href as string}>
                  <I size={15} strokeWidth={2} /> {label as string}
                </a>
              );
            })}
          </nav>
          <StoryStrip story={story} data={data} driverInfo={driverInfo} />
          <Winners input={input} />
          <Standings input={input} data={data} last={last} />
          <PointsRace input={input} data={data} />
          <ResultsGrid input={input} data={data} />
          <Records input={input} driverInfo={driverInfo} />
          <Duels input={input} driverInfo={driverInfo} />
        </div>
      </div>
    </SiteShell>
  );
}

/* ------------------------------------------------------------------ */
/* hero                                                                */
/* ------------------------------------------------------------------ */

function Hero({
  data,
  complete,
  story,
  finalDrivers,
  finalTeams,
  driverInfo,
}: {
  data: ChampionshipData;
  complete: boolean;
  story: ReturnType<typeof seasonStory>;
  finalDrivers: ReturnType<typeof standingsAt>;
  finalTeams: ReturnType<typeof constructorsAt>;
  driverInfo: Map<string, ChampionshipData["drivers"][number]>;
}) {
  const first = finalDrivers[0];
  const second = finalDrivers[1];
  const champ = first ? driverInfo.get(first.code) : undefined;
  const t = team(champ?.team);
  const ink = teamInk(champ?.team ?? "");
  const topTeam = finalTeams[0];
  const teamId = team(topTeam?.name);
  const teamLead = topTeam && finalTeams[1] ? topTeam.points - finalTeams[1].points : 0;
  const margin = first && second ? first.points - second.points : 0;
  const teamWins = data.results.filter((r) => r.finish === 1 && team(r.team).key === teamId.key).length;
  const podiums = champ ? data.results.filter((r) => r.code === champ.code && r.finish != null && r.finish <= 3).length : 0;

  return (
    <header className="cp-hero">
      <div className="cp-hero-top">
        <span className="cp-pill">
          <span className="cp-live" /> Season {data.season}
        </span>
        <span className="cp-pill cp-pill-ghost">
          <CalendarCheck size={14} strokeWidth={2} />
          {complete ? `All ${data.rounds.length} rounds complete` : `After round ${story.done} of ${data.rounds.length}`}
        </span>
      </div>
      <h1>
        {complete ? "World" : "Championship"} <em>{complete ? "Champions" : "Standings"}</em>
      </h1>

      <div className="cp-hero-grid">
        {champ && first && (
          <article className="cp-champ" style={css({ "--team": ink })}>
            <div className="cp-champ-copy">
              <span className="cp-crown">
                <Crown size={16} strokeWidth={2.2} /> {complete ? "Drivers’ champion" : "Championship leader"}
              </span>
              <h2>
                {champ.name.split(" ").slice(0, -1).join(" ")}
                <strong>{champ.name.split(" ").slice(-1)}</strong>
              </h2>
              <p className="cp-champ-team">
                {t.logoSvg && <img src={t.logoSvg} alt="" />} {t.name}
              </p>
              <div className="cp-champ-stats">
                <div><b><Count to={first.points} /></b><span>Points</span></div>
                <div><b><Count to={first.wins} /></b><span>Wins</span></div>
                <div><b><Count to={podiums} /></b><span>Podiums</span></div>
                <div><b><Count to={margin} prefix="+" /></b><span>Over P2</span></div>
              </div>
              {story.clinch && complete && (
                <p className="cp-clinch">
                  <Flame size={15} strokeWidth={2.2} />
                  Title sealed in round {story.clinch.round} · {shortRace(story.clinch.name)} — a lead of {story.clinch.lead} with {story.clinch.remaining} left on the table.
                </p>
              )}
            </div>
            <img className="cp-champ-img" src={fullBody(champ.code)} alt={champ.name} />
            <span className="cp-champ-num" aria-hidden>1</span>
          </article>
        )}

        {topTeam && (
          <article className="cp-teamcard" style={css({ "--team": teamInk(topTeam.name) })}>
            <span className="cp-crown">
              <Trophy size={16} strokeWidth={2.2} /> {complete ? "Constructors’ champion" : "Constructors’ leader"}
            </span>
            {teamId.logoSvg && <img className="cp-teamcard-logo" src={teamId.logoSvg} alt="" />}
            <h3>{teamId.name}</h3>
            <div className="cp-teamcard-pts">
              <b><Count to={topTeam.points} /></b> <span>PTS</span>
            </div>
            <div className="cp-teamcard-meta">
              <span><Trophy size={14} /> {teamWins} wins</span>
              <span><Users size={14} /> +{fmt(teamLead)} over P2</span>
            </div>
            <div className="cp-teamcard-shine" aria-hidden />
          </article>
        )}
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* season story                                                        */
/* ------------------------------------------------------------------ */

function StoryStrip({
  story,
  data,
  driverInfo,
}: {
  story: ReturnType<typeof seasonStory>;
  data: ChampionshipData;
  driverInfo: Map<string, ChampionshipData["drivers"][number]>;
}) {
  const climb = story.biggestClimb;
  const tiles: { icon: LucideIcon; value: number; suffix?: string; prefix?: string; label: string; note: string }[] = [
    { icon: Flag, value: story.done, label: "Rounds raced", note: `${story.sprintWeekends} sprint weekends` },
    { icon: Crown, value: story.winnerCount, label: "Different winners", note: "Grand Prix victors" },
    { icon: Activity, value: story.leadChanges, label: "Lead changes", note: "Championship lead swaps" },
    { icon: Target, value: story.poleToWinPct, suffix: "%", label: "Pole to win", note: `${story.poleToWin} of ${story.poleCount} poles converted` },
    { icon: Medal, value: story.podiumDrivers, label: "Podium finishers", note: "Different drivers on the box" },
    { icon: ShieldAlert, value: story.retirements, label: "Retirements", note: "Races ended early" },
    { icon: TrendingUp, value: climb?.climb ?? 0, prefix: "+", label: "Biggest climb", note: climb ? `${driverInfo.get(climb.code)?.name ?? climb.code}, ${shortRace(data.rounds.find((r) => r.round === climb.round)?.name ?? "")} (P${climb.grid} → P${climb.finish})` : "—" },
    { icon: Zap, value: data.results.reduce((s, r) => s + r.sprintPoints, 0), label: "Sprint points", note: "Scored on short Saturdays" },
  ];
  return (
    <section id="cp-story" className="cp-section" aria-labelledby="cp-story-title">
      <SectionHead icon={Sparkles} kicker="01 · Season story" title="The year in numbers" />
      <h2 id="cp-story-title" className="cp-sr">The year in numbers</h2>
      <div className="cp-tiles">
        {tiles.map(({ icon: Icon, ...tile }, i) => (
          <div className="cp-tile" key={tile.label} style={css({ "--i": i })}>
            <span className="cp-tile-icon"><Icon size={19} strokeWidth={1.9} /></span>
            <b><Count to={tile.value} prefix={tile.prefix} suffix={tile.suffix} /></b>
            <strong>{tile.label}</strong>
            <small>{tile.note}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* winners ribbon                                                      */
/* ------------------------------------------------------------------ */

function Winners({ input }: { input: SeasonInput }) {
  const items = input.rounds.map((r) => {
    const rows = input.results.filter((x) => x.round === r.round);
    return {
      round: r,
      winner: rows.find((x) => x.finish === 1),
      pole: rows.find((x) => x.quali === 1),
    };
  });
  const names = new Map(input.drivers.map((d) => [d.code, d.name]));
  return (
    <section className="cp-section cp-winners" aria-label="Race winners">
      <div className="cp-ribbon" tabIndex={0}>
        {items.map(({ round, winner, pole }, i) => {
          const c = winner ? teamInk(winner.team) : "#3a506b";
          return (
            <article className="cp-win" key={round.round} style={css({ "--team": c, "--i": i })}>
              <header>
                <span>R{String(round.round).padStart(2, "0")}</span>
                {round.sprint && <em><Zap size={11} /> Sprint</em>}
              </header>
              <h4>{shortRace(round.name)}</h4>
              {winner && <Face code={winner.code} className="cp-win-face" />}
              <strong>{winner ? (names.get(winner.code) ?? winner.code).split(" ").slice(-1) : "—"}</strong>
              <small>{winner ? team(winner.team).short : ""}{pole && winner && pole.code === winner.code ? " · pole to win" : ""}</small>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* standings time machine                                              */
/* ------------------------------------------------------------------ */

const ROW_H = 66;

function Delta({ now, before }: { now: number; before: number | null }) {
  if (before == null || before === now) return <span className="cp-delta same"><Minus size={13} /></span>;
  const up = now < before;
  return (
    <span className={`cp-delta ${up ? "up" : "down"}`}>
      {up ? <ArrowUp size={13} strokeWidth={2.6} /> : <ArrowDown size={13} strokeWidth={2.6} />}
      {Math.abs(before - now)}
    </span>
  );
}

function Standings({ input, data, last }: { input: SeasonInput; data: ChampionshipData; last: number }) {
  const [mode, setMode] = useState<Mode>("drivers");
  const [round, setRound] = useState(last);
  const [playing, setPlaying] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const info = new Map(data.drivers.map((d) => [d.code, d]));
  const race = data.rounds.find((r) => r.round === round);
  const winner = input.results.find((r) => r.round === round && r.finish === 1);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setRound((r) => {
        if (r >= last) {
          setPlaying(false);
          return r;
        }
        return r + 1;
      });
    }, reduced ? 700 : 1150);
    return () => window.clearInterval(id);
  }, [playing, last, reduced]);

  const drivers = useMemo(() => standingsAt(input, round), [input, round]);
  const teams = useMemo(() => constructorsAt(input, round), [input, round]);
  const rows = mode === "drivers" ? drivers : teams;
  const limit = showAll ? rows.length : 10;
  const topPoints = rows[0]?.points || 1;

  const togglePlay = () => {
    if (playing) return setPlaying(false);
    if (round >= last) setRound(1);
    setPlaying(true);
  };

  return (
    <section id="cp-standings" className="cp-section" aria-labelledby="cp-standings-title">
      <SectionHead icon={Trophy} kicker="02 · The order" title="Standings time machine">
        <div className="cp-seg" role="tablist" aria-label="Standings type">
          {(["drivers", "teams"] as Mode[]).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? "on" : ""} onClick={() => { setMode(m); setShowAll(false); }}>
              {m === "drivers" ? <Users size={14} /> : <Trophy size={14} />}
              {m === "drivers" ? "Drivers" : "Constructors"}
            </button>
          ))}
        </div>
      </SectionHead>
      <span id="cp-standings-title" className="cp-sr">Standings</span>

      <div className="cp-scrub">
        <button type="button" className="cp-play" onClick={togglePlay} aria-label={playing ? "Pause season replay" : "Replay the season"}>
          {playing ? <Pause size={18} fill="currentColor" /> : round >= last ? <RotateCcw size={18} /> : <Play size={18} fill="currentColor" />}
        </button>
        <div className="cp-scrub-main">
          <div className="cp-scrub-label">
            <strong>After round {round}</strong>
            <span>{race ? shortRace(race.name) : ""}{winner ? ` · won by ${(info.get(winner.code)?.name ?? winner.code)}` : ""}</span>
          </div>
          <input
            type="range"
            min={1}
            max={last}
            value={round}
            aria-label="Standings after round"
            style={css({ "--p": `${last > 1 ? ((round - 1) / (last - 1)) * 100 : 100}%` })}
            onChange={(e) => { setPlaying(false); setRound(Number(e.target.value)); }}
          />
        </div>
      </div>

      <div className="cp-board" style={{ height: Math.min(limit, rows.length) * ROW_H }}>
        {rows.slice(0, limit).map((row, i) => {
          const isDriver = mode === "drivers";
          const d = isDriver ? info.get((row as (typeof drivers)[number]).code) : undefined;
          const name = isDriver ? (d?.name ?? (row as (typeof drivers)[number]).code) : team((row as (typeof teams)[number]).name).name;
          const teamName = isDriver ? d?.team : (row as (typeof teams)[number]).name;
          const key = isDriver ? (row as (typeof drivers)[number]).code : (row as (typeof teams)[number]).id;
          const c = teamInk(teamName ?? "");
          return (
            <div key={`${mode}-${key}`} className={`cp-brow ${i === 0 ? "lead" : ""}`} style={css({ "--team": c, transform: `translateY(${i * ROW_H}px)`, height: ROW_H - 8 })}>
              <span className="cp-rank">{i + 1}</span>
              <Delta now={i + 1} before={row.prevPosition} />
              {isDriver ? <Face code={(row as (typeof drivers)[number]).code} /> : <span className="cp-logo"><img src={team(teamName).logoSvg} alt="" /></span>}
              <div className="cp-who">
                <strong>{name}</strong>
                <span>{isDriver ? team(teamName).name : team(teamName).short}</span>
              </div>
              <span className="cp-wins" title="Wins"><Trophy size={12} /> {row.wins}</span>
              <div className="cp-bar"><i style={{ width: `${Math.max(2, (row.points / topPoints) * 100)}%` }} /></div>
              <div className="cp-pts">
                <b>{fmt(row.points)}</b>
                <small>{i === 0 ? "leader" : `−${fmt(row.gap)}`}</small>
              </div>
            </div>
          );
        })}
      </div>
      {rows.length > 10 && (
        <button className="cp-more" type="button" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show top 10" : `Show all ${rows.length}`}
          <ChevronDown size={16} className={showAll ? "flip" : ""} />
        </button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* points race (line chart)                                            */
/* ------------------------------------------------------------------ */

type ChartMode = "points" | "gap" | "position";
const CH = { w: 1000, h: 440, l: 52, r: 64, t: 24, b: 38 };

function niceStep(range: number, target = 5) {
  const raw = range / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}

function PointsRace({ input, data }: { input: SeasonInput; data: ChampionshipData }) {
  const [mode, setMode] = useState<ChartMode>("points");
  const [selected, setSelected] = useState<string[]>(() => data.drivers.slice(0, 6).map((d) => d.code));
  const [hover, setHover] = useState<number | null>(null);
  const rounds = input.progression.map((p) => p.round);
  const n = rounds.length;

  const table = useMemo(() => {
    const out = new Map<string, Map<number, { points: number; gap: number; position: number }>>();
    for (const r of rounds) {
      for (const s of standingsAt(input, r)) {
        const m = out.get(s.code) ?? new Map();
        m.set(r, { points: s.points, gap: -s.gap, position: s.position });
        out.set(s.code, m);
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  // Teammates share a livery, so the second driver of a team gets a lighter shade.
  const colour = useMemo(() => {
    const seen = new Map<string, number>();
    const map = new Map<string, string>();
    for (const d of data.drivers) {
      const k = team(d.team).key;
      const idx = seen.get(k) ?? 0;
      seen.set(k, idx + 1);
      const base = teamInk(d.team);
      map.set(d.code, idx === 0 ? base : mixWhite(base, 0.45));
    }
    return map;
  }, [data.drivers]);

  if (n < 2) return null;
  const valueOf = (code: string, r: number) => table.get(code)?.get(r)?.[mode];
  const all = selected.flatMap((c) => rounds.map((r) => valueOf(c, r)).filter((v): v is number => v != null));
  let lo = Math.min(0, ...all);
  let hi = Math.max(...all, 1);
  if (mode === "position") {
    lo = 1;
    hi = Math.max(...all, 5);
  } else if (mode === "gap") {
    hi = 0;
    lo = Math.min(...all, -10);
  }
  const step = mode === "position" ? Math.max(1, Math.round((hi - lo) / 5)) : niceStep(hi - lo);
  const yMin = mode === "position" ? lo : Math.floor(lo / step) * step;
  const yMax = mode === "position" ? hi : Math.ceil(hi / step) * step;
  const iw = CH.w - CH.l - CH.r;
  const ih = CH.h - CH.t - CH.b;
  const x = (r: number) => CH.l + ((r - rounds[0]!) / (rounds[n - 1]! - rounds[0]!)) * iw;
  const y = (v: number) => {
    const f = (v - yMin) / (yMax - yMin || 1);
    return CH.t + (mode === "position" ? f : 1 - f) * ih;
  };
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-6; v += step) ticks.push(v);

  const lines = selected
    .map((code) => {
      const pts = rounds.map((r) => ({ r, v: valueOf(code, r) })).filter((p): p is { r: number; v: number } => p.v != null);
      return { code, pts, d: pts.map((p, i) => `${i ? "L" : "M"}${x(p.r).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ") };
    })
    .filter((l) => l.pts.length > 1);

  // Spread the end-of-line labels so close finishers stay legible.
  const labelY = new Map<string, number>();
  [...lines]
    .map((l) => ({ code: l.code, y: y(l.pts[l.pts.length - 1]!.v) }))
    .sort((a, b) => a.y - b.y)
    .forEach((l, i, arr) => {
      const prev = i ? labelY.get(arr[i - 1]!.code)! : -Infinity;
      labelY.set(l.code, Math.max(l.y, prev + 14));
    });

  const hoverRound = hover != null ? rounds[hover] : null;
  const toggle = (code: string) => setSelected((s) => (s.includes(code) ? s.filter((c) => c !== code) : [...s, code]));
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * CH.w;
    const idx = Math.round(((px - CH.l) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, idx)));
  };
  const modes: { key: ChartMode; label: string }[] = [
    { key: "points", label: "Points" },
    { key: "gap", label: "Gap to leader" },
    { key: "position", label: "Position" },
  ];

  return (
    <section id="cp-race" className="cp-section" aria-labelledby="cp-race-title">
      <SectionHead icon={TrendingUp} kicker="03 · The title fight" title="Points race">
        <div className="cp-seg" role="tablist" aria-label="Chart metric">
          {modes.map((m) => (
            <button key={m.key} type="button" role="tab" aria-selected={mode === m.key} className={mode === m.key ? "on" : ""} onClick={() => setMode(m.key)}>{m.label}</button>
          ))}
        </div>
      </SectionHead>
      <span id="cp-race-title" className="cp-sr">Points race</span>

      <div className="cp-chart-card">
        <div className="cp-chart-wrap" onPointerLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${CH.w} ${CH.h}`} role="img" aria-label="Championship points by round" onPointerMove={onMove} onPointerDown={onMove}>
            {ticks.map((v) => (
              <g key={v}>
                <line x1={CH.l} x2={CH.w - CH.r} y1={y(v)} y2={y(v)} className="cp-gridline" />
                <text x={CH.l - 10} y={y(v) + 4} textAnchor="end" className="cp-axis">{mode === "gap" ? (v === 0 ? "0" : String(v)) : v}</text>
              </g>
            ))}
            {rounds.map((r, i) => (i % 2 === 0 || n < 12) && (
              <text key={r} x={x(r)} y={CH.h - 12} textAnchor="middle" className="cp-axis">{r}</text>
            ))}
            {hoverRound != null && <line x1={x(hoverRound)} x2={x(hoverRound)} y1={CH.t} y2={CH.h - CH.b} className="cp-cursor" />}
            {lines.map((l, idx) => {
              const c = colour.get(l.code) ?? "#5bc0be";
              const end = l.pts[l.pts.length - 1]!;
              return (
                <g key={`${mode}-${l.code}`} className="cp-line" style={css({ "--d": `${idx * 90}ms` })}>
                  <path d={l.d} pathLength={1} stroke={c} className="cp-path" />
                  <circle cx={x(end.r)} cy={y(end.v)} r={5} fill={c} className="cp-end" />
                  <text x={x(end.r) + 11} y={(labelY.get(l.code) ?? y(end.v)) + 4} fill={c} className="cp-endlabel">{l.code}</text>
                  {hoverRound != null && valueOf(l.code, hoverRound) != null && (
                    <circle cx={x(hoverRound)} cy={y(valueOf(l.code, hoverRound)!)} r={4.5} fill="#0b132b" stroke={c} strokeWidth={2.5} />
                  )}
                </g>
              );
            })}
          </svg>
          {hoverRound != null && (
            <div className={`cp-tip ${hover! > n * 0.6 ? "left" : ""}`} style={{ left: `${(x(hoverRound) / CH.w) * 100}%` }}>
              <strong>R{hoverRound} · {shortRace(data.rounds.find((r) => r.round === hoverRound)?.name ?? "")}</strong>
              {lines
                .map((l) => ({ code: l.code, v: valueOf(l.code, hoverRound) }))
                .filter((e): e is { code: string; v: number } => e.v != null)
                .sort((a, b) => (mode === "position" ? a.v - b.v : b.v - a.v))
                .map((e) => (
                  <span key={e.code}><i style={{ background: colour.get(e.code) }} />{e.code}<b>{mode === "position" ? `P${e.v}` : fmt(e.v)}</b></span>
                ))}
            </div>
          )}
        </div>

        <div className="cp-chips">
          <div className="cp-presets">
            {[3, 6, 10].map((k) => (
              <button key={k} type="button" onClick={() => setSelected(data.drivers.slice(0, k).map((d) => d.code))}>Top {k}</button>
            ))}
            <button type="button" onClick={() => setSelected([])}>Clear</button>
          </div>
          <div className="cp-chiplist">
            {data.drivers.map((d) => {
              const on = selected.includes(d.code);
              return (
                <button key={d.code} type="button" aria-pressed={on} className={on ? "on" : ""} style={css({ "--team": colour.get(d.code) ?? "#5bc0be" })} onClick={() => toggle(d.code)}>
                  <i />{d.code}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function mixWhite(hex: string, amount: number) {
  const h = hex.replace("#", "");
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `#${c.map((v) => Math.round(v + (255 - v) * amount).toString(16).padStart(2, "0")).join("")}`;
}

/* ------------------------------------------------------------------ */
/* results grid                                                        */
/* ------------------------------------------------------------------ */

function ResultsGrid({ input, data }: { input: SeasonInput; data: ChampionshipData }) {
  const [hot, setHot] = useState<string | null>(null);
  const lookup = useMemo(() => {
    const m = new Map<string, ResultRow>();
    for (const r of input.results) m.set(`${r.code}|${r.round}`, r);
    return m;
  }, [input.results]);
  const total = input.rounds.length;
  return (
    <section id="cp-grid" className="cp-section" aria-labelledby="cp-grid-title">
      <SectionHead icon={Flag} kicker="04 · Every race, every driver" title="Results grid">
        <div className="cp-legend" aria-label="Legend">
          <span><i className="g1" />Win</span>
          <span><i className="g2" />Podium</span>
          <span><i className="g3" />Points</span>
          <span><i className="g4" />Outside points</span>
          <span><i className="gr" />Retired</span>
        </div>
      </SectionHead>
      <span id="cp-grid-title" className="cp-sr">Results grid</span>
      <div className="cp-heat-scroll">
        <div className="cp-heat" style={css({ "--cols": total })}>
          <div className="cp-heat-row cp-heat-head">
            <span className="cp-heat-name">Driver</span>
            {input.rounds.map((r) => (
              <span key={r.round} title={r.name} className="cp-heat-round">{r.round}{r.sprint && <Zap size={9} />}</span>
            ))}
            <span className="cp-heat-total">Pts</span>
          </div>
          {data.drivers.map((d, ri) => (
            <div key={d.code} className={`cp-heat-row ${hot === d.code ? "hot" : ""}`} style={css({ "--team": teamInk(d.team) })} onMouseEnter={() => setHot(d.code)} onMouseLeave={() => setHot(null)}>
              <span className="cp-heat-name"><b>{ri + 1}</b><i />{d.code}</span>
              {input.rounds.map((r, ci) => {
                const res = lookup.get(`${d.code}|${r.round}`);
                const out = res ? retired(res) || res.finish == null : false;
                const fin = res?.finish ?? 99;
                const cls = !res ? "gx" : out ? "gr" : fin === 1 ? "g1" : fin <= 3 ? "g2" : fin <= 10 ? "g3" : "g4";
                const label = !res ? "" : out ? (res.status === "Did not start" ? "DNS" : "R") : res.finish;
                const tip = res
                  ? `${d.name} · ${r.name}\n${out ? res.status : `Finished P${res.finish}`}${res.grid ? ` from P${res.grid}` : ""} · ${res.points + res.sprintPoints} pts${res.sprintPoints ? ` (incl. ${res.sprintPoints} sprint)` : ""}`
                  : `${d.name} did not take part in ${r.name}`;
                return <span key={r.round} className={`cp-cell ${cls}`} title={tip} style={css({ "--i": ri + ci * 0.6 })}>{label}</span>;
              })}
              <span className="cp-heat-total">{fmt(d.points)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* records / boards                                                    */
/* ------------------------------------------------------------------ */

const BOARDS: { key: BoardKey; label: string; icon: LucideIcon; unit: string }[] = [
  { key: "wins", label: "Wins", icon: Trophy, unit: "wins" },
  { key: "podiums", label: "Podiums", icon: Medal, unit: "podiums" },
  { key: "poles", label: "Pole positions", icon: Target, unit: "poles" },
  { key: "fastest", label: "Fastest laps", icon: Timer, unit: "fastest laps" },
  { key: "sprintPoints", label: "Sprint points", icon: Zap, unit: "pts" },
  { key: "sprintWins", label: "Sprint wins", icon: Flame, unit: "wins" },
  { key: "gained", label: "Places gained", icon: TrendingUp, unit: "places" },
  { key: "top10", label: "Points finishes", icon: Flag, unit: "finishes" },
  { key: "avgFinish", label: "Average finish", icon: Gauge, unit: "avg" },
  { key: "avgGrid", label: "Average grid", icon: Activity, unit: "avg" },
  { key: "dnf", label: "Retirements", icon: ShieldAlert, unit: "DNFs" },
];

function Records({ input, driverInfo }: { input: SeasonInput; driverInfo: Map<string, ChampionshipData["drivers"][number]> }) {
  const [key, setKey] = useState<BoardKey>("wins");
  const boards = useMemo(() => new Map(BOARDS.map((b) => [b.key, boardFor(input, b.key)])), [input]);
  const active = BOARDS.find((b) => b.key === key)!;
  const rows = boards.get(key) ?? [];
  const best = rows[0];
  const worstValue = rows[rows.length - 1]?.value ?? 0;
  const ascending = key === "avgFinish" || key === "avgGrid";
  const widthOf = (v: number) => {
    if (!best) return 0;
    if (!ascending) return Math.max(4, (v / (best.value || 1)) * 100);
    const span = Math.max(0.001, Math.min(worstValue, 20) - best.value + 3);
    return Math.max(8, 100 - ((v - best.value) / span) * 70);
  };
  return (
    <section id="cp-records" className="cp-section" aria-labelledby="cp-records-title">
      <SectionHead icon={Medal} kicker="05 · Beyond points" title="Season records" />
      <span id="cp-records-title" className="cp-sr">Season records</span>
      <div className="cp-records">
        <div className="cp-rnav" role="tablist" aria-label="Season records">
          {BOARDS.map(({ key: k, label, icon: Icon }) => {
            const top = boards.get(k)?.[0];
            return (
              <button key={k} type="button" role="tab" aria-selected={key === k} className={key === k ? "on" : ""} onClick={() => setKey(k)}>
                <Icon size={17} strokeWidth={1.9} />
                <span>{label}</span>
                <b>{top?.display ?? "—"}</b>
              </button>
            );
          })}
        </div>
        <div className="cp-rpanel" role="tabpanel" key={key}>
          <div className="cp-rhead">
            <span><active.icon size={18} strokeWidth={2} /> {active.label}</span>
            <small>{ascending ? "Lower is better" : "Top 8"}</small>
          </div>
          {rows.length === 0 && <p className="cp-empty">Nobody has a mark here yet.</p>}
          {rows.slice(0, 8).map((r, i) => {
            const d = driverInfo.get(r.code);
            return (
              <div className="cp-rrow" key={r.code} style={css({ "--team": teamInk(d?.team ?? ""), "--i": i })}>
                <span className="cp-rpos">{i + 1}</span>
                <Face code={r.code} />
                <div className="cp-who">
                  <strong>{d?.name ?? r.code}</strong>
                  <span>{team(d?.team).short}</span>
                </div>
                <div className="cp-rbar"><i style={{ width: `${widthOf(r.value)}%` }} /></div>
                <b className="cp-rval">{r.display}</b>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* teammate duels                                                      */
/* ------------------------------------------------------------------ */

function Duels({ input, driverInfo }: { input: SeasonInput; driverInfo: Map<string, ChampionshipData["drivers"][number]> }) {
  const duels = useMemo(() => teammateDuels(input), [input]);
  return (
    <section id="cp-duels" className="cp-section" aria-labelledby="cp-duels-title">
      <SectionHead icon={Swords} kicker="06 · Inside the garage" title="Teammate battles" />
      <span id="cp-duels-title" className="cp-sr">Teammate battles</span>
      <div className="cp-duels">
        {duels.map((d, i) => {
          const t = team(d.team);
          const total = Math.max(1, d.pointsA + d.pointsB);
          const pa = (d.pointsA / total) * 100;
          const a = driverInfo.get(d.a);
          const b = driverInfo.get(d.b);
          const ca = teamInk(t.name);
          const cb = mixWhite(ca, 0.5);
          return (
            <article className="cp-duel" key={d.team} style={css({ "--team": ca, "--i": i })}>
              <header>
                {t.logoSvg && <img src={t.logoSvg} alt="" />}
                <strong>{t.name}</strong>
              </header>
              <div className="cp-duel-faces">
                <div><Face code={d.a} /><b>{(a?.name ?? d.a).split(" ").slice(-1)}</b><span>{fmt(d.pointsA)}</span></div>
                <Swords size={18} className="cp-vs" />
                <div className="r"><Face code={d.b} /><b>{(b?.name ?? d.b).split(" ").slice(-1)}</b><span>{fmt(d.pointsB)}</span></div>
              </div>
              <div className="cp-split"><i style={{ width: `${pa}%`, background: ca }} /><i style={{ width: `${100 - pa}%`, background: cb }} /></div>
              <dl>
                <div><dt>Race</dt><dd><b style={{ color: ca }}>{d.raceA}</b> – <b style={{ color: cb }}>{d.raceB}</b></dd></div>
                <div><dt>Qualifying</dt><dd><b style={{ color: ca }}>{d.qualiA}</b> – <b style={{ color: cb }}>{d.qualiB}</b></dd></div>
              </dl>
            </article>
          );
        })}
      </div>
    </section>
  );
}
