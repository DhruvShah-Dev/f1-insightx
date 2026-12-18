import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cornerGuideForCircuit, cornersForCircuit, officialTurnCountForCircuit } from "@/data/circuit-corners";
import type { TrackReference } from "@/data/race-week-reference";
import type { TrackPath } from "@/lib/f1.functions";
import { deriveCorners } from "@/lib/track-corners";
import "./race-week-track.css";

type Point = { x: number; y: number };

const SECTORS = [
  { label: "Sector 1", color: "#a77bfa" },
  { label: "Sector 2", color: "#f5d65b" },
  { label: "Sector 3", color: "#61d69b" },
] as const;

function toPath(points: Point[]) {
  return points.map((point, index) => `${index ? "L" : "M"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ");
}

function pathModel(path: TrackPath | null) {
  if (!path?.pathData) return null;
  const values = path.pathData.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (values.length < 16) return null;
  const points: Point[] = [];
  for (let i = 0; i + 1 < values.length; i += 2) points.push({ x: values[i]!, y: values[i + 1]! });
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(lengths[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y));
  }
  const total = lengths.at(-1)!;
  if (total <= 0) return null;
  const pointAt = (distance: number): Point => {
    if (distance <= 0) return points[0]!;
    if (distance >= total) return points.at(-1)!;
    let index = 1;
    while (lengths[index]! < distance) index++;
    const fraction = (distance - lengths[index - 1]!) / (lengths[index]! - lengths[index - 1]! || 1);
    return {
      x: points[index - 1]!.x + (points[index]!.x - points[index - 1]!.x) * fraction,
      y: points[index - 1]!.y + (points[index]!.y - points[index - 1]!.y) * fraction,
    };
  };
  const sectorPath = (from: number, to: number) => {
    const start = total * from;
    const end = total * to;
    const sectorPoints = [pointAt(start)];
    for (let i = 1; i < points.length - 1; i++) {
      if (lengths[i]! > start && lengths[i]! < end) sectorPoints.push(points[i]!);
    }
    sectorPoints.push(pointAt(end));
    return toPath(sectorPoints);
  };
  const [split1, split2] = path.sectorSplitFractions ?? [1 / 3, 2 / 3];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const center = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const rotate = (degrees: number) => {
    const angle = degrees * Math.PI / 180;
    return points.map((point) => ({
      x: center.x + (point.x - center.x) * Math.cos(angle) - (point.y - center.y) * Math.sin(angle),
      y: center.y + (point.x - center.x) * Math.sin(angle) + (point.y - center.y) * Math.cos(angle),
    }));
  };
  let rotation = Number.isFinite(path.rotation) ? path.rotation : 0;
  let rotated = rotate(rotation);
  const range = (numbers: number[]) => Math.max(...numbers) - Math.min(...numbers);
  if (range(rotated.map((point) => point.y)) > range(rotated.map((point) => point.x))) {
    rotation -= 90;
    rotated = rotate(rotation);
  }
  const rx = rotated.map((point) => point.x);
  const ry = rotated.map((point) => point.y);
  const pad = Math.max(range(rx), range(ry)) * 0.12;
  const start = points[0]!;
  const heading = Math.atan2(points[1]!.y - start.y, points[1]!.x - start.x) * 180 / Math.PI;
  return {
    viewBox: `${Math.min(...rx) - pad} ${Math.min(...ry) - pad} ${range(rx) + pad * 2} ${range(ry) + pad * 2}`,
    sectors: [sectorPath(0, split1), sectorPath(split1, split2), sectorPath(split2, 1)],
    points,
    span: Math.max(range(rx), range(ry)),
    splits: [split1, split2] as [number, number],
    center,
    rotation,
    start,
    heading,
  };
}

type Marker = { number: number; name: string; named: boolean; sector: 1 | 2 | 3; x: number; y: number };

function sectorOf(fraction: number, splits: [number, number]): 1 | 2 | 3 {
  return fraction < splits[0] ? 1 : fraction < splits[1] ? 2 : 3;
}

function buildMarkers(model: NonNullable<ReturnType<typeof pathModel>>, circuitId: string, reference: TrackReference | null): Marker[] {
  const given = cornersForCircuit(circuitId);
  if (given.length) {
    return given.map((corner) => ({ number: corner.number, name: corner.name, named: !/^Turn \d+$/i.test(corner.name), sector: corner.sector, x: corner.x, y: corner.y }));
  }
  const guide = cornerGuideForCircuit(circuitId);
  const count = reference?.turns ?? (guide.length || officialTurnCountForCircuit(circuitId) || 0);
  const derived = deriveCorners(model.points, count);
  return derived.map((corner, index) => {
    const entry = guide.length === count ? guide[index] : undefined;
    const name = entry?.name ?? `Turn ${index + 1}`;
    return { number: index + 1, name, named: !!entry && !/^Turn \d+$/i.test(name), sector: sectorOf(corner.fraction, model.splits), x: corner.x, y: corner.y };
  });
}

export function RaceWeekTrack({ path, reference, circuitId, name, lengthKm }: { path: TrackPath | null; reference: TrackReference | null; circuitId: string; name: string; lengthKm: number | null }) {
  const model = useMemo(() => pathModel(path), [path]);
  const markers = useMemo(() => (model ? buildMarkers(model, circuitId, reference) : []), [model, circuitId, reference]);
  const namedTurns = markers.filter((marker) => marker.named);
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const markerRefs = useRef(new Map<number, SVGGElement>());
  const [anchor, setAnchor] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const activeNumber = hovered ?? pinned;
  const active = markers.find((marker) => marker.number === activeNumber) ?? null;

  useEffect(() => { setHovered(null); setPinned(null); }, [circuitId]);

  const place = useCallback(() => {
    const stage = stageRef.current;
    const el = activeNumber != null ? markerRefs.current.get(activeNumber) : undefined;
    if (!stage || !el) return setAnchor(null);
    const s = stage.getBoundingClientRect();
    const m = el.getBoundingClientRect();
    const x = Math.min(Math.max(m.left + m.width / 2 - s.left, 96), Math.max(96, s.width - 96));
    const below = m.top - s.top < 64;
    setAnchor({ x, y: below ? m.bottom - s.top + 8 : m.top - s.top - 8, below });
  }, [activeNumber]);

  useLayoutEffect(place, [place]);
  useEffect(() => {
    if (activeNumber == null) return;
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [activeNumber, place]);
  useEffect(() => {
    if (pinned == null) return;
    const close = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".rwt-marker")) setPinned(null);
    };
    const esc = (event: KeyboardEvent) => { if (event.key === "Escape") setPinned(null); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [pinned]);

  const facts = [
    { label: "Lap length", value: reference ? `${reference.lapKm.toFixed(3)} km` : lengthKm != null ? `${lengthKm.toFixed(3)} km` : null },
    { label: "Race laps", value: reference ? String(reference.laps) : path?.raceLaps != null ? String(path.raceLaps) : null },
    { label: "Turns", value: reference ? String(reference.turns) : markers.length ? String(markers.length) : null },
  ].filter((fact) => fact.value !== null);
  const checkersId = `rw-checkers-${circuitId}`;
  const radius = model ? model.span * 0.02 : 0;
  const toggle = (number: number) => setPinned((current) => (current === number ? null : number));

  return <div className="rwt-layout">
    <div className="rwt-visual">
      <div className="rwt-legend" aria-label="Sectors">{SECTORS.map((sector) => <span key={sector.label}><i style={{ backgroundColor: sector.color }} />{sector.label}</span>)}<span className="rwt-flag-legend"><i aria-hidden="true" />Start / finish</span></div>
      {model && path ? <div className="rwt-stage" ref={stageRef}>
        <svg viewBox={model.viewBox} role="group" aria-label={`${name} circuit outline with three sectors, a start finish flag and ${markers.length} numbered corners`}>
          <defs><pattern id={checkersId} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#10171b" /><path d="M0 0h4v4H0zM4 4h4v4H4z" fill="#fff" /></pattern></defs>
          <g transform={`rotate(${model.rotation} ${model.center.x} ${model.center.y})`}>
            <path className="rwt-shadow" d={path.pathData} />
            {model.sectors.map((sectorPath, index) => <path key={index} className="rwt-sector" d={sectorPath} stroke={SECTORS[index]!.color} />)}
            <g transform={`translate(${model.start.x} ${model.start.y}) rotate(${model.heading})`}>
              <rect className="rwt-finish-strip" x="-5" y="-15" width="10" height="30" fill={`url(#${checkersId})`} />
            </g>
            {[...markers].sort((a, b) => Number(a.number === activeNumber) - Number(b.number === activeNumber)).map((marker) => {
              const on = marker.number === activeNumber;
              const label = `Turn ${marker.number}${marker.named ? `, ${marker.name}` : ""}, sector ${marker.sector}`;
              return <g key={marker.number} transform={`translate(${marker.x} ${marker.y}) rotate(${-model.rotation})`}>
                <g
                  ref={(el) => { if (el) markerRefs.current.set(marker.number, el); else markerRefs.current.delete(marker.number); }}
                  className={`rwt-marker${on ? " is-active" : ""}`}
                  tabIndex={0}
                  role="button"
                  aria-label={label}
                  aria-pressed={pinned === marker.number}
                  onPointerEnter={() => setHovered(marker.number)}
                  onPointerLeave={() => setHovered(null)}
                  onFocus={() => setHovered(marker.number)}
                  onBlur={() => setHovered(null)}
                  onClick={() => toggle(marker.number)}
                  onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(marker.number); } }}
                >
                  <circle className="rwt-pulse" r={radius} stroke={SECTORS[marker.sector - 1]!.color} />
                  <circle className="rwt-hit" r={radius * 1.6} />
                  <circle className="rwt-badge" r={radius} stroke={SECTORS[marker.sector - 1]!.color} strokeWidth={radius * 0.28} />
                  <text className="rwt-num" fontSize={radius * (marker.number > 9 ? 1.0 : 1.2)}>{marker.number}</text>
                </g>
              </g>;
            })}
          </g>
        </svg>
        {active && anchor ? <div className={`rwt-tip${anchor.below ? " is-below" : ""}`} role="tooltip" style={{ left: anchor.x, top: anchor.y }}>
          <strong>Turn {active.number}</strong>{active.named ? <span>{active.name}</span> : null}
          <em style={{ color: SECTORS[active.sector - 1]!.color }}>Sector {active.sector}</em>
        </div> : null}
      </div> : <p className="rw-empty rwt-empty">Track outline pending verified geometry.</p>}
    </div>
    <div className="rwt-detail">
      <h3>{name}</h3>
      {facts.length ? <dl className="rwt-facts">{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl> : null}
      {namedTurns.length ? <details className="rwt-guide"><summary>Named turns <span>{namedTurns.length}</span></summary><ol>{namedTurns.map((corner) => <li
        key={corner.number}
        tabIndex={0}
        className={corner.number === activeNumber ? "is-active" : undefined}
        onPointerEnter={() => setHovered(corner.number)}
        onPointerLeave={() => setHovered(null)}
        onFocus={() => setHovered(corner.number)}
        onBlur={() => setHovered(null)}
      ><strong style={{ borderColor: SECTORS[corner.sector - 1]!.color }}>T{corner.number}</strong><span>{corner.name}</span></li>)}</ol></details> : null}
      {reference ? <p className="rwt-source rw-source"><a href={reference.sourceUrl} target="_blank" rel="noopener noreferrer">{reference.sourceLabel ?? `${reference.season} circuit reference`} ↗</a> · <a href={reference.distanceSourceUrl} target="_blank" rel="noopener noreferrer">Race distance ↗</a></p> : null}
    </div>
  </div>;
}
