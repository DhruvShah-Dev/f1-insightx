import { testing2027 } from "@/data/home-honours-2026";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CalendarClock, ChevronRight, Flag, Gauge, Layers, MapPinned, Radio, Route as RouteIcon, Sparkles, Timer, Trophy, TrendingUp, Wrench } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { RaceWeekCircuitExplorer } from "@/components/race-week-circuit-explorer";
import { fmtLapMs, fmtLapS } from "@/lib/format";
import { getChampionship, getRaceWeek } from "@/lib/f1.functions";
import { ChampionsPodium, Duels, PointsRace, Records, Reveal, SectionHead, StandingsBoard, StoryTiles, WinnersStrip, useSeason, type ChampionshipData } from "@/components/race-week-championship";
import { pageSeo } from "@/lib/seo";
import "./raceweek.css";

const raceWeekQuery = queryOptions({
  queryKey: ["race-week"],
  queryFn: () => getRaceWeek(),
  staleTime: 60_000,
  refetchInterval: 120_000,
  refetchOnWindowFocus: true,
});

const champQuery = queryOptions({
  queryKey: ["championship"],
  queryFn: () => getChampionship({ data: {} }),
  staleTime: 5 * 60_000,
});

export const Route = createFileRoute("/raceweek")({
  validateSearch: (search: Record<string, unknown>): { circuit?: string } => {
    const circuit = search["circuit"];
    return typeof circuit === "string" ? { circuit } : {};
  },
  loader: async ({ context }) => {
    await Promise.all([context.queryClient.ensureQueryData(raceWeekQuery), context.queryClient.ensureQueryData(champQuery)]);
  },
  head: () => pageSeo({
    title: "F1 Race Week: Track, Schedule and Predictions | F1 InsightX",
    description: "Explore the F1 circuit, session evidence, race results and season standings, with race week predictions when a new event is scheduled.",
    path: "/raceweek",
  }),
  component: RaceWeek,
});

function useClock() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function timeInZone(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone,
  }).format(new Date(iso));
}

function splitCountdown(target: string, now: number) {
  const seconds = Math.max(0, Math.floor((new Date(target).getTime() - now) / 1_000));
  return [
    ["days", Math.floor(seconds / 86_400)],
    ["hrs", Math.floor((seconds % 86_400) / 3_600)],
    ["min", Math.floor((seconds % 3_600) / 60)],
    ["sec", seconds % 60],
  ] as const;
}

function Clock({ target, now }: { target: string; now: number }) {
  if (!now) return <div className="rw-clock" aria-hidden>{["days", "hrs", "min", "sec"].map((u) => <div key={u}><b>--</b><span>{u}</span></div>)}</div>;
  return <div className="rw-clock" role="timer" aria-label="Countdown">
    {splitCountdown(target, now).map(([unit, value]) => <div key={unit}><b key={value} className="rw-tick">{String(value).padStart(2, "0")}</b><span>{unit}</span></div>)}
  </div>;
}

function TrackSection({ explorer, kicker }: { explorer: React.ReactNode; kicker: string }) {
  return <section className="rw-section" aria-labelledby="track-title">
    <SectionHead icon={MapPinned} kicker={kicker} title="Track explorer" note="Hover or tap a numbered corner to see its name. Pick any circuit on the calendar." />
    <Reveal className="rw-card rw-card-flush">{explorer}</Reveal>
  </section>;
}

function ChampionshipHub({ champ, intro }: { champ: ChampionshipData | null; intro: string }) {
  if (!champ) return null;
  return <ChampionshipHubInner champ={champ} intro={intro} />;
}

function ChampionshipHubInner({ champ, intro }: { champ: ChampionshipData; intro: string }) {
  const season = useSeason(champ);
  return <>
    <section className="rw-section" id="rw-champions" aria-labelledby="champions-title">
      <SectionHead icon={Trophy} kicker={intro} title={season.complete ? "The champions" : "Championship picture"} note={season.complete ? "Final classification after every round of the season." : `After round ${season.last} of ${champ.rounds.length}.`} />
      <ChampionsPodium data={champ} season={season} />
      <StoryTiles data={champ} season={season} />
    </section>
    <section className="rw-section" id="rw-standings" aria-labelledby="standings-title">
      <SectionHead icon={Layers} kicker="Standings" title="Full championship tables" note="Points, wins and last-round movement for every driver and constructor." />
      <Reveal className="rw-card"><StandingsBoard data={champ} season={season} /></Reveal>
    </section>
    <section className="rw-section" id="rw-race" aria-labelledby="race-title-hub">
      <SectionHead icon={TrendingUp} kicker="Points race" title="How the title was won" note="Cumulative points of the top six, round by round. Hover a name to isolate a line." />
      <PointsRace data={champ} season={season} />
    </section>
    <section className="rw-section" id="rw-calendar">
      <SectionHead icon={Flag} kicker="Round by round" title="Every winner, every weekend" note="Race winner per round. A spark marks a pole-to-win; a bolt marks a sprint weekend." />
      <WinnersStrip data={champ} season={season} />
    </section>
    <section className="rw-section" id="rw-records">
      <SectionHead icon={Sparkles} kicker="Season records" title="Leaderboards" note="Top five in every category, computed from the validated results." />
      <Records season={season} />
    </section>
    <section className="rw-section" id="rw-duels">
      <SectionHead icon={Gauge} kicker="Inside the garage" title="Teammate battles" note="Points, race and qualifying head-to-heads over shared rounds." />
      <Duels season={season} />
    </section>
  </>;
}

function RaceWeek() {
  const { data } = useSuspenseQuery(raceWeekQuery);
  const { data: champ } = useSuspenseQuery(champQuery);
  const { circuit } = Route.useSearch();
  const navigate = Route.useNavigate();
  const now = useClock();
  if (!data) return <SiteShell fullWidth><main className="rw-page"><p role="alert" className="rw-empty">Race week data is unavailable.</p></main></SiteShell>;

  const explorer = <RaceWeekCircuitExplorer
    current={data.circuit}
    currentPath={data.trackPath}
    season={data.season}
    selectedId={circuit}
    onSelect={(circuitId) => void navigate({ search: { circuit: circuitId } })}
  />;
  const orbs = <><div className="rw-orb rw-orb-a" aria-hidden /><div className="rw-orb rw-orb-b" aria-hidden /><div className="rw-grid-bg" aria-hidden /></>;

  if (data.seasonComplete) {
    const testingStart = "2027-02-24T07:00:00Z";
    return <SiteShell fullWidth><main className="rw-page">
      {orbs}
      <div className="rw-wrap">
        <header className="rw-hero">
          <div className="rw-hero-copy">
            <span className="rw-pill"><span className="rw-live" /> Season {data.season} · complete</span>
            <h1>Race <em>Week</em><span>Season wrap &amp; what’s next</span></h1>
            <p className="rw-subtitle">All {champ?.rounds.length ?? data.round} rounds are in the books. Explore every circuit, relive the title fight, then count down to {testing2027.venue}.</p>
            <nav className="rw-jump" aria-label="Sections">
              {([["#rw-next", Timer, "Next up"], ["#track-title", MapPinned, "Circuits"], ["#rw-champions", Trophy, "Champions"], ["#rw-standings", Layers, "Standings"], ["#rw-race", TrendingUp, "Points race"], ["#rw-records", Sparkles, "Records"]] as const).map(([href, Icon, label]) => <a key={href} href={href}><Icon size={14} strokeWidth={2.2} /> {label}</a>)}
            </nav>
          </div>
          <aside className="rw-next-card" id="rw-next">
            <span className="rw-chip"><CalendarClock size={14} /> Next up · Pre-season testing</span>
            <h2>{testing2027.venue}</h2>
            <p>{testing2027.location} · {testing2027.dates}</p>
            <Clock target={testingStart} now={now} />
            <a href={testing2027.source} target="_blank" rel="noreferrer">Official schedule <ChevronRight size={14} /></a>
          </aside>
        </header>

        <TrackSection explorer={explorer} kicker="01 / Circuit archive" />

        <section className="rw-section" aria-labelledby="final-race-title">
          <SectionHead icon={Flag} kicker="02 / Final race" title={data.raceName} />
          {data.lastCompleted?.slug ? <Reveal className="rw-callout"><div><Radio size={20} /><div><strong>Read the final race report</strong><span>Strategy, pace and the decisive moments from {data.circuit.name}.</span></div></div><Link to="/analysis/$slug" params={{ slug: data.lastCompleted.slug }}>Open report <ChevronRight size={16} /></Link></Reveal> : null}
        </section>

        <ChampionshipHub champ={champ} intro="03 / Championship" />

        <section className="rw-section" aria-labelledby="season-reports-title">
          <Reveal className="rw-callout rw-callout-wide"><div><Layers size={20} /><div><strong>Season archive</strong><span>Every 2026 race, told as a story with the data behind it.</span></div></div><span className="rw-callout-links"><Link to="/analysis">All reports <ChevronRight size={16} /></Link><Link to="/championship">Full championship <ChevronRight size={16} /></Link></span></Reveal>
        </section>
      </div>
    </main></SiteShell>;
  }

  const sessions = [...data.sessions].sort((a, b) => a.startISO.localeCompare(b.startISO));
  const nextSession = sessions.find((session) => new Date(session.startISO).getTime() > now);
  const qualifying = [...data.qualifyingPredictions].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const qualifyingResult = new Map(data.qualifyingResults.map((row) => [row.driverId, row]));
  const raceResult = new Map(data.raceResults.map((row) => [row.driverId, row]));
  const frozenRaceRank = new Map(data.frozenRaceRanks.map((row) => [row.driverId, row]));
  const raceStarted = now > 0 && new Date(data.scheduledAt).getTime() <= now;
  const race = [...data.projections].sort((a, b) =>
    (raceStarted ? frozenRaceRank.get(a.driverId)?.rank ?? a.projected ?? 99 : a.projected ?? 99) -
    (raceStarted ? frozenRaceRank.get(b.driverId)?.rank ?? b.projected ?? 99 : b.projected ?? 99),
  );
  const predictedPoleS = Math.min(...qualifying.map((row) => row.timeS ?? Infinity));
  const maxQualifyingGap = Math.max(0.1, ...qualifying.map((row) => row.timeS == null ? 0 : row.timeS - predictedPoleS));
  const latestPractice = [...sessions].reverse().find((session) => /^FP\d$/.test(session.code) && data.practicePace.some((row) => row.sessionCode === session.code));
  const practiceRows = data.practicePace.filter((row) => row.sessionCode === latestPractice?.code);
  const practiceBest = Math.min(...practiceRows.map((row) => row.bestLapS ?? Infinity));
  const practiceWorst = Math.max(...practiceRows.map((row) => row.bestLapS ?? 0));
  const previous = data.previous[0];
  const heroTarget = nextSession?.startISO ?? data.scheduledAt;

  return <SiteShell fullWidth><main className="rw-page">
    {orbs}
    <div className="rw-wrap">
      <header className="rw-hero">
        <div className="rw-hero-copy">
          <span className="rw-pill"><span className="rw-live" /> Round {data.round} of {data.season}</span>
          <h1>{data.raceName.replace(/ Grand Prix$/i, "")} <em>Grand Prix</em><span>{data.circuit.name} · {data.circuit.location ?? data.circuit.country}</span></h1>
          <nav className="rw-jump" aria-label="Sections">
            {([["#track-title", MapPinned, "Circuit"], ["#schedule-title", CalendarClock, "Schedule"], ["#quali-title", Timer, "Qualifying"], ["#race-title", Flag, "Race"], ["#evidence-title", Wrench, "Evidence"], ["#rw-champions", Trophy, "Championship"]] as const).map(([href, Icon, label]) => <a key={href} href={href}><Icon size={14} strokeWidth={2.2} /> {label}</a>)}
          </nav>
        </div>
        <aside className="rw-next-card">
          <span className="rw-chip"><Timer size={14} /> {nextSession ? `Next · ${nextSession.label}` : data.raceResults.length ? "Race complete" : "Weekend schedule complete"}</span>
          {nextSession || !data.raceResults.length ? <Clock target={heroTarget} now={now} /> : <h2>Results available</h2>}
          {nextSession ? <p>{timeInZone(nextSession.startISO, data.venueTimeZone)}</p> : null}
        </aside>
      </header>

      <TrackSection explorer={explorer} kicker="01 / The circuit" />

      <section className="rw-section" aria-labelledby="schedule-title">
        <SectionHead icon={CalendarClock} kicker="02 / The weekend" title="Session schedule" />
        {sessions.length ? <ol className="rw-timeline">
          {sessions.map((session, i) => {
            const started = now > 0 && new Date(session.startISO).getTime() <= now;
            const status = session.status === "complete" ? "Result available" : started ? "Data pending" : "Scheduled";
            return <Reveal as="li" key={session.code} delay={i * 50} className={`rw-session ${nextSession?.code === session.code ? "rw-next-session" : ""} ${session.status === "complete" ? "rw-done" : ""}`}>
              <span className="rw-session-code">{session.code}</span>
              <strong>{session.label}</strong>
              <span>{timeInZone(session.startISO, data.venueTimeZone)}<small>Venue time</small></span>
              <span>{now ? timeInZone(session.startISO) : "Local time loading"}<small>Your time</small></span>
              <em>{status}</em>
            </Reveal>;
          })}
        </ol> : <p className="rw-empty">Schedule pending · Race start {timeInZone(data.scheduledAt, data.venueTimeZone)}</p>}
      </section>

      <section className="rw-section" aria-labelledby="quali-title">
        <SectionHead icon={Timer} kicker="03 / One lap" title="Qualifying prediction" note={`Pre-session estimate${data.qualifyingPredictionGeneratedAt ? ` · ${timeInZone(data.qualifyingPredictionGeneratedAt, "UTC")}` : ""}${qualifying[0]?.qualityNote ? ` · ${qualifying[0].qualityNote}` : ""}`} />
        {qualifying.length ? <Reveal className="rw-card rw-forecast-list">
          {qualifying.map((row, index) => {
            const observed = qualifyingResult.get(row.driverId);
            const gap = row.timeS == null || !Number.isFinite(predictedPoleS) ? null : row.timeS - predictedPoleS;
            return <div className="rw-quali-row" key={row.driverId}>
              <span className="rw-rank">{row.rank ?? index + 1}</span><span className="rw-name"><strong>{row.name}</strong><small>{row.team}</small></span>
              <div className="rw-gap-cell"><span className="rw-gap-track"><i style={{ left: `${Math.min(100, Math.max(0, (gap ?? 0) / maxQualifyingGap * 100))}%` }} /></span><strong>{gap == null ? "—" : `+${gap.toFixed(3)}s`}</strong></div>
              <span className="rw-predicted-time">{fmtLapS(row.timeS)}</span><span className="rw-observed">{observed ? `Actual P${observed.position ?? "—"} · ${fmtLapMs(observed.timeMs)}` : ""}</span>
            </div>;
          })}
        </Reveal> : <p className="rw-empty">Qualifying projection pending.</p>}
      </section>

      <section className="rw-section" aria-labelledby="race-title">
        <SectionHead icon={Flag} kicker="04 / Race day" title="Race prediction & strategy" note={`Pre-race estimate${data.predictionGeneratedAt ? ` · ${timeInZone(data.predictionGeneratedAt, "UTC")}` : ""}`} />
        {race.length ? <Reveal className="rw-card rw-race-list">
          {race.map((row, index) => {
            const observed = raceResult.get(row.driverId);
            const strategy = data.strategy.find((item) => item.driverId === row.driverId);
            const frozen = frozenRaceRank.get(row.driverId);
            const rank = raceStarted ? frozen?.rank ?? row.projected : row.projected;
            return <div className="rw-race-row" key={row.driverId}>
              <span className="rw-rank">{rank ?? index + 1}</span><span className="rw-name"><strong>{row.name}</strong><small>{row.team}</small></span>
              <span className="rw-finish-band">{!raceStarted && row.low != null && row.high != null ? `P${row.low}–P${row.high}` : "Baseline rank"}<small>Finish range</small></span>
              <span className="rw-pit-window">{strategy?.windowStart != null && strategy.windowEnd != null ? `L${strategy.windowStart}–${strategy.windowEnd}` : "Pending"}<small>Estimated pit window</small>{strategy?.windowStart != null && strategy.windowEnd != null && data.trackReference ? <span className="rw-window-track"><i style={{ left: `${strategy.windowStart / data.trackReference.laps * 100}%`, width: `${(strategy.windowEnd - strategy.windowStart) / data.trackReference.laps * 100}%` }} /></span> : null}</span>
              <span className="rw-observed">{observed ? `Actual P${observed.position ?? "—"}` : ""}</span>
            </div>;
          })}
        </Reveal> : <p className="rw-empty">Race projection pending.</p>}
        {data.raceResults.length && previous?.slug && previous.round === data.round && previous.season === data.season ? <Link className="rw-analysis-link" to="/analysis/$slug" params={{ slug: previous.slug }}>Read race analysis <ChevronRight size={14} /></Link> : null}
      </section>

      <section className="rw-section rw-evidence" aria-labelledby="evidence-title">
        <SectionHead icon={Wrench} kicker="05 / Session evidence" title="What changed this weekend" note={latestPractice && practiceRows.length ? `${latestPractice.label} · Lap and speed observed · Long run and tyre fade derived` : undefined} />
        {latestPractice && practiceRows.length ? <Reveal className="rw-card rw-practice-table"><div className="rw-practice-head"><span>Driver</span><span>Best lap</span><span>Long run</span><span>Tyre fade</span><span>Top speed</span></div>
          {[...practiceRows].sort((a, b) => (a.bestLapS ?? 999) - (b.bestLapS ?? 999)).slice(0, 10).map((row) => <div className="rw-practice-row" key={row.driverId}>
            <strong>{row.name}</strong><span>{fmtLapS(row.bestLapS)}<i className="rw-practice-bar" style={{ width: `${row.bestLapS == null || !Number.isFinite(practiceBest) ? 0 : 100 - (row.bestLapS - practiceBest) / Math.max(0.001, practiceWorst - practiceBest) * 75}%` }} /></span><span>{fmtLapS(row.longRunS)}</span><span>{row.degradationS == null ? "—" : `${row.degradationS.toFixed(2)}s/lap`}</span><span>{row.topSpeedKph == null ? "—" : `${Math.round(row.topSpeedKph)} km/h`}</span>
          </div>)}
        </Reveal> : <p className="rw-empty">No validated practice data yet.</p>}
        {data.historicalMovement.length ? <Reveal className="rw-card rw-history-chart">
          <h3><RouteIcon size={18} /> {data.historicalRaceLabel}: grid to finish</h3>
          <div className="rw-history-rows">{data.historicalMovement.map((row) => {
            const gain = row.grid - row.finish;
            return <div key={row.driverId} className="rw-history-row"><span>{row.name}</span><span>P{row.grid} → P{row.finish}</span><strong className={gain > 0 ? "rw-gain" : ""}>{gain > 0 ? `+${gain}` : gain} places</strong><i style={{ width: `${Math.min(100, Math.abs(gain) / 19 * 100 + 8)}%` }} /></div>;
          })}</div>
        </Reveal> : null}
        {previous?.slug ? <p className="rw-history-link"><Link to="/analysis/$slug" params={{ slug: previous.slug }}>Previous {data.circuit.name} report <ChevronRight size={14} /></Link></p> : null}
      </section>

      <ChampionshipHub champ={champ} intro="06 / Championship" />
    </div>
  </main></SiteShell>;
}
