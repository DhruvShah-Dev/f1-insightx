/** Account-backed storage for pick cards. Row-level security enforces ownership and the lock. */
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { PickChallenge } from "@/lib/f1.functions";

export type Card = Record<string, string>;
export type Cards = Record<string, Card>;

type Insert = Database["public"]["Tables"]["user_race_picks"]["Insert"];

// Slot id used by the UI -> column, apart from the two per-race "P<n> finisher" slots.
const FIXED_COLUMNS = {
  r1: "race_p1_driver_id",
  r2: "race_p2_driver_id",
  r3: "race_p3_driver_id",
  q1: "qualifying_p1_driver_id",
  q2: "qualifying_p2_driver_id",
  q3: "qualifying_p3_driver_id",
  sq1: "sprint_pole_driver_id",
  s1: "sprint_winner_driver_id",
  "fastest-lap": "fastest_lap_driver_id",
  "fastest-pit": "fastest_pit_stop_driver_id",
} as const;
const RANDOM_COLUMNS = ["random_position_1_driver_id", "random_position_2_driver_id"] as const;

function columnsFor(challenge: PickChallenge) {
  return [
    ...Object.entries(FIXED_COLUMNS),
    ...challenge.randomPositions.flatMap((position, index) => {
      const column = RANDOM_COLUMNS[index];
      return column ? [[`random-${position}`, column] as const] : [];
    }),
  ];
}

export async function loadCards(userId: string, challenges: PickChallenge[]): Promise<Cards> {
  const { data, error } = await supabase.from("user_race_picks").select("*").eq("user_id", userId);
  if (error) throw error;

  const cards: Cards = {};
  for (const row of data) {
    const challenge = challenges.find((entry) => entry.raceId === row.race_id);
    if (!challenge) continue;
    const card: Card = {};
    for (const [slot, column] of columnsFor(challenge)) {
      const driverId = row[column];
      if (driverId) card[slot] = driverId;
    }
    cards[row.race_id] = card;
  }
  return cards;
}

export async function saveCard(userId: string, challenge: PickChallenge, card: Card) {
  const row: Insert = {
    id: `${userId}|${challenge.raceId}`,
    user_id: userId,
    race_id: challenge.raceId,
  };
  // Every column is written, so a cleared slot is cleared on the server too.
  for (const [slot, column] of columnsFor(challenge)) row[column] = card[slot] ?? null;

  const { error } = await supabase
    .from("user_race_picks")
    .upsert(row, { onConflict: "user_id,race_id" });
  if (error) throw error;
}
