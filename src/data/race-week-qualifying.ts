export type RawQualifyingPrediction = {
  driverId: string;
  code: string;
  name: string;
  constructorId: string;
  rank: number;
  timeS: number;
  gapS: number;
  recentGapS: number | null;
  sameCircuitGapS: number | null;
  constructorGapS: number | null;
  raceWeekDeltaGapS: number | null;
  driverDeltaS: number | null;
  constructorDeltaS: number | null;
  formBiasScore: number | null;
  trackFitGapS: number | null;
  sourceUsefulnessScore: number | null;
  sourceUsefulnessRank: number | null;
  qualityNote: string | null;
  missingFlags: string | null;
  mode: string;
  modeLabel: string;
  sourceLabel: string;
};

export const fallbackQualifyingPredictions: RawQualifyingPrediction[] = [];
