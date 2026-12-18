export type TrackPoint = { x: number; y: number };

export type DerivedCorner = TrackPoint & {
  /** Position along the lap, 0..1 from the start line. */
  fraction: number;
  /** Local turning strength in radians (higher = tighter). */
  strength: number;
};

/** Parse every coordinate pair from an SVG-ish path string. */
export function parsePathPoints(pathData: string): TrackPoint[] {
  const values = pathData.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  const points: TrackPoint[] = [];
  for (let i = 0; i + 1 < values.length; i += 2) points.push({ x: values[i]!, y: values[i + 1]! });
  return points;
}

function resample(points: TrackPoint[], count: number): TrackPoint[] {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y));
  const total = lengths.at(-1)!;
  if (total <= 0) return [];
  const out: TrackPoint[] = [];
  let index = 1;
  for (let k = 0; k < count; k++) {
    const d = (total * k) / count;
    while (index < lengths.length - 1 && lengths[index]! < d) index++;
    const span = lengths[index]! - lengths[index - 1]! || 1;
    const f = (d - lengths[index - 1]!) / span;
    out.push({
      x: points[index - 1]!.x + (points[index]!.x - points[index - 1]!.x) * f,
      y: points[index - 1]!.y + (points[index]!.y - points[index - 1]!.y) * f,
    });
  }
  return out;
}

/**
 * Estimate `turns` corner positions from track geometry by finding curvature peaks
 * on the (closed) lap polyline. Returned in driving order from the start line.
 */
export function deriveCorners(points: TrackPoint[], turns: number): DerivedCorner[] {
  if (turns <= 0 || points.length < 8) return [];
  const N = 480;
  const pts = resample(points, N);
  if (pts.length < N) return [];
  const w = Math.max(3, Math.round(N / 90));
  const at = (i: number) => pts[((i % N) + N) % N]!;
  const raw: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = at(i), b = at(i - w), c = at(i + w);
    const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - a.x, v2y = c.y - a.y;
    raw.push(Math.abs(Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y)));
  }
  // smooth with a small circular box filter
  const s = 2;
  const curve = raw.map((_, i) => {
    let sum = 0;
    for (let k = -s; k <= s; k++) sum += raw[((i + k) % N + N) % N]!;
    return sum / (2 * s + 1);
  });
  const peaks: number[] = [];
  for (let i = 0; i < N; i++) {
    const v = curve[i]!;
    let isMax = true;
    for (let k = 1; k <= 3 && isMax; k++) {
      if (curve[((i - k) % N + N) % N]! > v || curve[(i + k) % N]! >= v) isMax = false;
    }
    if (isMax && v > 0.015) peaks.push(i);
  }
  peaks.sort((a, b) => curve[b]! - curve[a]!);
  const chosen: number[] = [];
  const circDist = (a: number, b: number) => { const d = Math.abs(a - b); return Math.min(d, N - d); };
  for (const minGap of [Math.max(3, Math.floor(N / (turns * 2.2))), Math.max(3, Math.floor(N / (turns * 3.5))), 3]) {
    for (const p of peaks) {
      if (chosen.length >= turns) break;
      if (chosen.includes(p)) continue;
      if (chosen.every((c) => circDist(c, p) >= minGap)) chosen.push(p);
    }
    if (chosen.length >= turns) break;
  }
  if (chosen.length < turns) {
    // Last resort: strongest remaining samples that sit between existing picks.
    const gap = Math.max(4, Math.floor(N / (turns * 5)));
    const rest = Array.from({ length: N }, (_, i) => i).sort((a, b) => curve[b]! - curve[a]!);
    for (const p of rest) {
      if (chosen.length >= turns) break;
      if (chosen.every((c) => circDist(c, p) >= gap)) chosen.push(p);
    }
  }
  return chosen
    .sort((a, b) => a - b)
    .map((i) => ({ ...pts[i]!, fraction: i / N, strength: curve[i]! }));
}
