// Shape of the files written by data/build_race_story.py.

export type StoryDriver = {
  code: string;
  name: string;
  team: string;
  grid: number;
  finish: number;
  status: string;
  laps: number;
  points: number;
  quali: number | null;
  qualiMs: number | null;
};

export type StoryBand = { kind: "red" | "sc" | "vsc"; from: number; to: number };
export type StoryStop = { code: string; lap: number; redFlag: boolean };
export type StorySpell = { code: string; from: number; to: number };
export type StoryStint = { code: string; compound: string; from: number; to: number };

export type StoryChapter = {
  id: string;
  kicker: string;
  title: string;
  body: string;
  /** Lap window highlighted on the race chart. 0 is the starting grid. */
  from: number;
  to: number;
  focus: string[];
  stats: { value: string; label: string }[];
  notes: { lap: number; text: string }[];
  how: string;
  featuredLap?: number;
  showMovement?: boolean;
};

export type RaceStoryData = {
  slug: string;
  /** "missing": no lap-by-lap running order exists, so positions, leaders and spells are empty. */
  order?: "recorded" | "missing";
  /** Tyre stints, written only when the running order is missing. */
  stints?: StoryStint[];
  headline: string;
  dek: string;
  totalLaps: number;
  drivers: StoryDriver[];
  positions: Record<string, (number | null)[]>;
  leaders: string[];
  spells: StorySpell[];
  bands: StoryBand[];
  rainLaps: number[];
  stops: StoryStop[];
  chapters: StoryChapter[];
};
