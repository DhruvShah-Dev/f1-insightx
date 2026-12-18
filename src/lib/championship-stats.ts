import { team } from "@/data/teams";

export type RoundInfo = { round: number; name: string; circuit: string; sprint: boolean; date: string };
export type ResultRow = {
  round: number;
  code: string;
  team: string;
  grid: number | null;
  finish: number | null;
  points: number;
  status: string;
  laps: number | null;
  fl: number | null;
  quali: number | null;
  sprintFinish: number | null;
  sprintGrid: number | null;
  sprintPoints: number;
};
export type DriverRow = { code: string; name: string; team: string; position: number; points: number; wins: number };
export type ProgressionRound = { round: number; entries: { code: string; points: number; position: number }[] };
export type ConstructorProgressionRound = { round: number; entries: { id: string; name: string; points: number }[] };

export type SeasonInput = {
  drivers: DriverRow[];
  rounds: RoundInfo[];
  results: ResultRow[];
  progression: ProgressionRound[];
  constructorProgression: ConstructorProgressionRound[];
};

/** Retired on track (a classified position can still be recorded for these). */
export const retired = (r: ResultRow) => r.status === "Retired";

export const shortRace = (name: string) =>
  name.replace(/ Grand Prix.*$/i, "").replace(/^Bahrain$/i, "Malaysia") || name;

/** Lift dark livery colours so lines and bars stay readable on the navy canvas. */
export function lift(hex: string) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255;
  if (lum >= 0.38) return hex;
  const mix = (c: number) => Math.round(c + (255 - c) * 0.42);
  return `#${[r!, g!, b!].map((c) => mix(c).toString(16).padStart(2, "0")).join("")}`;
}

export const teamInk = (name: string) => lift(team(name).color);

export type StandingLine = {
  code: string;
  points: number;
  position: number;
  prevPosition: number | null;
  wins: number;
  gap: number;
};

/** Driver standings as they stood after the given round. */
export function standingsAt(input: SeasonInput, round: number): StandingLine[] {
  const current = input.progression.find((p) => p.round === round);
  if (!current) return [];
  const prev = input.progression.find((p) => p.round === round - 1);
  const prevPos = new Map(
    [...(prev?.entries ?? [])].sort((a, b) => b.points - a.points || a.position - b.position).map((e, i) => [e.code, i + 1]),
  );
  const wins = new Map<string, number>();
  for (const r of input.results) if (r.round <= round && r.finish === 1) wins.set(r.code, (wins.get(r.code) ?? 0) + 1);
  const sorted = [...current.entries].sort((a, b) => b.points - a.points || a.position - b.position);
  const top = sorted[0]?.points ?? 0;
  return sorted.map((e, i) => ({
    code: e.code,
    points: e.points,
    position: i + 1,
    prevPosition: prev ? (prevPos.get(e.code) ?? null) : null,
    wins: wins.get(e.code) ?? 0,
    gap: top - e.points,
  }));
}

export type TeamLine = { id: string; name: string; points: number; position: number; prevPosition: number | null; wins: number; gap: number };

export function constructorsAt(input: SeasonInput, round: number): TeamLine[] {
  const current = input.constructorProgression.find((p) => p.round === round);
  if (!current) return [];
  const prev = input.constructorProgression.find((p) => p.round === round - 1);
  const sorted = [...current.entries].sort((a, b) => b.points - a.points);
  const prevSorted = prev ? [...prev.entries].sort((a, b) => b.points - a.points) : [];
  const wins = new Map<string, number>();
  for (const r of input.results) if (r.round <= round && r.finish === 1) wins.set(team(r.team).key, (wins.get(team(r.team).key) ?? 0) + 1);
  const top = sorted[0]?.points ?? 0;
  return sorted.map((e, i) => ({
    id: e.id,
    name: e.name,
    points: e.points,
    position: i + 1,
    prevPosition: prev ? prevSorted.findIndex((p) => p.id === e.id) + 1 || null : null,
    wins: wins.get(team(e.name).key) ?? 0,
    gap: top - e.points,
  }));
}

/** Points still available to a driver after each round (race win + sprint win). */
function pointsRemainingAfter(rounds: RoundInfo[], round: number) {
  return rounds.filter((r) => r.round > round).reduce((sum, r) => sum + 25 + (r.sprint ? 8 : 0), 0);
}

export function seasonStory(input: SeasonInput) {
  const { rounds, results, progression } = input;
  const done = progression.length ? progression[progression.length - 1]!.round : 0;

  // Who led the table after each round, and how often it changed hands.
  const leaders = progression.map((p) => {
    const top = [...p.entries].sort((a, b) => b.points - a.points || a.position - b.position)[0];
    return { round: p.round, code: top?.code ?? "" };
  });
  let leadChanges = 0;
  for (let i = 1; i < leaders.length; i++) if (leaders[i]!.code !== leaders[i - 1]!.code) leadChanges++;

  // First round at which the leader could no longer be caught.
  let clinch: { round: number; name: string; lead: number; remaining: number } | null = null;
  for (const p of progression) {
    const sorted = [...p.entries].sort((a, b) => b.points - a.points);
    const lead = (sorted[0]?.points ?? 0) - (sorted[1]?.points ?? 0);
    const remaining = pointsRemainingAfter(rounds, p.round);
    if (lead > remaining) {
      clinch = { round: p.round, name: rounds.find((r) => r.round === p.round)?.name ?? "", lead, remaining };
      break;
    }
  }
  // Only meaningful if the same driver stays on top to the end.
  if (clinch && leaders[clinch.round - 1]?.code !== leaders[leaders.length - 1]?.code) clinch = null;

  const winners = new Set(results.filter((r) => r.finish === 1).map((r) => r.code));
  const poles = results.filter((r) => r.quali === 1);
  const poleToWin = poles.filter((r) => r.finish === 1).length;
  const podiumDrivers = new Set(results.filter((r) => r.finish != null && r.finish <= 3).map((r) => r.code));
  const retirements = results.filter(retired).length;
  const climbs = results
    .filter((r) => r.grid != null && r.finish != null && r.grid > 0)
    .map((r) => ({ ...r, climb: (r.grid ?? 0) - (r.finish ?? 0) }))
    .sort((a, b) => b.climb - a.climb);

  return {
    done,
    leaders,
    leadChanges,
    clinch,
    winnerCount: winners.size,
    poleCount: poles.length,
    poleToWin,
    poleToWinPct: poles.length ? Math.round((poleToWin / poles.length) * 100) : 0,
    podiumDrivers: podiumDrivers.size,
    retirements,
    sprintWeekends: rounds.filter((r) => r.sprint).length,
    biggestClimb: climbs[0] ?? null,
  };
}

export type BoardKey =
  | "wins" | "podiums" | "poles" | "fastest" | "sprintPoints" | "sprintWins"
  | "gained" | "top10" | "dnf" | "avgFinish" | "avgGrid";

export type BoardEntry = { code: string; value: number; display: string };

export function boardFor(input: SeasonInput, key: BoardKey): BoardEntry[] {
  const by = new Map<string, ResultRow[]>();
  for (const r of input.results) by.set(r.code, [...(by.get(r.code) ?? []), r]);
  const rows: BoardEntry[] = [];
  for (const [code, list] of by) {
    let value = 0;
    let display = "";
    const finished = list.filter((r) => r.finish != null);
    switch (key) {
      case "wins": value = list.filter((r) => r.finish === 1).length; break;
      case "podiums": value = list.filter((r) => r.finish != null && r.finish <= 3).length; break;
      case "poles": value = list.filter((r) => r.quali === 1).length; break;
      case "fastest": value = list.filter((r) => r.fl === 1).length; break;
      case "sprintPoints": value = list.reduce((s, r) => s + r.sprintPoints, 0); break;
      case "sprintWins": value = list.filter((r) => r.sprintFinish === 1).length; break;
      case "top10": value = list.filter((r) => r.finish != null && r.finish <= 10).length; break;
      case "dnf": value = list.filter(retired).length; break;
      case "gained":
        value = list.reduce((s, r) => (r.grid != null && r.finish != null && r.grid > 0 ? s + Math.max(0, r.grid - r.finish) : s), 0);
        break;
      case "avgFinish":
        if (finished.length < 5) continue;
        value = finished.reduce((s, r) => s + (r.finish ?? 0), 0) / finished.length;
        display = value.toFixed(1);
        break;
      case "avgGrid": {
        const g = list.filter((r) => r.grid != null && r.grid > 0);
        if (g.length < 5) continue;
        value = g.reduce((s, r) => s + (r.grid ?? 0), 0) / g.length;
        display = value.toFixed(1);
        break;
      }
    }
    if (!display) display = Number.isInteger(value) ? String(value) : value.toFixed(0);
    rows.push({ code, value, display });
  }
  const ascending = key === "avgFinish" || key === "avgGrid";
  return rows
    .filter((r) => ascending || r.value > 0)
    .sort((a, b) => (ascending ? a.value - b.value : b.value - a.value));
}

export type Duel = {
  team: string;
  a: string;
  b: string;
  pointsA: number;
  pointsB: number;
  raceA: number;
  raceB: number;
  qualiA: number;
  qualiB: number;
};

/** Teammate head-to-heads over the rounds in which both drivers raced for the team. */
export function teammateDuels(input: SeasonInput): Duel[] {
  const byTeam = new Map<string, Map<string, ResultRow[]>>();
  for (const r of input.results) {
    const key = team(r.team).key;
    const drivers = byTeam.get(key) ?? new Map<string, ResultRow[]>();
    drivers.set(r.code, [...(drivers.get(r.code) ?? []), r]);
    byTeam.set(key, drivers);
  }
  const points = new Map(input.drivers.map((d) => [d.code, d.points]));
  const duels: Duel[] = [];
  for (const [key, drivers] of byTeam) {
    const ranked = [...drivers.entries()]
      .map(([code, rows]) => ({ code, rows, total: rows.length }))
      .sort((x, y) => y.total - x.total || (points.get(y.code) ?? 0) - (points.get(x.code) ?? 0))
      .slice(0, 2);
    if (ranked.length < 2) continue;
    const [first, second] = ranked as [typeof ranked[number], typeof ranked[number]];
    const [a, b] = (points.get(first.code) ?? 0) >= (points.get(second.code) ?? 0) ? [first, second] : [second, first];
    let raceA = 0, raceB = 0, qualiA = 0, qualiB = 0;
    for (const ra of a.rows) {
      const rb = b.rows.find((x) => x.round === ra.round);
      if (!rb) continue;
      const fa = ra.finish ?? 99, fb = rb.finish ?? 99;
      if (fa < fb) raceA++;
      else if (fb < fa) raceB++;
      if (ra.quali != null && rb.quali != null) {
        if (ra.quali < rb.quali) qualiA++;
        else if (rb.quali < ra.quali) qualiB++;
      }
    }
    duels.push({
      team: key,
      a: a.code,
      b: b.code,
      pointsA: points.get(a.code) ?? 0,
      pointsB: points.get(b.code) ?? 0,
      raceA, raceB, qualiA, qualiB,
    });
  }
  return duels.sort((x, y) => (y.pointsA + y.pointsB) - (x.pointsA + x.pointsB));
}
