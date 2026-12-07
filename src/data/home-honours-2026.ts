// Frozen final standings for the 2026 homepage retrospective.
// Source: validated round 23 driver_standings and constructor_standings.
export const homeHonours2026 = {
  season: 2026,
  finalRound: 23,
  drivers: [
    { position: 1, name: "Andrea Kimi Antonelli", code: "ANT", team: "Mercedes", points: 442 },
    { position: 2, name: "Max Verstappen", code: "VER", team: "Red Bull Racing", points: 341 },
    { position: 3, name: "George Russell", code: "RUS", team: "Mercedes", points: 294 },
  ],
  constructors: [
    { position: 1, name: "Mercedes", points: 736 },
    { position: 2, name: "Ferrari", points: 545 },
    { position: 3, name: "Red Bull Racing", points: 485 },
  ],
} as const;

export const testing2027 = {
  venue: "Bahrain International Circuit",
  location: "Sakhir, Bahrain",
  dates: "24–27 February 2027",
  days: ["24", "25", "26", "27"],
  source: "https://www.formula1.com/en/racing/2027/pre-season-testing",
} as const;
