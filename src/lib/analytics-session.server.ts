import manifestRaw from "../../data/analytics/indexed/analytics_session_manifest.json?raw";

export type AnalyticsRow = Record<string, unknown>;
export type AnalyticsSession = {
  session: AnalyticsRow;
  overview: AnalyticsRow[];
  track_summary: AnalyticsRow[];
  segments: AnalyticsRow[];
  corner_segments: AnalyticsRow[];
  braking: AnalyticsRow[];
  throttle: AnalyticsRow[];
  straights: AnalyticsRow[];
  energy_proxy: AnalyticsRow[];
};

type ManifestEntry = {
  file: string;
  season: number;
  round: number;
  event: string;
  session: string;
  counts: Record<string, number>;
};

const manifest = JSON.parse(manifestRaw) as { sessions: Record<string, ManifestEntry> };
const assets = import.meta.glob<string>(
  "../../data/analytics/indexed/sessions/*.json.gz",
  { query: "?inline", import: "default" },
);

export function listAnalyticsSessions(season: number, round: number) {
  return Object.entries(manifest.sessions)
    .filter(([, entry]) => entry.season === season && entry.round === round)
    .map(([sessionId, entry]) => ({ sessionId, ...entry }));
}

export function assetBackedAnalyticsRows(table: string): number | null {
  const keys: Record<string, string> = {
    analytics_segment_comparison: "corner_segments",
    analytics_braking_comparison: "braking",
    analytics_throttle_comparison: "throttle",
    analytics_straight_comparison: "straights",
    analytics_energy_proxy_comparison: "energy_proxy",
  };
  const key = keys[table];
  return key ? Object.values(manifest.sessions).reduce((sum, entry) => sum + (entry.counts[key] ?? 0), 0) : null;
}

export async function loadAnalyticsSession(sessionId: string): Promise<AnalyticsSession | null> {
  const file = manifest.sessions[sessionId]?.file;
  if (!file) return null;
  const load = assets[`../../data/analytics/indexed/sessions/${file}`];
  if (!load) throw new Error(`Analytics asset missing: ${file}`);
  const source = await load();
  const base64 = source.slice(source.indexOf(",") + 1);
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text()) as AnalyticsSession;
}

export function comparisonRows(rows: AnalyticsRow[], left: string, right: string): AnalyticsRow[] {
  return rows.filter((row) => row["driver_a"] === left && row["driver_b"] === right);
}
