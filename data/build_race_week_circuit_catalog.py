"""Build the compact, mapped circuit selector used by RaceWeek."""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src/data/race-week-circuit-catalog.json"


def read_csv(name: str) -> list[dict[str, str]]:
    with (ROOT / "data/curated" / name).open(encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def build() -> str:
    state = json.loads((ROOT / "data/season_state.json").read_text(encoding="utf-8"))
    paths = json.loads((ROOT / "data/race_week/circuit_track_paths.json").read_text(encoding="utf-8"))
    circuits = {row["id"]: row for row in read_csv("circuits.csv")}
    season = int(state["season"])
    catalog = []
    for race in sorted(read_csv("races.csv"), key=lambda row: (int(row["season"]), int(row["round"]))):
        if int(race["season"]) != season:
            continue
        circuit_id = race["circuit_id"]
        if not paths.get(circuit_id, {}).get("pathData"):
            continue
        circuit = circuits.get(circuit_id, {})
        catalog.append({
            "id": circuit_id,
            "round": int(race["round"]),
            "raceName": race["race_name"],
            "name": circuit.get("name") or circuit_id.replace("_", " ").title(),
            "location": circuit.get("location") or None,
            "country": circuit.get("country") or None,
        })
    return json.dumps({"season": season, "circuits": catalog}, ensure_ascii=False, indent=2) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check the tracked catalog without writing it")
    args = parser.parse_args()
    expected = build()
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != expected:
            raise SystemExit("RaceWeek circuit catalog is out of date")
        print("RaceWeek circuit catalog is current")
    else:
        OUTPUT.write_text(expected, encoding="utf-8")
        print(f"Wrote {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
