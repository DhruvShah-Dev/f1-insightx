import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { RotateCcw } from "lucide-react";
import { buildDominance } from "@/components/dominance";
import type { getHeadToHead, TrackPath } from "@/lib/f1.functions";
import { fmtLapS, fmtNum, titleCase } from "@/lib/format";
import {
  buildGearDiffPoints,
  buildSpeedDominanceZones,
  type ComparisonView,
  type GearDiffPoint,
  type SpeedDominanceZone,
  type TelemetryComparison,
  type TelemetryPoint,
} from "@/lib/telemetry-comparison";
import "./driver-comparison-broadcast.css";

type H2H = NonNullable<Awaited<ReturnType<typeof getHeadToHead>>>;

type BroadcastProps = {
  view: ComparisonView;
  telemetry: TelemetryComparison | null;
  h2h: H2H;
  codeA: string;
  codeB: string;
  colorA: string;
  colorB: string;
  lap: number | null;
  point: number | null;
  range: [number, number];
  onLapChange: (lap: number | null) => void;
  onPointChange: (point: number | null) => void;
  onRangeChange: (range: [number, number]) => void;
};

const signed = (value: number | null, digits = 1, unit = "") =>
  value == null ? "—" : `${value > 0 ? "+" : ""}${fmtNum(value, digits)}${unit}`;

const gear = (value: number | null | undefined) => (value == null ? "—" : `G${Math.round(value)}`);

const pointAt = (trace: TelemetryComparison["traces"][number], index: number | null) => {
  if (!trace?.points.length || index == null) return null;
  return trace.points[Math.max(0, Math.min(trace.points.length - 1, index))] ?? null;
};

function EmptyEvidence({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="bc-empty" role="status">
      <span>Data status</span>
      <h2>{title}</h2>
      <p>{detail}</p>
    </div>
  );
}

function ViewHeading({ eyebrow, title, detail }: { eyebrow: string; title: string; detail: string }) {
  return (
    <header className="bc-view-heading">
      <div>
        <p>{eyebrow}</p>
        <h2>{title}</h2>
      </div>
      <span>{detail}</span>
    </header>
  );
}

function LapNote({ telemetry, codeA, codeB }: { telemetry: TelemetryComparison | null; codeA: string; codeB: string }) {
  const laps = [codeA, codeB].map((code, side) => {
    const trace = telemetry?.traces[side];
    return [`${code} ${trace?.lapNumber == null ? "lap n/a" : `L${trace.lapNumber}`}`, titleCase(trace?.compound)].filter(Boolean).join(" · ");
  });
  return <p className="bc-method-note">Fastest clean lap of the session: {laps.join("  vs  ")}</p>;
}

function RangeControl({ range, onChange }: { range: [number, number]; onChange: (range: [number, number]) => void }) {
  return (
    <div className="bc-range" role="group" aria-label="Visible lap range">
      <label>
        <span>Start {Math.round(range[0] * 100)}%</span>
        <input
          type="range"
          min={0}
          max={95}
          value={Math.round(range[0] * 100)}
          onChange={(event) => onChange([Math.min(Number(event.target.value) / 100, range[1] - 0.05), range[1]])}
        />
      </label>
      <label>
        <span>End {Math.round(range[1] * 100)}%</span>
        <input
          type="range"
          min={5}
          max={100}
          value={Math.round(range[1] * 100)}
          onChange={(event) => onChange([range[0], Math.max(Number(event.target.value) / 100, range[0] + 0.05)])}
        />
      </label>
      <button type="button" onClick={() => onChange([0, 1])} disabled={range[0] === 0 && range[1] === 1}>
        <RotateCcw size={13} /> Reset
      </button>
    </div>
  );
}

function DriverValue({ code, color, value, detail }: { code: string; color: string; value: string; detail: string }) {
  return (
    <div className="bc-driver-value" style={{ borderTopColor: color }}>
      <span style={{ color }}>{code}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

function focusIndexFromPointer(
  event: PointerEvent<SVGRectElement>,
  rows: { x: number; index: number }[],
  range: [number, number],
) {
  if (!rows.length) return null;
  const rect = event.currentTarget.getBoundingClientRect();
  const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const x = range[0] + fraction * (range[1] - range[0]);
  return rows.reduce((best, row) => (Math.abs(row.x - x) < Math.abs(best.x - x) ? row : best), rows[0]!).index;
}

function chartKeyboard(
  event: KeyboardEvent<SVGRectElement>,
  current: number,
  count: number,
  onChange: (point: number | null) => void,
) {
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    onChange(Math.max(0, Math.min(count - 1, current + (event.key === "ArrowLeft" ? -1 : 1))));
  } else if (event.key === "Escape") {
    onChange(null);
  }
}

function stepPath(rows: GearDiffPoint[], range: [number, number], maxAbs: number) {
  const visible = rows.filter((row) => row.diff != null && row.x >= range[0] && row.x <= range[1]);
  const x = (value: number) => 70 + ((value - range[0]) / Math.max(0.001, range[1] - range[0])) * 860;
  const y = (value: number) => 242 - (value / maxAbs) * 120;
  return visible
    .map((row, index) => {
      const previous = visible[index - 1];
      const here = `${x(row.x).toFixed(1)},${y(row.diff ?? 0).toFixed(1)}`;
      if (!previous) return `M${here}`;
      return `L${x(row.x).toFixed(1)},${y(previous.diff ?? 0).toFixed(1)} L${here}`;
    })
    .join(" ");
}

function GearDiffView(props: BroadcastProps) {
  const { telemetry, codeA, codeB, colorA, colorB, point, range, onPointChange, onRangeChange } = props;
  const rows = useMemo(() => buildGearDiffPoints(telemetry?.traces[0] ?? null, telemetry?.traces[1] ?? null), [telemetry]);
  const [hover, setHover] = useState<number | null>(null);
  if (!telemetry || !rows.length) return <EmptyEvidence title="Gear comparison unavailable" detail="Both fastest-lap telemetry traces need a recorded gear channel." />;
  const active = Math.max(0, Math.min(rows.length - 1, point ?? hover ?? Math.floor(rows.length / 2)));
  const selected = rows[active]!;
  const maxAbs = Math.ceil(Math.max(2, ...rows.map((row) => Math.abs(row.diff ?? 0))));
  const x = 70 + ((selected.x - range[0]) / Math.max(0.001, range[1] - range[0])) * 860;
  const distance = Math.max(telemetry.traces[0]?.distanceM ?? 0, telemetry.traces[1]?.distanceM ?? 0);
  const visibleRows = rows.filter((row) => row.x >= range[0] && row.x <= range[1]);
  return (
    <section className="bc-view bc-enter">
      <ViewHeading eyebrow={`${telemetry.session.code} · transmission`} title="Gear difference" detail={`${codeA} gear minus ${codeB} gear · zero means the same selected gear`} />
      <LapNote telemetry={telemetry} codeA={codeA} codeB={codeB} />
      <div className="bc-chart-scroll">
        <svg viewBox="0 0 1000 410" className="bc-main-chart" role="group" aria-label="Gear difference over lap distance">
          <title>Selected gear difference over normalized lap distance</title>
          <text x="18" y="44" className="bc-svg-code" fill={colorA}>{codeA}</text>
          <text x="18" y="79" className="bc-svg-code" fill={colorB}>{codeB}</text>
          {visibleRows.map((row, index) => {
            const next = visibleRows[index + 1];
            const start = 70 + ((row.x - range[0]) / (range[1] - range[0])) * 860;
            const end = next ? 70 + ((next.x - range[0]) / (range[1] - range[0])) * 860 : 930;
            return (
              <g key={row.index}>
                <rect x={start} y={25} width={Math.max(2, end - start)} height={24} fill={colorA} opacity={0.16 + (row.gearA ?? 0) * 0.055} />
                <rect x={start} y={60} width={Math.max(2, end - start)} height={24} fill={colorB} opacity={0.16 + (row.gearB ?? 0) * 0.055} />
                {(row.shiftA || row.shiftB) && <line x1={start} x2={start} y1={20} y2={90} className="bc-shift-mark" />}
              </g>
            );
          })}
          {[maxAbs, Math.ceil(maxAbs / 2), 0, -Math.ceil(maxAbs / 2), -maxAbs].map((tick) => {
            const y = 242 - (tick / maxAbs) * 120;
            return <g key={tick}><line x1="70" x2="930" y1={y} y2={y} className={tick === 0 ? "bc-zero" : "bc-grid"} /><text x="55" y={y + 4} textAnchor="end" className="bc-axis">{tick > 0 ? `+${tick}` : tick}</text></g>;
          })}
          <path d={stepPath(rows, range, maxAbs)} className="bc-diff-line" />
          <line x1={x} x2={x} y1="18" y2="370" className="bc-crosshair" />
          <circle cx={x} cy={242 - ((selected.diff ?? 0) / maxAbs) * 120} r="6" className="bc-focus" />
          <text x="70" y="394" className="bc-axis">{distance ? `${fmtNum(range[0] * distance, 0)} m` : `${Math.round(range[0] * 100)}%`}</text>
          <text x="930" y="394" textAnchor="end" className="bc-axis">{distance ? `${fmtNum(range[1] * distance, 0)} m` : `${Math.round(range[1] * 100)}%`}</text>
          <rect
            x="70" y="12" width="860" height="365" fill="transparent" role="slider" tabIndex={0}
            aria-label="Gear comparison distance" aria-valuemin={0} aria-valuemax={rows.length - 1} aria-valuenow={active}
            onPointerMove={(event) => setHover(focusIndexFromPointer(event, rows, range))}
            onPointerLeave={() => setHover(null)}
            onClick={() => onPointChange(active)}
            onKeyDown={(event) => chartKeyboard(event, active, rows.length, onPointChange)}
          />
        </svg>
      </div>
      <div className="bc-inspector" aria-live="polite">
        <div className="bc-focus-value"><span>Distance</span><strong>{distance ? `${fmtNum(selected.x * distance, 0)} m` : `${fmtNum(selected.x * 100, 1)}%`}</strong><small>{point == null ? "Move to inspect · click to pin" : "Pinned · arrow keys step · Esc clears"}</small></div>
        <DriverValue code={codeA} color={colorA} value={gear(selected.gearA)} detail={selected.shiftA ? "Shift point at this sample" : "Selected gear"} />
        <DriverValue code={codeB} color={colorB} value={gear(selected.gearB)} detail={selected.shiftB ? "Shift point at this sample" : "Selected gear"} />
        <div className="bc-delta-value"><span>Difference</span><strong>{signed(selected.diff, 0, " gears")}</strong><small>Positive means {codeA} is in the higher gear</small></div>
      </div>
      <RangeControl range={range} onChange={onRangeChange} />
    </section>
  );
}

function speedDeltaPath(pointsA: TelemetryPoint[], pointsB: TelemetryPoint[], range: [number, number], maxAbs: number) {
  const count = Math.min(pointsA.length, pointsB.length);
  const rows: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const a = pointsA[index]!;
    const b = pointsB[index]!;
    if (a.x < range[0] || a.x > range[1] || a.speed == null || b.speed == null) continue;
    const x = 60 + ((a.x - range[0]) / Math.max(0.001, range[1] - range[0])) * 880;
    const y = 170 - ((a.speed - b.speed) / maxAbs) * 115;
    rows.push(`${rows.length ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return rows.join(" ");
}

function StraightSpeedView(props: BroadcastProps) {
  const { telemetry, codeA, codeB, colorA, colorB, point, range, onPointChange, onRangeChange } = props;
  const [hover, setHover] = useState<number | null>(null);
  const traceA = telemetry?.traces[0] ?? null;
  const traceB = telemetry?.traces[1] ?? null;
  const zones = useMemo(() => buildSpeedDominanceZones(traceA, traceB), [traceA, traceB]);
  if (!telemetry || !traceA || !traceB || !zones.length) return <EmptyEvidence title="Speed comparison unavailable" detail="Both fastest-lap speed traces are required for this view." />;
  const active = Math.max(0, Math.min(zones.length - 1, point ?? hover ?? Math.floor(zones.length / 2)));
  const zone = zones[active]!;
  const a = pointAt(traceA, active);
  const b = pointAt(traceB, active);
  const maxAbs = Math.max(5, ...zones.map((item) => Math.abs(item.deltaKph ?? 0)));
  const x = 60 + ((zone.midpoint - range[0]) / Math.max(0.001, range[1] - range[0])) * 880;
  const distance = Math.max(traceA.distanceM ?? 0, traceB.distanceM ?? 0);
  return (
    <section className="bc-view bc-enter">
      <ViewHeading eyebrow={`${telemetry.session.code} · velocity`} title="Speed difference" detail={`${codeA} speed minus ${codeB} speed · across the lap distance`} />
      <LapNote telemetry={telemetry} codeA={codeA} codeB={codeB} />
      <div className="bc-chart-scroll">
        <svg viewBox="0 0 1000 350" className="bc-main-chart" role="group" aria-label="Speed difference over lap distance">
          <title>Speed difference over lap distance</title>
          {[-maxAbs, 0, maxAbs].map((tick) => {
            const y = 170 - (tick / maxAbs) * 115;
            return <g key={tick}><line x1="60" x2="940" y1={y} y2={y} className={tick === 0 ? "bc-zero" : "bc-grid"} /><text x="48" y={y + 4} textAnchor="end" className="bc-axis">{signed(tick, 0)}</text></g>;
          })}
          <text x="60" y="18" className="bc-svg-label" fill={colorA}>+ {codeA} faster</text>
          <text x="940" y="326" textAnchor="end" className="bc-svg-label" fill={colorB}>− {codeB} faster</text>
          <path d={speedDeltaPath(traceA.points, traceB.points, range, maxAbs)} className="bc-speed-line" />
          <line x1={x} x2={x} y1="22" y2="308" className="bc-crosshair" />
          <circle cx={x} cy={170 - ((zone.deltaKph ?? 0) / maxAbs) * 115} r="6" className="bc-focus" />
          <rect x="60" y="18" width="880" height="294" fill="transparent" role="slider" tabIndex={0} aria-label="Speed comparison distance" aria-valuemin={0} aria-valuemax={zones.length - 1} aria-valuenow={active}
            onPointerMove={(event) => setHover(focusIndexFromPointer(event, zones.map((item) => ({ x: item.midpoint, index: item.index })), range))}
            onPointerLeave={() => setHover(null)} onClick={() => onPointChange(active)} onKeyDown={(event) => chartKeyboard(event, active, zones.length, onPointChange)} />
        </svg>
      </div>
      <div className="bc-inspector" aria-live="polite">
        <div className="bc-focus-value"><span>Distance</span><strong>{distance ? `${fmtNum(zone.midpoint * distance, 0)} m` : `${fmtNum(zone.midpoint * 100, 1)}%`}</strong><small>{zone.leader === "neutral" ? "Within 1 km/h neutral threshold" : `${zone.leader === "a" ? codeA : codeB} quicker here`}</small></div>
        <DriverValue code={codeA} color={colorA} value={`${fmtNum(a?.speed, 1)} km/h`} detail={gear(a?.gear)} />
        <DriverValue code={codeB} color={colorB} value={`${fmtNum(b?.speed, 1)} km/h`} detail={gear(b?.gear)} />
        <div className="bc-delta-value"><span>Speed delta</span><strong>{signed(zone.deltaKph, 1, " km/h")}</strong><small>Fastest-lap sample</small></div>
      </div>
      <RangeControl range={range} onChange={onRangeChange} />
    </section>
  );
}

function PitStopsView(props: BroadcastProps) {
  const { h2h, codeA, codeB, colorA, colorB, lap, onLapChange } = props;
  const maxLap = Math.max(1, ...h2h.laps.flat().map((row) => row.lap), ...h2h.pits.flat().map((row) => row.lap ?? 0));
  const sides = [
    { code: codeA, color: colorA, pits: h2h.pits[0] ?? [], stints: h2h.stints[0] ?? [] },
    { code: codeB, color: colorB, pits: h2h.pits[1] ?? [], stints: h2h.stints[1] ?? [] },
  ];
  const selectedStops = sides.flatMap((side) => side.pits.filter((pit) => pit.lap === lap).map((pit) => ({ ...pit, code: side.code, color: side.color })));
  const lossText = (value: number | null) => (value == null ? "no loss estimate" : `est. ${fmtNum(value, 1)}s lost`);
  const totalLoss = (pits: H2H["pits"][number]) => {
    const known = pits.flatMap((pit) => (pit.lossS == null ? [] : [pit.lossS]));
    if (!known.length) return "No pit-loss estimate";
    const covered = known.length < pits.length ? ` (${known.length} of ${pits.length} stops)` : "";
    return `Est. ${fmtNum(known.reduce((total, value) => total + value, 0), 1)}s lost${covered}`;
  };
  if (!h2h.pits[0]?.length && !h2h.pits[1]?.length) return <EmptyEvidence title="No recorded pit stops" detail="This race has no stored pit-stop events for the selected drivers." />;
  return (
    <section className="bc-view bc-enter">
      <ViewHeading eyebrow="Race · strategy execution" title="Pit stops" detail="Stint and stop sequence on a shared race-lap axis" />
      <div className="bc-pit-timeline">
        <div className="bc-lap-axis"><span>L1</span><span>L{Math.round(maxLap / 2)}</span><span>L{maxLap}</span></div>
        {sides.map((side) => <div className="bc-pit-lane" key={side.code}><strong style={{ color: side.color }}>{side.code}</strong><div className="bc-stint-track">{side.stints.map((stint) => { const startLap = stint.startLap ?? 1; const endLap = stint.endLap ?? startLap; return <span key={stint.stint} className={`bc-compound bc-${String(stint.compound ?? "unknown").toLowerCase()}`} style={{ left: `${((startLap - 1) / maxLap) * 100}%`, width: `${((endLap - startLap + 1) / maxLap) * 100}%` }}><i>{titleCase(stint.compound)?.slice(0, 1) || "?"}</i></span>; })}{side.pits.map((pit) => <button key={`${pit.stop}-${pit.lap}`} type="button" style={{ left: `${(((pit.lap ?? 1) - 1) / maxLap) * 100}%`, borderColor: side.color }} aria-label={`${side.code} pit stop on lap ${pit.lap}`} aria-pressed={lap === pit.lap} onClick={() => onLapChange(pit.lap ?? null)}><span>L{pit.lap ?? "—"}</span></button>)}</div></div>)}
      </div>
      <div className="bc-pit-summary">{sides.map((side) => <div key={side.code}><span style={{ color: side.color }}>{side.code}</span><strong>{side.pits.length} stop{side.pits.length === 1 ? "" : "s"}</strong><small>{side.stints.map((stint) => titleCase(stint.compound) || "n/a").join(" → ")}</small><small>{totalLoss(side.pits)}</small></div>)}</div>
      <div className="bc-pit-ledger">{sides.flatMap((side) => side.pits.map((pit) => <button key={`${side.code}-${pit.stop}-${pit.lap}`} type="button" aria-pressed={lap === pit.lap} onClick={() => onLapChange(pit.lap ?? null)}><span style={{ color: side.color }}>{side.code} · STOP {pit.stop}</span><strong>L{pit.lap ?? "—"} · {[pit.from, pit.to].filter(Boolean).join(" → ") || "compound n/a"}</strong><small>{lossText(pit.lossS)}{pit.posBefore != null && pit.posAfter != null ? ` · P${pit.posBefore} → P${pit.posAfter} · net ${signed(pit.net, 0)}` : ""}</small></button>))}</div>
      <div className="bc-inspector bc-inspector-compact"><div className="bc-focus-value"><span>Selected race lap</span><strong>{lap ? `L${lap}` : "Select a stop"}</strong><small>Race-only evidence</small></div>{selectedStops.length ? selectedStops.map((pit) => <DriverValue key={`${pit.code}-${pit.stop}`} code={pit.code} color={pit.color} value={pit.lossS == null ? "—" : `${fmtNum(pit.lossS, 1)} s`} detail={[`Stop ${pit.stop}`, lossText(pit.lossS), `${pit.from ?? "?"} → ${pit.to ?? "?"}`, pit.posBefore != null && pit.posAfter != null ? `P${pit.posBefore} → P${pit.posAfter}` : null].filter(Boolean).join(" · ")} />) : <div className="bc-delta-value"><span>Stop detail</span><strong>—</strong><small>Select a marker or ledger row</small></div>}</div>
      <p className="bc-method-note">Pit loss is estimated from the in-lap and out-lap against the field on the same laps. It is not an official pit-lane time.</p>
    </section>
  );
}

function parseTrack(path: TrackPath | null) {
  const values = path?.pathData.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  const raw: { x: number; y: number }[] = [];
  for (let index = 0; index + 1 < values.length; index += 2) raw.push({ x: values[index]!, y: values[index + 1]! });
  if (raw.length < 2) return [];
  const xs = raw.map((p) => p.x); const ys = raw.map((p) => p.y);
  const minX = Math.min(...xs); const minY = Math.min(...ys); const width = Math.max(1, Math.max(...xs) - minX); const height = Math.max(1, Math.max(...ys) - minY);
  const scale = 82 / Math.max(width, height); const ox = 9 + (82 - width * scale) / 2; const oy = 9 + (82 - height * scale) / 2;
  return raw.map((p) => ({ x: ox + (p.x - minX) * scale, y: oy + (p.y - minY) * scale }));
}

function DominanceCircuit({ path, zones, colorA, colorB, selected, onSelect }: { path: TrackPath | null; zones: SpeedDominanceZone[]; colorA: string; colorB: string; selected: number | null; onSelect: (index: number) => void }) {
  const points = useMemo(() => parseTrack(path), [path]);
  if (!points.length || !zones.length) return <div className="bc-track-empty">Circuit dominance map unavailable</div>;
  return <svg viewBox="0 0 100 100" className="bc-dominance-map" role="group" aria-label="Approximate track dominance by fastest-lap speed"><title>Track dominance by telemetry distance</title><g transform={`rotate(${path?.rotation ?? 0} 50 50)`}>{points.slice(0, -1).map((point, index) => { const next = points[index + 1]!; const zoneIndex = Math.min(zones.length - 1, Math.floor((index / Math.max(1, points.length - 2)) * zones.length)); const zone = zones[zoneIndex]!; const color = zone.leader === "a" ? colorA : zone.leader === "b" ? colorB : "#596170"; return <line key={index} x1={point.x} y1={point.y} x2={next.x} y2={next.y} stroke={color} strokeWidth={selected === zoneIndex ? 5.2 : 3.4} strokeLinecap="round" tabIndex={0} role="button" aria-label={`Track sample ${zoneIndex + 1}, ${zone.leader === "neutral" ? "neutral" : `${zone.leader === "a" ? "driver one" : "driver two"} quicker`}`} onClick={() => onSelect(zoneIndex)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") onSelect(zoneIndex); }} />; })}</g></svg>;
}

function DominanceView(props: BroadcastProps) {
  const { telemetry, h2h, codeA, codeB, colorA, colorB, lap, point, onLapChange, onPointChange } = props;
  const zones = useMemo(() => buildSpeedDominanceZones(telemetry?.traces[0] ?? null, telemetry?.traces[1] ?? null), [telemetry]);
  const laps = useMemo(() => buildDominance({ lapsA: h2h.laps[0] ?? [], lapsB: h2h.laps[1] ?? [], pitsA: h2h.pits[0] ?? [], pitsB: h2h.pits[1] ?? [], trafficA: h2h.trafficLaps?.[0] ?? [], trafficB: h2h.trafficLaps?.[1] ?? [], statusPhases: h2h.statusPhases ?? [] }), [h2h]);
  const selectedLap = laps.find((row) => row.lap === lap) ?? laps.find((row) => row.deltaS != null) ?? null;
  const selectedZone = zones[Math.max(0, Math.min(zones.length - 1, point ?? Math.floor(zones.length / 2)))] ?? null;
  const maxLapDelta = Math.max(0.5, ...laps.map((row) => Math.min(4, Math.abs(row.deltaS ?? 0))));
  if (!zones.length && !laps.length) return <EmptyEvidence title="Dominance unavailable" detail="Neither paired fastest-lap traces nor paired race laps are stored for these drivers." />;
  return (
    <section className="bc-view bc-enter">
      <ViewHeading eyebrow="Race · where and when" title="Dominance" detail="Track regions compare fastest-lap speeds · race bars compare each completed lap" />
      <LapNote telemetry={telemetry} codeA={codeA} codeB={codeB} />
      <div className="bc-dominance-layout">
        <div className="bc-track-dominance"><div className="bc-section-label"><span>Track dominance</span><small>1 km/h neutral threshold</small></div><DominanceCircuit path={h2h.trackPath} zones={zones} colorA={colorA} colorB={colorB} selected={point} onSelect={onPointChange} /><div className="bc-track-legend"><span style={{ color: colorA }}>{codeA} quicker</span><span>Neutral</span><span style={{ color: colorB }}>{codeB} quicker</span></div></div>
        <div className="bc-lap-dominance"><div className="bc-section-label"><span>Lap-by-lap dominance</span><small>Click a lap for context</small></div><div className="bc-lap-zero"><span style={{ color: colorA }}>{codeA}</span><i>0</i><span style={{ color: colorB }}>{codeB}</span></div><div className="bc-lap-bars" style={{ gridTemplateColumns: `repeat(${Math.max(1, laps.length)}, minmax(7px, 1fr))` }}>{laps.map((row) => { const height = Math.max(3, (Math.min(maxLapDelta, Math.abs(row.deltaS ?? 0)) / maxLapDelta) * 92); const aQuick = (row.deltaS ?? 0) < 0; return <button key={row.lap} type="button" aria-label={`Lap ${row.lap}, ${row.deltaS == null ? "no paired time" : `${Math.abs(row.deltaS).toFixed(3)} seconds`}`} aria-pressed={selectedLap?.lap === row.lap} onClick={() => onLapChange(row.lap)} className={row.neutral ? "is-neutral" : ""}><span style={{ height, background: row.deltaS == null ? "#596170" : aQuick ? colorA : colorB, ...(aQuick ? { bottom: "50%" } : { top: "50%" }) }} /><i>{row.a.pit || row.b.pit ? "P" : row.lap % 10 === 0 ? row.lap : ""}</i></button>; })}</div></div>
      </div>
      <div className="bc-inspector" aria-live="polite">
        <div className="bc-focus-value"><span>Selected lap</span><strong>{selectedLap ? `L${selectedLap.lap}` : "—"}</strong><small>{selectedLap?.neutral ? titleCase(selectedLap.neutral) : selectedLap?.winner ? `${selectedLap.winner === "a" ? codeA : codeB} quicker` : "No paired delta"}</small></div>
        <DriverValue code={codeA} color={colorA} value={fmtLapS(selectedLap?.a.timeS ?? null)} detail={`${titleCase(selectedLap?.a.compound) || "compound n/a"} · tyre age ${selectedLap?.a.tyreAge ?? "—"}${selectedLap?.a.pit ? " · PIT" : ""}`} />
        <DriverValue code={codeB} color={colorB} value={fmtLapS(selectedLap?.b.timeS ?? null)} detail={`${titleCase(selectedLap?.b.compound) || "compound n/a"} · tyre age ${selectedLap?.b.tyreAge ?? "—"}${selectedLap?.b.pit ? " · PIT" : ""}`} />
        <div className="bc-delta-value"><span>Lap delta</span><strong>{signed(selectedLap?.deltaS ?? null, 3, " s")}</strong><small>{selectedLap?.a.cause ?? selectedLap?.b.cause ?? "No stored pace-loss cause"}</small></div>
      </div>
      {selectedZone ? <div className="bc-track-readout"><span>Selected track sample {selectedZone.index + 1}</span><strong>{signed(selectedZone.deltaKph, 1, " km/h")}</strong><small>{selectedZone.leader === "neutral" ? "Neutral" : `${selectedZone.leader === "a" ? codeA : codeB} quicker`} · approximate normalized circuit alignment</small></div> : null}
      <p className="bc-method-note">Track dominance is telemetry-derived and approximately aligned to the circuit outline; it does not represent official corner or marshal-sector boundaries.</p>
    </section>
  );
}

export function DriverComparisonBroadcast(props: BroadcastProps) {
  if (props.view === "gear") return <GearDiffView {...props} />;
  if (props.view === "straight") return <StraightSpeedView {...props} />;
  if (props.view === "pits") return <PitStopsView {...props} />;
  return <DominanceView {...props} />;
}
