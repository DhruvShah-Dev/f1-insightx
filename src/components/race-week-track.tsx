import { useMemo } from "react";
import { cornerGuideForCircuit } from "@/data/circuit-corners";
import type { TrackReference } from "@/data/race-week-reference";
import type { TrackPath } from "@/lib/f1.functions";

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
    sectors: [sectorPath(0, 1 / 3), sectorPath(1 / 3, 2 / 3), sectorPath(2 / 3, 1)],
    center,
    rotation,
    start,
    heading,
  };
}

export function RaceWeekTrack({ path, reference, circuitId, name, lengthKm }: { path: TrackPath | null; reference: TrackReference | null; circuitId: string; name: string; lengthKm: number | null }) {
  const model = useMemo(() => pathModel(path), [path]);
  const namedTurns = cornerGuideForCircuit(circuitId).filter((corner) => !/^Turn \d+$/i.test(corner.name));
  const annotations = reference?.annotations.filter((annotation) => annotation.kind !== "overtake" && annotation.kind !== "start_finish") ?? [];
  const facts = [
    { label: "Lap length", value: reference ? `${reference.lapKm.toFixed(3)} km` : lengthKm != null ? `${lengthKm.toFixed(3)} km` : null },
    { label: "Race laps", value: reference ? String(reference.laps) : null },
    { label: "Turns", value: reference ? String(reference.turns) : null },
  ].filter((fact) => fact.value !== null);
  const checkersId = `rw-checkers-${circuitId}`;

  return <div className="rw-track-layout">
    <div className="rw-track-visual">
      <div className="rw-map-caption"><span>Track trace</span><strong>{path?.sourceSeason ?? "—"}</strong></div>
      <div className="rw-sector-legend" aria-label="Approximate sectors">{SECTORS.map((sector) => <span key={sector.label}><i style={{ backgroundColor: sector.color }} />{sector.label}</span>)}<span className="rw-flag-legend"><i aria-hidden="true" />Start / finish</span></div>
      {model && path ? <svg viewBox={model.viewBox} role="img" aria-label={`${name} circuit outline with three approximate sectors and a start finish flag at the trace origin`}>
        <defs><pattern id={checkersId} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#10171b" /><path d="M0 0h4v4H0zM4 4h4v4H4z" fill="#fff" /></pattern></defs>
        <g transform={`rotate(${model.rotation} ${model.center.x} ${model.center.y})`}>
          <path className="rw-track-shadow" d={path.pathData} />
          {model.sectors.map((sectorPath, index) => <path key={index} className="rw-track-sector" d={sectorPath} stroke={SECTORS[index]!.color} />)}
          <g transform={`translate(${model.start.x} ${model.start.y}) rotate(${model.heading})`}>
            <rect className="rw-finish-strip" x="-5" y="-15" width="10" height="30" fill={`url(#${checkersId})`} />
          </g>
        </g>
      </svg> : <p className="rw-empty">Track outline pending verified geometry.</p>}
      <span className="rw-track-note">Sector thirds and flag position are approximate · based on the session trace</span>
    </div>
    <div className="rw-track-detail">
      <p className="rw-overline">Circuit profile</p>
      <h3>{name}</h3>
      {facts.length ? <dl className="rw-track-facts">{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl> : <p className="rw-detail-intro">Circuit measurements are pending a verified event reference.</p>}
      <p className="rw-detail-intro">Purple, yellow and green divide the recorded trace into three equal distances. The checkered strip marks the trace origin as an approximate start/finish line. Official split and line positions are not yet aligned to this trace.</p>
      {namedTurns.length ? <details className="rw-turn-guide"><summary>Named turns <span>{namedTurns.length}</span></summary><ol>{namedTurns.map((corner) => <li key={corner.number}><strong>T{corner.number}</strong><span>{corner.name}</span></li>)}</ol><p>Curated turn names; positions are not marked on this map.</p></details> : null}
      {annotations.length ? <div className="rw-reference-only"><span>Sourced circuit details · positions not aligned</span><ul>{annotations.map((annotation) => <li key={annotation.id}><a href={annotation.sourceUrl} target="_blank" rel="noopener noreferrer">{annotation.label}</a>{annotation.distanceM != null ? ` · ${annotation.distanceM.toLocaleString()} m lap distance` : ""}</li>)}</ul></div> : null}
      <div className="rw-track-provenance"><span>Geometry</span><strong>{path?.source === "openf1_post_session_position" ? "OpenF1 session positions" : path?.source === "fastf1_position_parquet" ? "FastF1 session positions" : path?.source ?? "Source pending"}{path?.sourceSeason ? ` · ${path.sourceSeason}` : ""}</strong></div>
      {reference ? <p className="rw-source"><a href={reference.sourceUrl} target="_blank" rel="noopener noreferrer">{reference.sourceLabel ?? `${reference.season} circuit reference`} ↗</a> · <a href={reference.distanceSourceUrl} target="_blank" rel="noopener noreferrer">Race distance ↗</a></p> : null}
    </div>
  </div>;
}
