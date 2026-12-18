import {
  constructorStandings,
  driverStandings,
  nextRace,
  qualiProjection,
  raceReports as staticRaceReports,
  raceClassifications,
  raceQualifying,
  seasonState,
} from "@/data/season";
import { fallbackQualifyingPredictions } from "@/data/race-week-qualifying";
import { team } from "@/data/teams";
import championshipSeason from "@/data/championship-2026.json";
import { localTrackPathForCircuit } from "@/data/track-paths";
import { historicalVegas2025, localRaceWeekSessions, trackReferenceFor } from "@/data/race-week-reference";

const DRIVER_ID_BY_CODE: Record<string, string> = {
  ALB: "albon",
  ALO: "alonso",
  ANT: "antonelli",
  BEA: "bearman",
  BOR: "bortoleto",
  BOT: "bottas",
  COL: "colapinto",
  GAS: "gasly",
  HAD: "hadjar",
  HAM: "hamilton",
  HUL: "hulkenberg",
  LAW: "lawson",
  LEC: "leclerc",
  LIN: "arvid_lindblad",
  NOR: "norris",
  OCO: "ocon",
  PER: "perez",
  PIA: "piastri",
  RUS: "russell",
  SAI: "sainz",
  STR: "stroll",
  TSU: "tsunoda",
  VER: "max_verstappen",
};

const codeToDriverId = (code: string) =>
  DRIVER_ID_BY_CODE[code.toUpperCase()] ?? code.toLowerCase();

const driverName = (code: string) => driverStandings.find((d) => d.code === code)?.name ?? code;

const constructorName = (key: string) => team(key).name;
const fallbackCircuitId = nextRace.circuitId;
const fallbackCircuitLocation = nextRace.location;
const fallbackRaceId = `${seasonState.season}-${String(nextRace.round).padStart(2, "0")}-${fallbackCircuitId}`;

export function fallbackSeasonTelemetry() {
  return {
    season: seasonState.season,
    standingsRound: seasonState.resultsThrough.round,
    constructorRound: seasonState.resultsThrough.round,
    drivers: driverStandings.map((d) => ({
      driverCode: d.code,
      driverName: d.name,
      team: constructorName(d.team),
      constructorName: constructorName(d.team),
      position: d.pos,
      points: d.points,
      wins: d.wins,
      standingsRound: seasonState.resultsThrough.round,
      qualiGapS: null,
      qualiSamples: null,
      racePaceDeltaS: null,
      consistencyS: null,
      degS: null,
      avgFieldRank: null,
      bestLapS: null,
      lapSamples: null,
    })),
    constructors: constructorStandings.map((c) => ({
      id: c.team,
      name: constructorName(c.team),
      position: c.pos,
      points: c.points,
      wins: c.wins,
    })),
    raceOptions: staticRaceReports.map((r) => ({
      id: r.slug,
      round: r.round,
      name: r.name,
      circuit: r.circuit,
    })),
  };
}

export function fallbackRaceWeek() {
  const sortedProjection = qualiProjection.slice().sort((a, b) => a.pos - b.pos);
  return {
    season: seasonState.season,
    round: nextRace.round,
    raceId: fallbackRaceId,
    raceName: nextRace.name,
    officialName: null,
    scheduledAt: nextRace.raceStartISO,
    seasonComplete: nextRace.seasonComplete,
    sprintWeekend: nextRace.sprintWeekend,
    circuit: {
      id: fallbackCircuitId,
      name: nextRace.circuit,
      location: fallbackCircuitLocation,
      country: nextRace.country,
      lengthKm: nextRace.lapKm,
      highSpeedBias: null,
      overtakeDifficulty: null,
      degBias: null,
    },
    trackPath: localTrackPathForCircuit(fallbackCircuitId),
    trackReference: trackReferenceFor(fallbackCircuitId, seasonState.season),
    venueTimeZone: nextRace.timeZone,
    sessions: localRaceWeekSessions(nextRace.round),
    predictionGeneratedAt: seasonState.snapshotISO,
    qualifyingPredictionGeneratedAt: seasonState.snapshotISO,
    practicePace: [],
    qualifyingResults: [],
    raceResults: [],
    frozenRaceRanks: sortedProjection.map((d) => ({ driverId: codeToDriverId(d.code), rank: d.pos, rationale: null })),
    historicalMovement: String(fallbackCircuitId) === "vegas" ? historicalVegas2025 : [],
    historicalRaceLabel: String(fallbackCircuitId) === "vegas" ? "2025 Las Vegas Grand Prix" : null,
    archetype: sortedProjection.length ? "track-position-dominant" : null,
    strategyDifficulty: sortedProjection.length ? "medium" : null,
    weather: null,
    lastCompleted: {
      slug: staticRaceReports[0]?.slug ?? null,
      name: seasonState.resultsThrough.name,
      round: seasonState.resultsThrough.round,
    },
    drivers: sortedProjection.map((d) => ({
      driverId: codeToDriverId(d.code),
      code: d.code,
      name: d.name,
      team: constructorName(d.team),
      oneLapS: null,
      oneLapGapS: d.delta === "pole" || d.delta === "-" ? 0 : null,
      longRunS: null,
      longRunGapS: null,
      degS: null,
      readiness: d.conf,
      confidence: d.conf,
      projectedFinish: d.pos,
      summary: `${d.name} is ranked P${d.pos} in the committed local projection snapshot.`,
    })),
    constructors: constructorStandings.map((c) => ({
      id: c.team,
      name: constructorName(c.team),
      readiness: Math.max(0, Math.min(1, 1 - (c.pos - 1) / 10)),
      summary: `${constructorName(c.team)} is P${c.pos} in the committed constructor snapshot.`,
    })),
    strategy: sortedProjection.slice(0, 10).map((d) => ({
      driverId: codeToDriverId(d.code),
      code: d.code,
      name: d.name,
      team: constructorName(d.team),
      stops: 1,
      primary: "TBC",
      secondary: "TBC",
      windowStart: nextRace.pitWindowStart || null,
      windowEnd: nextRace.pitWindowEnd || null,
      degRisk: "baseline",
      confidence: d.conf,
      rationale: "Estimated pit window from the local race week snapshot; compounds pending session data.",
    })),
    projections: sortedProjection.map((d) => ({
      driverId: codeToDriverId(d.code),
      code: d.code,
      name: d.name,
      team: constructorName(d.team),
      projected: d.pos,
      low: d.pos,
      high: Math.min(sortedProjection.length, d.pos + 3),
      winProb: d.pos === 1 ? 0.3 : Math.max(0.01, 0.12 - d.pos * 0.01),
      podiumProb: d.pos <= 3 ? 0.7 : Math.max(0.02, 0.4 - d.pos * 0.03),
      confidence: d.conf,
    })),
    qualifyingPredictions: fallbackQualifyingPredictions
      .slice()
      .sort((a, b) => a.rank - b.rank)
      .map((d) => ({
        driverId: d.driverId,
        code: d.code,
        name: d.name,
        team: d.constructorId,
        rank: d.rank,
        timeS: d.timeS,
        gapS: d.gapS,
        recentGapS: d.recentGapS,
        sameCircuitGapS: d.sameCircuitGapS,
        constructorGapS: d.constructorGapS,
        raceWeekDeltaGapS: d.raceWeekDeltaGapS,
        driverDeltaS: d.driverDeltaS,
        constructorDeltaS: d.constructorDeltaS,
        formBiasScore: d.formBiasScore,
        trackFitGapS: d.trackFitGapS,
        sourceUsefulnessScore: d.sourceUsefulnessScore,
        sourceUsefulnessRank: d.sourceUsefulnessRank,
        qualityNote: d.qualityNote,
        missingFlags: d.missingFlags,
        mode: d.mode,
        modeLabel: d.modeLabel,
        sourceLabel: d.sourceLabel,
      })),
    championship: driverStandings.slice(0, 6).map((d) => ({
      code: d.code,
      name: d.name,
      team: constructorName(d.team),
      position: d.pos,
      points: d.points,
      wins: d.wins,
    })),
    storylines: [
      {
        headline: "Local snapshot mode",
        body: "This view is using the last validated committed data snapshot.",
        type: "data_source",
        confidence: "fallback",
        sourceTitle: null,
        sourceUrl: null,
      },
    ],
    previous: [],
  };
}

export function fallbackRaceReports() {
  return {
    reports: staticRaceReports.map((r) => ({
      slug: r.slug,
      round: r.round,
      name: r.name,
      circuit: r.circuit,
      dateISO: r.dateISO,
      winnerCode: r.winner.code,
      winnerName: r.winner.name,
      winnerTeam: constructorName(r.winner.team),
      podium: r.stints.map((s) => s.code).slice(0, 3),
      strategy: r.strategy,
      compoundPath: null,
      raceShape: "local snapshot",
      story: r.lede,
      weather: null,
      paceFactor: r.keyReads[0]?.note ?? null,
      strategyFactor: r.strategy,
      positionFactor: null,
      confidence: "fallback",
      weakestAssumption:
        "Committed static fallback; regenerate or connect Supabase for source-backed reports.",
    })),
  };
}

export function fallbackWeekendIndex(season = seasonState.season) {
  return {
    season,
    weekends: [...(nextRace.seasonComplete ? [] : [{
      raceId: fallbackRaceId,
      round: nextRace.round,
      name: nextRace.name,
      circuitId: fallbackCircuitId,
      circuit: nextRace.circuit,
      scheduledAt: nextRace.raceStartISO,
      sprintWeekend: nextRace.sprintWeekend,
      slug: null,
      resultsOnly: false,
      winnerCode: null,
      winnerName: null,
      winnerTeam: null,
      podium: [],
      strategy: null,
      raceShape: null,
      story: null,
      hasQuali: false,
      hasSprint: false,
      hasRace: false,
    }]), ...staticRaceReports.map((r) => ({
      raceId: r.slug,
      round: r.round,
      name: r.name,
      circuitId: r.circuit.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      circuit: r.circuit,
      scheduledAt: r.dateISO,
      sprintWeekend: false,
      slug: r.slug,
      resultsOnly: true,
      winnerCode: r.winner.code,
      winnerName: r.winner.name,
      winnerTeam: constructorName(r.winner.team),
      podium: r.stints.map((s) => s.code).slice(0, 3),
      strategy: r.strategy,
      raceShape: "local snapshot",
      story: r.lede,
      hasQuali: false,
      hasSprint: false,
      hasRace: true,
    }))],
  };
}

export function fallbackRaceReport(slug: string) {
  const row = staticRaceReports.find((r) => r.slug === slug);
  if (!row) return { report: null, stints: [], positions: [] };
  const report = fallbackRaceReports().reports.find((r) => r.slug === row.slug)!;
  return {
    report,
    stints: row.stints.map((s, index) => ({
      driver: s.code,
      team: constructorName(s.team),
      stint: index + 1,
      compound: s.plan.slice(0, 1),
      startLap: null,
      endLap: null,
      length: null,
      medianLapS: null,
      degS: null,
    })),
    positions: row.stints.map((s, index) => ({
      driver: s.code,
      team: constructorName(s.team),
      start: null,
      finish: index + 1,
      net: null,
    })),
  };
}

export function fallbackWeekend(slug: string) {
  const report = fallbackRaceReport(slug).report;
  if (!report) return null;
  return {
    slug: report.slug,
    resultsOnly: true,
    raceId: report.slug,
    name: report.name,
    season: seasonState.season,
    round: report.round,
    circuitId: report.circuit.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    dateISO: report.dateISO,
    scheduledAt: report.dateISO,
    circuit: report.circuit,
    sprintWeekend: false,
    quality: null,
    lapsAnalysed: 0,
    trackPath: null,
    winner: {
      code: report.winnerCode,
      name: report.winnerName,
      team: report.winnerTeam,
    },
    summary: {
      podium: report.podium,
      raceShape: report.raceShape,
      story: report.story,
      weather: report.weather,
      strategy: report.strategy,
      compoundPath: report.compoundPath,
      confidence: report.confidence,
      weakestAssumption: report.weakestAssumption,
      paceFactor: report.paceFactor,
      strategyFactor: report.strategyFactor,
      positionFactor: report.positionFactor,
    },
    qualifying: (raceQualifying[slug] ?? []).map((row) => ({
      ...row,
      position: row.position ?? 0,
      bestMs: row.q3Ms ?? row.q2Ms ?? row.q1Ms,
      gapMs: null,
      segment: row.q3Ms != null ? "Q3" : row.q2Ms != null ? "Q2" : "Q1",
    })),
    sprint: [],
    classification: raceClassifications[slug] ?? report.podium.map((code, index) => ({
      code,
      name: driverName(code),
      team: report.winnerTeam,
      grid: null,
      finish: index + 1,
      status: "classified",
      laps: null,
      points: index === 0 ? 25 : index === 1 ? 18 : 15,
      fastestLapRank: null,
    })),
    priorResults: [],
    priorResultsAvailable: false,
    positions: [],
    pace: [],
    stints: fallbackRaceReport(slug).stints.map((s) => ({
      code: s.driver,
      name: driverName(s.driver),
      team: s.team,
      stint: s.stint,
      compound: s.compound,
      startLap: s.startLap,
      endLap: s.endLap,
      length: s.length,
      medianS: s.medianLapS,
      bestS: null,
      degS: s.degS,
      quality: null,
      note: "Local snapshot; timing and compound provenance are unavailable.",
    })),
    pits: [],
    stories: [
      {
        lap: null,
        phase: "result",
        title: "Local snapshot report",
        summary: report.story,
        drivers: null,
        metric: null,
        impact: null,
        confidence: report.confidence,
      },
    ],
    statusPhases: [],
    weather: [],
    laps: [],
  };
}

export function fallbackChampionship(season = seasonState.season) {
  const leader = driverStandings[0]?.points ?? 0;
  const dataset = championshipSeason;
  const rounds = dataset.rounds.map((r) => ({
    round: r.round,
    name: r.name,
    circuit: r.circuit,
    sprint: r.sprint,
    date: r.date,
  }));
  const results = dataset.results.map((r) => ({ ...r, team: constructorName(r.team) }));
  const stats = new Map<string, { podiums: number; top10: number; dnf: number; starts: number; best: number | null; grid: number; fin: number; counted: number; sprintPts: number; gained: number; lost: number; laps: number }>();
  for (const r of results) {
    const a = stats.get(r.code) ?? { podiums: 0, top10: 0, dnf: 0, starts: 0, best: null, grid: 0, fin: 0, counted: 0, sprintPts: 0, gained: 0, lost: 0, laps: 0 };
    a.starts += 1;
    a.laps += r.laps ?? 0;
    a.sprintPts += r.sprintPoints;
    if (r.finish != null) {
      if (r.finish <= 3) a.podiums += 1;
      if (r.finish <= 10) a.top10 += 1;
      a.best = a.best == null ? r.finish : Math.min(a.best, r.finish);
      a.fin += r.finish;
      if (r.grid != null) {
        a.grid += r.grid;
        a.counted += 1;
        const net = r.grid - r.finish;
        if (net > 0) a.gained += net;
        else a.lost += -net;
      }
    }
    if (r.status === "Retired") a.dnf += 1;
    stats.set(r.code, a);
  }
  return {
    season,
    round: seasonState.resultsThrough.round,
    drivers: driverStandings.map((d) => {
      const a = stats.get(d.code);
      return {
        code: d.code,
        name: d.name,
        driverId: codeToDriverId(d.code),
        team: constructorName(d.team),
        position: d.pos,
        points: d.points,
        gapToLeader: d.points - leader,
        wins: d.wins,
        podiums: a?.podiums ?? 0,
        top10: a?.top10 ?? 0,
        dnf: a?.dnf ?? 0,
        starts: a?.starts ?? seasonState.resultsThrough.round,
        bestFinish: a?.best ?? null,
        avgGrid: a?.counted ? a.grid / a.counted : null,
        avgFinish: a?.counted ? a.fin / a.counted : null,
        sprintPoints: a?.sprintPts ?? 0,
        raceLapsCompleted: a?.laps ?? 0,
        sprintLapsCompleted: 0,
        lapsCompleted: a?.laps ?? 0,
        positionsGained: a?.gained ?? 0,
        positionsLost: a?.lost ?? 0,
        netPositions: (a?.gained ?? 0) - (a?.lost ?? 0),
        lapsLed: null,
        overtakes: null,
      };
    }),
    constructors: constructorStandings.map((c) => ({
      id: c.team,
      name: constructorName(c.team),
      position: c.pos,
      points: c.points,
      wins: c.wins,
    })),
    progression: dataset.progression.map((p) => ({
      round: p.round,
      entries: p.entries.map((e) => ({ code: e.code, points: e.points, position: e.position })),
    })),
    constructorProgression: dataset.constructorProgression.map((p) => ({
      round: p.round,
      entries: p.entries.map((e) => ({ id: e.id, name: constructorName(e.id), points: e.points })),
    })),
    rounds,
    results,
    winnersByRound: staticRaceReports.map((r) => ({
      round: r.round,
      name: r.name,
      circuit: r.circuit,
      winnerCode: r.winner.code,
      winnerTeam: constructorName(r.winner.team),
    })),
  };
}

export function fallbackHeadToHead(slug: string, a: string, b: string) {
  const weekend = fallbackWeekend(slug);
  if (!weekend) return null;
  const entrants = driverStandings.map((d) => ({
    code: d.code,
    name: d.name,
    team: constructorName(d.team),
  }));
  const pick = (code: string) =>
    entrants.find((e) => e.code === code.toUpperCase()) ?? {
      code: code.toUpperCase(),
      name: code.toUpperCase(),
      team: "",
    };

  return {
    slug: weekend.slug,
    name: weekend.name,
    resultsOnly: true,
    round: weekend.round,
    season: weekend.season,
    circuit: weekend.circuit,
    sprintWeekend: false,
    trackPath: null,
    codes: [a.toUpperCase(), b.toUpperCase()] as [string, string],
    quali: [null, null],
    sprint: [null, null],
    race: [pick(a), pick(b)].map((d, index) => ({
      code: d.code,
      name: d.name,
      team: d.team,
      grid: null,
      finish: index + 1,
      status: "fallback",
      laps: null,
      points: null,
      fastestLapRank: null,
    })),
    positions: [null, null],
    pace: [null, null],
    stints: [[], []],
    pits: [[], []],
    laps: [[], []],
    traffic: [
      {
        code: a.toUpperCase(),
        cleanAirLaps: 0,
        trafficLaps: 0,
        uncertainLaps: 0,
        cleanAirPaceS: null,
        trafficPaceS: null,
        dirtyAirCostS: null,
        worstDirtyAirS: null,
      },
      {
        code: b.toUpperCase(),
        cleanAirLaps: 0,
        trafficLaps: 0,
        uncertainLaps: 0,
        cleanAirPaceS: null,
        trafficPaceS: null,
        dirtyAirCostS: null,
        worstDirtyAirS: null,
      },
    ] as [
      {
        code: string;
        cleanAirLaps: number;
        trafficLaps: number;
        uncertainLaps: number;
        cleanAirPaceS: null;
        trafficPaceS: null;
        dirtyAirCostS: null;
        worstDirtyAirS: null;
      },
      {
        code: string;
        cleanAirLaps: number;
        trafficLaps: number;
        uncertainLaps: number;
        cleanAirPaceS: null;
        trafficPaceS: null;
        dirtyAirCostS: null;
        worstDirtyAirS: null;
      },
    ],
    trafficLaps: [[], []] as [[], []],
    positionLaps: [[], []] as [[], []],
    swings: [],
    cornerComparisons: [],
    sectorBests: {} as Record<string, [number | null, number | null][]>,
    statusPhases: [],
    entrants,
  };
}

export function fallbackPicksBoard(season = seasonState.season) {
  const finalRace = raceClassifications[fallbackRaceId] ?? [];
  const finalQualifying = raceQualifying[fallbackRaceId] ?? [];
  const finishingDriver = (position: number) => {
    const code = finalRace.find((row) => row.finish === position)?.code;
    return code ? codeToDriverId(code) : null;
  };
  return {
    season,
    entrants: driverStandings.map((d) => ({
      driverId: codeToDriverId(d.code),
      code: d.code,
      name: d.name,
      team: constructorName(d.team),
      standingPosition: d.pos,
      points: d.points,
      wins: d.wins,
      odds: Math.round((1 + d.pos * 0.7) * 10) / 10,
    })),
    standingsRound: seasonState.resultsThrough.round,
    challenges: [
      {
        raceId: fallbackRaceId,
        season,
        round: nextRace.round,
        raceName: nextRace.name,
        circuit: nextRace.circuit,
        circuitId: fallbackCircuitId,
        hasSprint: false,
        lockAtISO: nextRace.sessions.find((s) => s.code === "Q")?.startISO ?? null,
        scheduledAtISO: nextRace.raceStartISO,
        randomPositions: [7, 12],
        results: nextRace.seasonComplete && finalRace.length ? {
          raceId: fallbackRaceId,
          qualifying: [1, 2, 3].map((position) => {
            const code = finalQualifying.find((row) => row.position === position)?.code;
            return code ? codeToDriverId(code) : null;
          }),
          sprintQualifyingP1: null,
          sprintRaceP1: null,
          race: [1, 2, 3].map(finishingDriver),
          randomPositions: [7, 12].map((position) => ({ position, driverId: finishingDriver(position) })),
          fastestLapDriverId: (() => {
            const code = finalRace.find((row) => row.fastestLapRank === 1)?.code;
            return code ? codeToDriverId(code) : null;
          })(),
          fastestPitDriverId: null,
          fastestPitS: null,
        } : null,
      },
    ],
    activeRaceId: fallbackRaceId,
  };
}
