export const COMPOUNDS: Record<string, { color: string; ink: string; letter: string; name: string }> = {
  SOFT: { color: "#e8002d", ink: "#fffffc", letter: "S", name: "Soft" },
  MEDIUM: { color: "#ffd400", ink: "#111211", letter: "M", name: "Medium" },
  HARD: { color: "#f0f0ea", ink: "#111211", letter: "H", name: "Hard" },
  INTERMEDIATE: { color: "#43b02a", ink: "#111211", letter: "I", name: "Intermediate" },
  WET: { color: "#0067ad", ink: "#fffffc", letter: "W", name: "Wet" },
};
const UNKNOWN = { color: "#6b716e", ink: "#fffffc", letter: "?", name: "Unknown" };
export const compoundOf = (name: string) => COMPOUNDS[name.toUpperCase()] ?? UNKNOWN;
