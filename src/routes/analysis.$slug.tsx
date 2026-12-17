import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "iconoir-react/regular";
import { z } from "zod";
import { SiteShell } from "@/components/site-shell";
import { RaceRecord } from "@/components/race-record";
import { RaceStory } from "@/components/race-story/race-story";
import { StakesStory } from "@/components/stakes-story";
import { OpeningLapStory } from "@/components/opening-lap-story";
import { RaceShapeStory } from "@/components/race-shape-story";
import { DecisiveLapStory } from "@/components/decisive-lap-story";
import { StrategyStory } from "@/components/strategy-story";
import { VerdictStory } from "@/components/verdict-story";
import { fmtDate } from "@/lib/format";
import { buildStakesFocus } from "@/lib/stakes";
import { getDecisiveLapEvidence, getOpeningEvidence, getRacePositionStory, getRaceShapeEvidence, getRaceStory, getVerdictEvidence, getWeekend } from "@/lib/f1.functions";
import { pageSeo } from "@/lib/seo";
import "@/analysis-report.css";

const weekendQuery = (slug: string) =>
  queryOptions({
    queryKey: ["weekend", slug],
    queryFn: () => getWeekend({ data: { slug } }),
    staleTime: 5 * 60_000,
  });

const storyQuery = (slug: string) =>
  queryOptions({
    queryKey: ["race-story", slug],
    queryFn: () => getRaceStory({ data: { slug } }),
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
    const [data, story] = await Promise.all([
      context.queryClient.ensureQueryData(weekendQuery(params.slug)),
      context.queryClient.ensureQueryData(storyQuery(params.slug)),
    ]);
    if (!data) throw notFound();
    return { name: data.name, story: story ? { headline: story.headline, dek: story.dek } : null };
  },
  head: ({ params, loaderData }) => pageSeo({
    title: loaderData?.story
      ? `${loaderData.name} 2026: ${loaderData.story.headline} | F1 InsightX`
      : `${loaderData?.name ?? "Grand Prix"} 2026 Race Analysis | F1 InsightX`,
    description: loaderData?.story?.dek ?? `Explore the ${loaderData?.name ?? "Grand Prix"} 2026 results, qualifying, tyre strategy, pit stops and lap pace with F1 InsightX race analysis.`,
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

function WeekendPage() {
  const { slug } = Route.useParams();
  const { data: weekend } = useSuspenseQuery(weekendQuery(slug));
  const { data: story } = useSuspenseQuery(storyQuery(slug));
  if (!story) return <ClassicReport key={slug} />;
  const w = weekend!;
  return (
    <SiteShell fullWidth>
      <div className="analysis-detail">
        <div className="report-wrap">
          <Link to="/analysis" className="report-back"><ArrowLeft width={17} height={17} /> All reports</Link>
          <RaceStory key={slug} w={w} story={story} />
          <ReportFooter slug={w.slug} />
        </div>
      </div>
    </SiteShell>
  );
}

function ReportFooter({ slug }: { slug: string }) {
  return (
    <div className="report-footer-links">
      <Link to="/vs" search={{ slug }}>
        Compare two drivers <ArrowRight width={16} height={16} />
      </Link>
      <Link to="/analysis">All reports <ArrowRight width={16} height={16} /></Link>
    </div>
  );
}

/** The evidence-scene layout for races without a written story. */
function ClassicReport() {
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

          <RaceRecord w={w} />

          <ReportFooter slug={w.slug} />
        </div>
      </div>
    </SiteShell>
  );
}
