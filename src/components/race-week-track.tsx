import { useMemo } from "react";
import type { TrackPath } from "@/lib/f1.functions";
import type { TrackReference } from "@/data/race-week-reference";

type Point = { x: number; y: number };

function pathModel(path: TrackPath | null) {
  if (!path?.pathData) return null;
  const values = path.pathData.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (values.length < 16) return null;
  const points: Point[] = [];
  for (let i = 0; i + 1 < values.length; i += 2) points.push({ x: values[i]!, y: values[i + 1]! });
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
  return {
    viewBox: `${Math.min(...rx) - pad} ${Math.min(...ry) - pad} ${range(rx) + pad * 2} ${range(ry) + pad * 2}`,
    center,
    rotation,
  };
}

export function RaceWeekTrack({ path, reference, name, lengthKm }: { path: TrackPath | null; reference: TrackReference | null; name: string; lengthKm: number | null }) {
  const model = useMemo(() => pathModel(path), [path]);
  const facts = [
    { label: "Lap length", value: reference ? `${reference.lapKm.toFixed(3)} km` : lengthKm != null ? `${lengthKm.toFixed(3)} km` : null },
    { label: "Race laps", value: reference ? String(reference.laps) : null },
    { label: "Turns", value: reference ? String(reference.turns) : null },
  ].filter((fact) => fact.value !== null);

  return <div className="rw-track-layout">
    <div className="rw-track-visual">
      <div className="rw-map-caption"><span>Track trace</span><strong>{path?.sourceSeason ?? "—"}</strong></div>
      {model && path ? <svg viewBox={model.viewBox} role="img" aria-label={`${name} circuit outline from ${path.sourceSeason ?? "available"} session position data`}>
        <g transform={`rotate(${model.rotation} ${model.center.x} ${model.center.y})`}>
          <path className="rw-track-shadow" d={path.pathData} />
          <path className="rw-track-line" d={path.pathData} />
        </g>
      </svg> : <p className="rw-empty">Track outline pending verified geometry.</p>}
      <span className="rw-track-note">Session position trace · orientation adjusted for display</span>
    </div>
    <div className="rw-track-detail">
      <p className="rw-overline">Circuit profile</p>
      <h3>{name}</h3>
      {facts.length ? <dl className="rw-track-facts">{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl> : <p className="rw-detail-intro">Circuit measurements are pending a verified event reference.</p>}
      <p className="rw-detail-intro">The outline comes from a recorded session position trace. Exact start, sector, corner and pit positions are shown only after they are verified against this path.</p>
      {reference?.annotations.length ? <div className="rw-reference-only"><span>Sourced circuit details · positions not aligned</span><ul>{reference.annotations.map((annotation) => <li key={annotation.id}><a href={annotation.sourceUrl} target="_blank" rel="noopener noreferrer">{annotation.label}</a>{annotation.distanceM != null ? ` · ${annotation.distanceM.toLocaleString()} m lap distance` : ""}</li>)}</ul></div> : null}
      <div className="rw-track-provenance"><span>Geometry</span><strong>{path?.source === "openf1_post_session_position" ? "OpenF1 session positions" : path?.source === "fastf1_position_parquet" ? "FastF1 session positions" : path?.source ?? "Source pending"}{path?.sourceSeason ? ` · ${path.sourceSeason}` : ""}</strong></div>
      {reference ? <p className="rw-source"><a href={reference.sourceUrl} target="_blank" rel="noopener noreferrer">{reference.sourceLabel ?? `${reference.season} circuit reference`} ↗</a> · <a href={reference.distanceSourceUrl} target="_blank" rel="noopener noreferrer">Race distance ↗</a></p> : null}
    </div>
  </div>;
}
