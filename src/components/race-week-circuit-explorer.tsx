import catalog from "@/data/race-week-circuit-catalog.json";
import { trackReferenceFor } from "@/data/race-week-reference";
import { localTrackPathForCircuit } from "@/data/track-paths";
import type { TrackPath } from "@/lib/f1.functions";
import { RaceWeekTrack } from "./race-week-track";

type CurrentCircuit = {
  id: string;
  name: string;
  location: string | null;
  country: string | null;
  lengthKm: number | null;
};

export function RaceWeekCircuitExplorer({ current, currentPath, season, selectedId, onSelect }: {
  current: CurrentCircuit;
  currentPath: TrackPath | null;
  season: number;
  selectedId: string | undefined;
  onSelect: (circuitId: string) => void;
}) {
  const entries = catalog.circuits;
  const selected = entries.find((entry) => entry.id === selectedId);
  const circuit = selected ?? entries.find((entry) => entry.id === current.id);
  const id = circuit?.id ?? current.id;
  const name = id === current.id ? current.name : circuit?.name ?? current.name;
  const location = id === current.id ? current.location ?? current.country : circuit?.location ?? circuit?.country;
  const path = id === current.id ? currentPath ?? localTrackPathForCircuit(id) : localTrackPathForCircuit(id);
  const reference = trackReferenceFor(id, season);

  return <div className="rw-circuit-explorer">
    <div className="rw-circuit-toolbar">
      <div className="rw-circuit-orientation"><span>{catalog.season} circuit archive</span><strong>{circuit ? `Round ${circuit.round.toString().padStart(2, "0")}` : "Current race"} / {location ?? "Location pending"}</strong></div>
      <div className="rw-circuit-picker"><label htmlFor="rw-circuit-select">Explore a circuit</label><select id="rw-circuit-select" value={id} disabled={!entries.length} onChange={(event) => onSelect(event.target.value)}>
        {entries.map((entry) => <option key={entry.id} value={entry.id}>{String(entry.round).padStart(2, "0")} · {entry.raceName}</option>)}
        {!entries.some((entry) => entry.id === current.id) ? <option value={current.id}>{current.name}</option> : null}
      </select></div>
    </div>
    <RaceWeekTrack path={path} reference={reference} circuitId={id} name={name} lengthKm={id === current.id ? current.lengthKm : null} />
  </div>;
}
