import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight } from "iconoir-react/regular";
import { z } from "zod";
import { SiteShell } from "@/components/site-shell";
import { CompoundLegend, LapTraceChart } from "@/components/telemetry";
import { StakesStory } from "@/components/stakes-story";
import { OpeningLapStory } from "@/components/opening-lap-story";
import { RaceShapeStory } from "@/components/race-shape-story";
import { DecisiveLapStory } from "@/components/decisive-lap-story";
import { StrategyStory } from "@/components/strategy-story";
import { VerdictStory } from "@/components/verdict-story";
import { buildCornerModel, CornerMap, CornerMapLegend } from "@/components/corner-profile";
import {
  DriverChips,
  PaceDots,
  PitTimeline,
  PositionRibbon,
  QualiGapBars,
} from "@/components/analysis-viz";
import { team } from "@/data/teams";
import { fmtDate, fmtDelta, fmtNum, titleCase } from "@/lib/format";
import { buildStakesFocus } from "@/lib/stakes";
import { getDecisiveLapEvidence, getOpeningEvidence, getRacePositionStory, getRaceShapeEvidence, getVerdictEvidence, getWeekend } from "@/lib/f1.functions";
import { pageSeo } from "@/lib/seo";
import "@/analysis-report.css";

const weekendQuery = (slug: string) =>
  queryOptions({
    queryKey: ["weekend", slug],
    queryFn: () => getWeekend({ data: { slug } }),
    staleTime: 5 * 60_000,
  });

export const Route = createFileRoute("/analysis/$slug")({
  validateSearch: z.object({
    driver: z.string().regex(/^[a-z]{3}$/i).optional(),
    compare: z.string().regex(/^[a-z]{3}$/i).optional().catch(undefined),
    t: z.coerce.number().int().min(0).max(300).optional().catch(undefined),
    lap: z.coerce.number().int().min(1).max(500).optional().catch(undefined),
    keylap: z.coerce.number().int().min(1).max(500).optional().catch(undefined),
    stint: z.string().regex(/^[a-z]{3}-\d{1,2}$/i).optional().catch(undefined),
  }),
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(weekendQuery(params.slug));
    if (!data) throw notFound();
    return { name: data.name };
  },
  head: ({ params, loaderData }) => pageSeo({
    title: `${loaderData?.name ?? "Grand Prix"} 2026 Race Analysis | F1 InsightX`,
    description: `Explore the ${loaderData?.name ?? "Grand Prix"} 2026 results, qualifying, tyre strategy, pit stops and lap pace with F1 InsightX race analysis.`,
    path: `/analysis/${encodeURIComponent(params.slug)}`,
    type: "article",
  }),
  errorComponent: ({ error }) => (
    <SiteShell fullWidth>
      <p role="alert" className="text-sm text-destructive">
        Weekend unavailable: {error instanceof Error ? error.message : String(error)}
      </p>
    </SiteShell>
  ),
  notFoundComponent: () => (
    <SiteShell fullWidth>
      <h1 className="text-2xl font-black uppercase italic">Weekend not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        No stored analysis matches this weekend.{" "}
        <Link to="/analysis" className="text-primary underline underline-offset-2">
          Back to all reports
        </Link>
      </p>
    </SiteShell>
  ),
  component: WeekendPage,
});

type Session = "quali" | "sprint" | "race";
type RaceView = "result" | "pace" | "tyres" | "pits" | "story" | "circuit";

const COMPOUND: Record<string, string> = {
  SOFT: "#e8002d",
  MEDIUM: "#ffd400",
  HARD: "#e8e8e8",
  INTERMEDIATE: "#43b02a",
  WET: "#0067ad",
};

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { k: T; l: string }[];
  value: T;
  onChange: (k: T) => void;
}) {
  return (
    <div className="report-segmented">
      {options.map((o) => (
        <button
          key={o.k}
          type="button"
          onClick={() => onChange(o.k)}
          aria-pressed={value === o.k}
          className={value === o.k ? "is-active" : ""}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={`report-panel ${className ?? ""}`}>{children}</section>;
}

const portraitAliases: Record<string, string> = { MAX: "ver", LIN: "arv" };
const portrait = (code?: string | null, full = false) => {
  if (!code) return null;
  const assetCode = portraitAliases[code.toUpperCase()] ?? code.toLowerCase();
  return `/assets/drivers/2026/${full ? "full-body/front" : "headshots"}/${assetCode}.${full ? "webp" : "png"}`;
};

function ReportDriverPhoto({ code, name, large = false }: { code?: string | null; name?: string | null; large?: boolean }) {
  const src = portrait(code, large);
  return src ? <img className={large ? "report-driver-hero" : "report-driver-thumb"} src={src} alt={name ?? code ?? "Driver"} loading={large ? "eager" : "lazy"} onError={(event) => { event.currentTarget.style.display = "none"; }} /> : null;
}

function StintBars({
  rows,
}: {
  rows: {
    code: string;
    team: string;
    compound: string | null;
    startLap: number | null;
    endLap: number | null;
  }[];
}) {
  const [active, setActive] = useState<string | null>(null);
  const maxLap = Math.max(1, ...rows.map((r) => r.endLap ?? 0));
  const byDriver = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = byDriver.get(r.code) ?? [];
    list.push(r);
    byDriver.set(r.code, list);
  }
  return (
    <div>
      <div className="space-y-1.5">
        {[...byDriver.entries()].map(([code, list], i) => (
          <div
            key={code}
            className="pw-ticker flex items-center gap-2"
            style={{ animationDelay: `${Math.min(i, 14) * 26}ms` }}
          >
            <span className="num w-10 text-[11px] font-black uppercase">{code}</span>
            <span
              className="inline-block h-3 w-0.5"
              style={{ backgroundColor: team(list[0]!.team).color }}
            />
            <div className="flex h-4 flex-1 overflow-hidden rounded-sm bg-secondary">
              {list
                .slice()
                .sort((a, b) => (a.startLap ?? 0) - (b.startLap ?? 0))
                .map((s) => {
                  const len = (s.endLap ?? 0) - (s.startLap ?? 0) + 1;
                  const key = `${code}-${s.startLap}-${s.compound}`;
                  return (
                    <button
                      key={key}
                      type="button"
                      onMouseEnter={() =>
                        setActive(
                          `${code} · ${titleCase(s.compound ?? "unknown")} · L${s.startLap}–L${s.endLap} · ${Math.max(len, 0)} laps`,
                        )
                      }
                      onMouseLeave={() => setActive(null)}
                      aria-label={`${code} ${s.compound ?? "unknown"} stint`}
                      className="h-full transition-opacity hover:opacity-80"
                      style={{
                        width: `${(Math.max(len, 0) / maxLap) * 100}%`,
                        backgroundColor: COMPOUND[(s.compound ?? "").toUpperCase()] ?? "#5a616b",
                      }}
                    />
                  );
                })}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 min-h-8 rounded border border-border bg-card/60 p-2">
        <p className="num text-[11px] text-muted-foreground">
          {active ?? "Hover a stint block for compound and lap window."}
        </p>
      </div>
    </div>
  );
}

function WeekendPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/analysis/$slug" });
  const { data } = useSuspenseQuery(weekendQuery(slug));
  const w = data!;
  const positionStory = useQuery({
    queryKey: ["race-position-story", slug],
    queryFn: () => getRacePositionStory({ data: { slug } }),
    staleTime: 5 * 60_000,
  });
  const openingEvidence = useQuery({
    queryKey: ["race-opening-evidence", slug],
    queryFn: () => getOpeningEvidence({ data: { slug } }),
    staleTime: 5 * 60_000,
  });

  const stakesFocus = buildStakesFocus(w.qualifying, w.classification);
  const stakesCodes = new Set([...w.qualifying.map((row) => row.code), ...w.classification.map((row) => row.code)]);
  const selectedStakesDriver = search.driver?.toUpperCase();
  const stakesDriver = selectedStakesDriver && stakesCodes.has(selectedStakesDriver)
    ? selectedStakesDriver
    : stakesFocus.code;
  const raceDrivers = [
    ...w.classification.map((row) => ({ code: row.code, name: row.name, grid: row.grid, finish: row.finish })),
    ...w.qualifying.filter((row) => !w.classification.some((result) => result.code === row.code)).map((row) => ({ code: row.code, name: row.name, grid: null, finish: null })),
  ];
  const gridOrder = raceDrivers.filter((row) => row.grid != null && row.grid > 0).sort((a, b) => a.grid! - b.grid!);
  const aIndex = gridOrder.findIndex((row) => row.code === stakesDriver);
  const rival = aIndex >= 0 ? (gridOrder[aIndex + 1] ?? gridOrder[aIndex - 1])?.code : null;
  const selectedCompare = search.compare?.toUpperCase();
  const compareDriver = selectedCompare && selectedCompare !== stakesDriver && raceDrivers.some((row) => row.code === selectedCompare)
    ? selectedCompare : rival && rival !== stakesDriver ? rival : raceDrivers.find((row) => row.code !== stakesDriver)?.code ?? null;
  const shapeEvidence = useQuery({
    queryKey: ["race-shape-evidence", slug, stakesDriver, compareDriver],
    queryFn: () => getRaceShapeEvidence({ data: { slug, drivers: [stakesDriver, compareDriver].filter((code): code is string => Boolean(code)) } }),
    staleTime: 5 * 60_000,
    enabled: Boolean(stakesDriver),
  });
  const verdictEvidence = useQuery({
    queryKey: ["race-verdict-evidence", slug, stakesDriver, compareDriver],
    queryFn: () => getVerdictEvidence({ data: { slug, drivers: [stakesDriver, compareDriver].filter((code): code is string => Boolean(code)) } }),
    staleTime: 5 * 60_000,
    enabled: Boolean(stakesDriver),
  });
  const decisiveEvidence = useQuery({
    queryKey: ["decisive-lap-evidence", slug, search.keylap, stakesDriver, compareDriver],
    queryFn: () => getDecisiveLapEvidence({ data: {
      slug, lap: search.keylap,
      drivers: [stakesDriver, compareDriver].filter((code): code is string => Boolean(code)),
    } }),
    staleTime: 5 * 60_000,
    enabled: Boolean(stakesDriver),
  });

  const available = useMemo(() => {
    const list: Session[] = [];
    if (w.classification.length || w.laps.length) list.push("race");
    if (w.qualifying.length) list.push("quali");
    if (w.sprint.length) list.push("sprint");
    return list;
  }, [w]);
  const [session, setSession] = useState<Session>(
    available.includes("race") ? "race" : (available[0] ?? "race"),
  );
  const [view, setView] = useState<RaceView>("result");
  const [resultMode, setResultMode] = useState<"table" | "ribbon">("table");
  const [hoverCorner, setHoverCorner] = useState<number | null>(null);

  const lapDrivers = useMemo(() => {
    const codes = [...new Set(w.laps.map((l) => l.code))];
    return codes
      .map((code) => ({
        code,
        team: w.classification.find((c) => c.code === code)?.team ?? null,
        pos: w.classification.find((c) => c.code === code)?.finish ?? 99,
      }))
      .sort((a, b) => (a.pos ?? 99) - (b.pos ?? 99));
  }, [w]);

  const [picked, setPicked] = useState<string[]>(() =>
    [...new Set(w.classification.slice(0, 3).map((r) => r.code))].filter(Boolean),
  );
  const toggle = (code: string) =>
    setPicked((p) => (p.includes(code) ? p.filter((x) => x !== code) : [...p, code].slice(-6)));

  const traceSeries = picked.map((code) => ({
    code,
    color: team(w.classification.find((c) => c.code === code)?.team).color,
    laps: w.laps
      .filter((l) => l.code === code)
      .map((l) => ({
        driverCode: l.code,
        lap: l.lap,
        lapTimeS: l.lapTimeS,
        paceDeltaS: l.paceDeltaS,
        fuelCorrectedDeltaS: l.fuelCorrectedDeltaS,
        compound: l.compound,
        stint: null,
        tyreAge: l.tyreAge,
      })),
  }));

  const winnerTeam = team(w.winner.team);
  const podium = [...w.classification].filter((row) => row.finish != null).sort((a, b) => (a.finish ?? 99) - (b.finish ?? 99)).slice(1, 3);
  const completedLaps = Math.max(0, ...w.classification.map((r) => r.laps ?? 0), ...w.laps.map((l) => l.lap), ...w.pits.map((p) => p.lap ?? 0));
  const raceLaps = Math.max(1, completedLaps);
  const label: Record<Session, string> = { quali: "Qualifying", sprint: "Sprint", race: "Race" };
  const cornerModel = useMemo(() => buildCornerModel(w.trackPath), [w.trackPath]);
  const cornerCounts = useMemo(() => {
    const counts = { Slow: 0, Medium: 0, Fast: 0 };
    for (const c of cornerModel?.corners ?? []) counts[c.type] += 1;
    return counts;
  }, [cornerModel]);
  const weatherSummary = useMemo(() => {
    if (!w.weather.length) return null;
    const avg = (values: (number | null)[]) => {
      const xs = values.filter((x): x is number => x != null);
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    };
    return {
      airC: avg(w.weather.map((x) => x.airC)),
      trackC: avg(w.weather.map((x) => x.trackC)),
      humidity: avg(w.weather.map((x) => x.humidity)),
      rainLaps: w.weather.filter((x) => x.rain).length,
      state: w.summary?.weather ?? w.weather.find((x) => x.state)?.state ?? null,
    };
  }, [w.weather, w.summary?.weather]);

  const raceViews: { k: RaceView; l: string }[] = [
    { k: "result", l: "Result" },
    ...(w.laps.length || w.pace.length ? [{ k: "pace" as const, l: "Pace" }] : []),
    ...(w.stints.length ? [{ k: "tyres" as const, l: "Tyres" }] : []),
    ...(w.pits.length ? [{ k: "pits" as const, l: "Pit stops" }] : []),
    ...(w.stories.length || w.statusPhases.length || w.weather.length
      ? [{ k: "story" as const, l: "Timeline" }]
      : []),
    { k: "circuit", l: "Circuit" },
  ];

  return (
    <SiteShell fullWidth>
      <div className="analysis-detail">
        <div className="report-wrap">
          <Link to="/analysis" className="report-back"><ArrowLeft width={17} height={17} /> All reports</Link>
          <header className="report-story-intro">
            <h1>{w.name}</h1>
            <p>Round {w.round} · {w.scheduledAt ? fmtDate(w.scheduledAt) : "Date TBC"} · {w.circuit}</p>
          </header>
          <StakesStory
            qualifying={w.qualifying}
            classification={w.classification}
            priorResults={w.priorResults}
            priorResultsAvailable={w.priorResultsAvailable}
            selectedCode={stakesDriver}
            onSelect={(code) => navigate({ search: (previous) => ({ ...previous, driver: code.toLowerCase() }) })}
            question={stakesFocus.question}
            round={w.round}
            sprintWeekend={w.sprintWeekend}
          />

          <OpeningLapStory
            evidence={openingEvidence.data ?? { window: null, positions: [], raceControl: [] }}
            checkpoint={positionStory.data ?? []}
            drivers={[
              ...w.classification.map((row) => ({ code: row.code, name: row.name, team: row.team, grid: row.grid })),
              ...w.qualifying.filter((row) => !w.classification.some((result) => result.code === row.code)).map((row) => ({ code: row.code, name: row.name, team: row.team, grid: null })),
            ]}
            selectedCode={stakesDriver}
            compareCode={compareDriver}
            selectedTime={search.t}
            onSelectDriver={(code) => navigate({ search: (previous) => ({ ...previous, driver: code.toLowerCase() }) })}
            onSelectCompare={(code) => navigate({ search: (previous) => ({ ...previous, compare: code.toLowerCase() }) })}
            onSelectTime={(t) => navigate({ search: (previous) => ({ ...previous, t }), replace: true })}
            loading={openingEvidence.isPending || positionStory.isPending}
          />
          <a className="race-shape-jump" href="#race-shape">Explore the full race →</a>
          <RaceShapeStory
            rows={positionStory.data ?? []}
            evidence={shapeEvidence.data ?? { gaps: [], pits: [], statuses: [], rain: [] }}
            drivers={raceDrivers}
            selectedCode={stakesDriver}
            compareCode={compareDriver}
            selectedLap={search.lap}
            onDriver={(code) => navigate({ search: (previous) => ({ ...previous, driver: code.toLowerCase() }) })}
            onCompare={(code) => navigate({ search: (previous) => ({ ...previous, compare: code.toLowerCase() }) })}
            onLap={(lap) => navigate({ search: (previous) => ({ ...previous, lap }), replace: true })}
            loading={positionStory.isPending || (Boolean(stakesDriver) && shapeEvidence.isPending)}
          />
          <DecisiveLapStory
            evidence={decisiveEvidence.data ?? { featuredLaps: [], selectedLap: null, traces: [], sectors: [] }}
            drivers={raceDrivers}
            selectedCode={stakesDriver}
            compareCode={compareDriver}
            onLap={(lap) => navigate({ search: (previous) => ({ ...previous, keylap: lap }) })}
            loading={Boolean(stakesDriver) && decisiveEvidence.isPending}
          />
          <StrategyStory
            stints={w.stints}
            pitCycles={w.pits}
            evidence={shapeEvidence.data ?? { gaps: [], pits: [], statuses: [], rain: [] }}
            drivers={raceDrivers}
            selectedCode={stakesDriver}
            compareCode={compareDriver}
            selectedStint={search.stint}
            onStint={(stint) => navigate({ search: (previous) => ({ ...previous, stint: stint.toLowerCase() }) })}
            onDriver={(code) => navigate({ search: (previous) => ({ ...previous, driver: code.toLowerCase(), stint: undefined }) })}
            onCompare={(code) => navigate({ search: (previous) => ({ ...previous, compare: code.toLowerCase(), stint: undefined }) })}
            loading={Boolean(stakesDriver) && shapeEvidence.isPending}
          />
          <VerdictStory
            drivers={[
              ...w.classification,
              ...w.qualifying.filter((row) => !w.classification.some((result) => result.code === row.code))
                .map((row) => ({ code: row.code, name: row.name, grid: null, finish: null, status: null, points: null })),
            ]}
            selectedCode={stakesDriver}
            compareCode={compareDriver}
            evidence={verdictEvidence.data ?? { overtakes: [], raceControl: [], radio: [], availability: { overtakes: false, raceControl: false, radio: false } }}
            onDriver={(code) => navigate({ search: (previous) => ({ ...previous, driver: code.toLowerCase() }) })}
            onCompare={(code) => navigate({ search: (previous) => ({ ...previous, compare: code.toLowerCase() }) })}
            loading={Boolean(stakesDriver) && verdictEvidence.isPending}
          />

          <section className="report-hero">
            <div className="report-hero-photo" aria-hidden="true"><ReportDriverPhoto code={w.winner.code} name={w.winner.name} large /></div>
            <div className="report-hero-main">
              <h2>{w.name}</h2>
              <p className="report-meta">Round {w.round} <span>·</span> {w.scheduledAt ? fmtDate(w.scheduledAt) : "Date TBC"} <span>·</span> {w.circuit}</p>
              <div className="report-winner">
                <span>Winner</span>
                <strong>{w.winner.name || w.winner.code}</strong>
                <div>{winnerTeam.logoPng && <img src={winnerTeam.logoPng} alt="" />}<span>{winnerTeam.name}</span></div>
              </div>
              {podium.length > 0 && <div className="report-podium">{podium.map((row) => {
                const t = team(row.team);
                return <div key={row.code}><span>P{row.finish}</span><ReportDriverPhoto code={row.code} name={row.name} /><strong>{row.name}</strong><span className="report-podium-team">{t.logoPng && <img src={t.logoPng} alt="" />}{t.name}</span></div>;
              })}</div>}
            </div>
            <div className="report-circuit">
              <CornerMap path={w.trackPath} className="report-circuit-map" highlightCorner={hoverCorner} />
              <span>{w.circuit}</span>
              {completedLaps > 0 && <strong>{completedLaps} laps</strong>}
            </div>
          </section>

          <div className="report-tabs">
            <div className="report-views">{session === "race" ? <Segmented options={raceViews} value={view} onChange={setView} /> : <span>{label[session]}</span>}</div>
            <div className="report-sessions"><Segmented options={available.map((s) => ({ k: s, l: label[s] }))} value={session} onChange={setSession} /></div>
          </div>

        {session === "quali" ? (
          <Panel className="mt-5">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <p className="label-xs">Qualifying</p>
                <h2 className="text-lg font-black uppercase italic">Gap to pole</h2>
              </div>
              <p className="num text-[10px] text-muted-foreground">hover a row for segments</p>
            </div>
            <QualiGapBars rows={w.qualifying} />
          </Panel>
        ) : null}

        {session === "sprint" ? (
          <Panel className="mt-5">
            <div className="mb-3">
              <p className="label-xs">Sprint</p>
              <h2 className="text-lg font-black uppercase italic">Grid to flag</h2>
            </div>
            <PositionRibbon
              rows={w.sprint.map((s) => ({
                code: s.code,
                name: s.name,
                team: s.team,
                start: s.grid,
                finish: s.finish,
                net: s.grid != null && s.finish != null ? s.grid - s.finish : null,
              }))}
            />
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {w.sprint
                .filter((s) => (s.points ?? 0) > 0)
                .map((s) => (
                  <div
                    key={s.code}
                    className="flex items-center justify-between rounded border border-border bg-background/40 px-2 py-1.5"
                    style={{ borderLeft: `3px solid ${team(s.team).color}` }}
                  >
                    <span className="num text-[11px] font-black uppercase">{s.code}</span>
                    <span className="num text-[11px] font-bold">{s.points} pts</span>
                  </div>
                ))}
            </div>
          </Panel>
        ) : null}

        {session === "race" ? (
          <div className="mt-5">
            {view === "result" ? (
              <Panel>
                <div className="report-section-head">
                  <div>
                    <h2>Race result</h2>
                    <p>Final classification{completedLaps > 0 ? ` · ${completedLaps} laps` : ""}</p>
                  </div>
                  <Segmented
                    options={[
                      { k: "table" as const, l: "Table" },
                      { k: "ribbon" as const, l: "Movement" },
                    ]}
                    value={resultMode}
                    onChange={setResultMode}
                  />
                </div>

                {resultMode === "ribbon" ? (
                  <PositionRibbon
                    rows={(w.positions.length
                      ? w.positions.map((p) => ({
                          code: p.code,
                          name: p.name,
                          team: p.team,
                          start: p.start,
                          finish: p.finish,
                          net: p.net,
                        }))
                      : w.classification.map((r) => ({
                          code: r.code,
                          name: r.name,
                          team: r.team,
                          start: r.grid,
                          finish: r.finish,
                          net: r.grid != null && r.finish != null ? r.grid - r.finish : null,
                        }))
                    ).filter((r) => r.start != null && r.finish != null)}
                  />
                ) : (
                  <div className="report-table-scroll">
                    <table className="report-table">
                      <thead className="bg-card/60">
                        <tr>
                          <th className="label-xs px-3 py-2">Fin</th>
                          <th className="label-xs px-3 py-2">Driver</th>
                          <th className="label-xs px-3 py-2">Team</th>
                          <th className="label-xs px-3 py-2 text-right">Grid</th>
                          <th className="label-xs px-3 py-2 text-right">Δ</th>
                          <th className="label-xs px-3 py-2 text-right">Laps</th>
                          <th className="label-xs px-3 py-2 text-right">Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {w.classification.map((r, i) => (
                          <tr
                            key={r.code}
                            className="pw-ticker border-t border-border/60 hover:bg-accent/40"
                            style={{ animationDelay: `${Math.min(i, 14) * 22}ms` }}
                          >
                            <td className="num px-3 py-2 text-xs text-muted-foreground">
                              {r.finish ?? titleCase(r.status)}
                            </td>
                            <td className="report-table-identity">
                              <span className="report-table-driver"><ReportDriverPhoto code={r.code} name={r.name} /><strong>{r.name}</strong></span>
                            </td>
                            <td className="report-table-team"><span className="report-team-content">{team(r.team).logoPng && <img className="report-table-logo" src={team(r.team).logoPng} alt="" />}<span>{team(r.team).name}</span></span></td>
                            <td className="num px-3 py-2 text-right text-xs">{r.grid ?? "—"}</td>
                            <td className="num px-3 py-2 text-right text-xs">
                              {r.grid != null && r.finish != null
                                ? fmtDelta(r.grid - r.finish, 0)
                                : "—"}
                            </td>
                            <td className="num px-3 py-2 text-right text-xs">{r.laps ?? "—"}</td>
                            <td className="num px-3 py-2 text-right text-xs font-bold">
                              {r.points ?? 0}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            ) : null}

            {view === "pace" ? (
              <div className="space-y-4">
                <Panel>
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="label-xs">Select up to six drivers</p>
                      <h2 className="text-lg font-black uppercase italic">Lap pace</h2>
                    </div>
                    <CompoundLegend />
                  </div>
                  <div className="report-driver-picker"><DriverChips drivers={lapDrivers} selected={picked} onToggle={toggle} /></div>
                  <div className="mt-3">
                    {traceSeries.some((s) => s.laps.length) ? (
                      <LapTraceChart series={traceSeries} />
                    ) : (
                      <p className="num py-8 text-center text-xs text-muted-foreground">
                        Select a driver to draw their laps.
                      </p>
                    )}
                  </div>
                </Panel>
                {w.pace.length ? (
                  <Panel>
                    <div className="mb-3">
                      <p className="label-xs">Fuel-corrected median</p>
                      <h2 className="text-lg font-black uppercase italic">True pace order</h2>
                    </div>
                    <PaceDots
                      rows={w.pace.map((p) => ({
                        ...p,
                        team: w.classification.find((c) => c.code === p.code)?.team ?? null,
                      }))}
                    />
                  </Panel>
                ) : null}
              </div>
            ) : null}

            {view === "tyres" ? (
              <Panel>
                <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="label-xs">Tyres</p>
                    <h2 className="text-lg font-black uppercase italic">Stint map</h2>
                  </div>
                  <CompoundLegend />
                </div>
                <StintBars rows={w.stints} />
              </Panel>
            ) : null}

            {view === "pits" ? (
              <Panel>
                <div className="mb-3">
                  <h2 className="text-lg font-black uppercase italic">Pit stops</h2>
                </div>
                <PitTimeline pits={w.pits} maxLap={raceLaps} />
              </Panel>
            ) : null}

            {view === "story" ? (
              <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
                {w.stories.length ? (
                  <Panel>
                    <div className="mb-3">
                      <h2 className="text-lg font-black uppercase italic">Race timeline</h2>
                    </div>
                    <ol className="space-y-3 border-l border-border pl-4">
                      {w.stories.map((s, i) => (
                        <li
                          key={`${s.lap}-${s.title}`}
                          className="pw-ticker relative"
                          style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
                        >
                          <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-primary" />
                          <p className="num text-[10px] uppercase text-muted-foreground">
                            {s.lap == null ? titleCase(s.phase) : `Lap ${s.lap}`}
                          </p>
                          <p className="text-xs font-bold uppercase">{s.title}</p>
                          {s.summary ? (
                            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                              {s.summary}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  </Panel>
                ) : null}
                <div className="space-y-4">
                  {w.statusPhases.length ? (
                    <Panel>
                      <p className="label-xs">Neutralisations</p>
                      <ul className="mt-2 space-y-1">
                        {w.statusPhases.map((p) => (
                          <li key={`${p.label}-${p.fromLap}`} className="flex items-baseline gap-2">
                            <span className="num w-16 text-[11px] text-muted-foreground">
                              L{p.fromLap}
                              {p.toLap !== p.fromLap ? `–${p.toLap}` : ""}
                            </span>
                            <span className="text-[11px] font-bold uppercase">
                              {titleCase(p.label)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </Panel>
                  ) : null}
                  {w.weather.length ? (
                    <Panel>
                      <p className="label-xs">Conditions</p>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {[
                          {
                            k: "Air °C",
                            v: fmtNum(
                              w.weather.reduce((a, x) => a + (x.airC ?? 0), 0) / w.weather.length,
                              1,
                            ),
                          },
                          {
                            k: "Track °C",
                            v: fmtNum(
                              w.weather.reduce((a, x) => a + (x.trackC ?? 0), 0) / w.weather.length,
                              1,
                            ),
                          },
                          { k: "Rain laps", v: String(w.weather.filter((x) => x.rain).length) },
                        ].map((x) => (
                          <div
                            key={x.k}
                            className="rounded border border-border bg-background/40 p-2"
                          >
                            <p className="label-xs">{x.k}</p>
                            <p className="num text-sm font-bold">{x.v}</p>
                          </div>
                        ))}
                      </div>
                    </Panel>
                  ) : null}
                  {w.summary?.paceFactor ||
                  w.summary?.strategyFactor ||
                  w.summary?.positionFactor ? (
                    <Panel>
                      <p className="label-xs">Key factors</p>
                      <ul className="mt-2 space-y-2">
                        {[
                          { k: "Pace", v: w.summary?.paceFactor },
                          { k: "Strategy", v: w.summary?.strategyFactor },
                          { k: "Position", v: w.summary?.positionFactor },
                        ]
                          .filter((x) => x.v)
                          .map((x) => (
                            <li key={x.k} className="text-[11px] leading-relaxed">
                              <span className="num font-black uppercase text-primary">{x.k}</span>{" "}
                              <span className="text-muted-foreground">{x.v}</span>
                            </li>
                          ))}
                      </ul>
                    </Panel>
                  ) : null}
                </div>
              </div>
            ) : null}

            {view === "circuit" ? (
              <Panel>
                <div className="mb-3">
                  <h2 className="text-lg font-black uppercase italic">{w.circuit}</h2>
                </div>
                <CornerMap
                  path={w.trackPath}
                  className="mx-auto h-[380px] w-full max-w-2xl"
                  highlightCorner={hoverCorner}
                />
                <div className="mt-3">
                  <CornerMapLegend />
                </div>
                <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_0.9fr]">
                  <div>
                    <p className="label-xs">Corner mix</p>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {[
                        { label: "Slow", value: cornerCounts.Slow },
                        { label: "Medium", value: cornerCounts.Medium },
                        { label: "Fast", value: cornerCounts.Fast },
                      ].map((x) => (
                        <div
                          key={x.label}
                          className="rounded border border-border bg-background/40 p-2"
                        >
                          <p className="label-xs">{x.label}</p>
                          <p className="num text-xl font-black">{x.value}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 max-h-56 space-y-1 overflow-auto pr-1">
                      {cornerModel?.corners.map((c) => (
                        <button
                          key={c.number}
                          type="button"
                          onMouseEnter={() => setHoverCorner(c.number)}
                          onFocus={() => setHoverCorner(c.number)}
                          onMouseLeave={() => setHoverCorner(null)}
                          onBlur={() => setHoverCorner(null)}
                          className="flex w-full items-center justify-between rounded border border-border bg-background/30 px-2 py-1.5 text-left transition-colors hover:border-primary hover:bg-accent/40"
                        >
                          <span className="flex items-center gap-2">
                            <span className="num flex size-6 items-center justify-center rounded-full border border-border text-[10px] font-black">
                              {c.number}
                            </span>
                            <span className="text-xs font-bold uppercase">Sector {c.sector}</span>
                          </span>
                          <span className="num text-[10px] uppercase text-muted-foreground">
                            {c.type} · {c.direction}
                          </span>
                        </button>
                      )) ?? (
                        <p className="num text-[11px] text-muted-foreground">
                          No corner model available for this circuit.
                        </p>
                      )}
                    </div>
                  </div>

                  {weatherSummary ? (
                    <div>
                      <p className="label-xs">Race conditions</p>
                      {weatherSummary.state ? (
                        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                          {weatherSummary.state}
                        </p>
                      ) : null}
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        {[
                          {
                            k: "Air",
                            v:
                              weatherSummary.airC != null
                                ? `${fmtNum(weatherSummary.airC, 1)} C`
                                : "N/A",
                          },
                          {
                            k: "Track",
                            v:
                              weatherSummary.trackC != null
                                ? `${fmtNum(weatherSummary.trackC, 1)} C`
                                : "N/A",
                          },
                          {
                            k: "Humidity",
                            v:
                              weatherSummary.humidity != null
                                ? `${fmtNum(weatherSummary.humidity, 0)}%`
                                : "N/A",
                          },
                          { k: "Rain laps", v: String(weatherSummary.rainLaps) },
                        ].map((x) => (
                          <div
                            key={x.k}
                            className="rounded border border-border bg-background/40 p-2"
                          >
                            <p className="label-xs">{x.k}</p>
                            <p className="num text-sm font-bold">{x.v}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </Panel>
            ) : null}
          </div>
        ) : null}

        <div className="report-footer-links">
          <Link to="/vs" search={{ slug: w.slug }}>
            Compare two drivers <ArrowRight width={16} height={16} />
          </Link>
          <Link to="/analysis">All reports <ArrowRight width={16} height={16} /></Link>
        </div>
        </div>
      </div>
    </SiteShell>
  );
}
