import trackPathsRaw from "../../data/race_week/circuit_track_paths.json?raw";

export type LocalTrackPath = {
  circuitId: string;
  pathData: string;
  rotation: number;
  source: string | null;
  sourceSeason: number | null;
  sectorSplitFractions?: [number, number];
  raceLaps?: number | null;
};

type TrackPathArtifact = {
  circuitId?: string;
  pathData?: string;
  rotationDegrees?: number;
  source?: string;
  season?: number;
  sectorSplitFractions?: number[];
  raceLaps?: number | null;
};

const trackPaths = JSON.parse(trackPathsRaw) as Record<string, TrackPathArtifact>;

export function localTrackPathForCircuit(circuitId?: string | null): LocalTrackPath | null {
  if (!circuitId) return null;
  const artifact = trackPaths[circuitId];
  if (!artifact?.pathData) return null;
  const splits = artifact.sectorSplitFractions;
  const sectorSplitFractions = splits?.length === 2 && splits.every(Number.isFinite) && 0 < splits[0]! && splits[0]! < splits[1]! && splits[1]! < 1
    ? [splits[0]!, splits[1]!] as [number, number]
    : undefined;
  return {
    circuitId: artifact.circuitId ?? circuitId,
    pathData: artifact.pathData,
    rotation: Number(artifact.rotationDegrees ?? 0),
    source: artifact.source ?? null,
    sourceSeason: artifact.season ?? null,
    ...(sectorSplitFractions ? { sectorSplitFractions } : {}),
    raceLaps: artifact.raceLaps ?? null,
  };
}
