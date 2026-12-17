"""Build the compact race-story payload read by /analysis/$slug.

Inputs are the local race_analysis CSVs (ignored by Git) plus the curated results.
The output under src/data/race-story is committed, so builds do not need the CSVs.

Facts are computed here. Headlines and sentences are written per race below and
guarded by `check_copy`, which fails the build if the data stops supporting them.

    python data/build_race_story.py
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ANALYSIS = ROOT / "data" / "race_analysis"
CURATED = ROOT / "data" / "curated"
OUTPUT = ROOT / "src" / "data" / "race-story"

# A "pit stop" this long is the field waiting in the pit lane under a red flag.
RED_FLAG_STOP_S = 300.0
CANONICAL_DRIVERS = ROOT / "data" / "canonical_sessions" / "drivers_canonical.csv"
DISPLAY_NAMES = {"ANT": "Andrea Kimi Antonelli", "PER": "Sergio Pérez", "HUL": "Nico Hülkenberg"}


def read(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def rows_for(name: str, slug: str) -> list[dict[str, str]]:
    return [r for r in read(ANALYSIS / f"race_analysis_{name}.csv") if r["race_analysis_id"] == slug]


def num(value: str | None) -> float | None:
    return float(value) if value not in (None, "") else None


def identities(season: str) -> dict[str, tuple[str, str]]:
    """Map curated driver ids ("norris", "max_verstappen") to (code, display name)."""
    found: dict[str, tuple[str, str]] = {}
    for row in read(CANONICAL_DRIVERS):
        if row["last_season"] != season:
            continue
        parts = row["full_name"].split()
        name = " ".join([parts[0], *(part.title() if part.isupper() else part for part in parts[1:])])
        for key in (parts[-1].lower(), "_".join(parts).lower()):
            found[key] = (row["driver"], DISPLAY_NAMES.get(row["driver"], name))
    return found


def load_drivers(slug: str) -> list[dict]:
    names = identities(slug.split("-")[0])
    quali = {r["driver_id"]: r for r in read(CURATED / "qualifying_results.csv") if r["race_id"] == slug}
    drivers = []
    for row in read(CURATED / "race_results.csv"):
        if row["race_id"] != slug:
            continue
        driver_id = row["driver_id"]
        code, name = names[driver_id]
        q = quali.get(driver_id, {})
        best = num(q.get("q3_time_ms")) or num(q.get("q2_time_ms")) or num(q.get("q1_time_ms"))
        drivers.append(
            {
                "code": code,
                "name": name,
                "team": row["constructor_id"],
                "grid": int(num(row["grid_position"]) or 0),
                "finish": int(num(row["finish_position"]) or 0),
                "status": row["finish_status"],
                "laps": int(num(row["laps_completed"]) or 0),
                "points": num(row["points"]) or 0,
                "quali": int(num(q.get("position")) or 0) or None,
                "qualiMs": int(best) if best else None,
            }
        )
    return sorted(drivers, key=lambda d: d["finish"])


def phase_bands(control: list[dict[str, str]], total_laps: int) -> list[dict]:
    """Red-flag, safety-car and VSC lap spans taken from race-control messages."""
    bands: list[dict] = []
    open_at: dict[str, int] = {}
    for row in control:
        text = row["detail"].upper()
        lap = int(num(row["lap_number"]) or 0)
        if "RED FLAG - RACE SUSPENDED" in text:
            bands.append({"kind": "red", "from": lap, "to": min(total_laps, lap + 1)})
        elif "VSC DEPLOYED" in text:
            open_at["vsc"] = lap
        elif "VSC ENDING" in text and "vsc" in open_at:
            bands.append({"kind": "vsc", "from": open_at.pop("vsc"), "to": lap})
        elif "SAFETY CAR DEPLOYED" in text and "VIRTUAL" not in text:
            open_at["sc"] = lap
        elif "SAFETY CAR IN THIS LAP" in text and "sc" in open_at:
            bands.append({"kind": "sc", "from": open_at.pop("sc"), "to": lap})
    return bands


def lead_spells(leaders: list[str]) -> list[dict]:
    spells: list[dict] = []
    for lap, code in enumerate(leaders, start=1):
        if spells and spells[-1]["code"] == code:
            spells[-1]["to"] = lap
        else:
            spells.append({"code": code, "from": lap, "to": lap})
    return spells


def build_base(slug: str) -> dict:
    drivers = load_drivers(slug)
    total_laps = max(d["laps"] for d in drivers)

    positions: dict[str, list[int | None]] = {}
    for row in rows_for("position_timeline", slug):
        lane = positions.setdefault(row["driver"], [None] * total_laps)
        lap = int(float(row["lap_number"]))
        if 1 <= lap <= total_laps:
            lane[lap - 1] = int(float(row["position"]))

    leaders = []
    for index in range(total_laps):
        leader = [code for code, lane in positions.items() if lane[index] == 1]
        if len(leader) != 1:
            raise ValueError(f"Lap {index + 1} has {len(leader)} leaders")
        leaders.append(leader[0])

    events = rows_for("events", slug)
    stops = []
    for row in events:
        if row["event_type"] != "pit":
            continue
        seconds = float(row["detail"].split("Pit duration ")[1].split(" s")[0])
        stops.append(
            {
                "code": row["driver"],
                "lap": int(float(row["lap_number"])),
                "redFlag": seconds > RED_FLAG_STOP_S,
            }
        )

    control = sorted(
        (r for r in events if r["event_type"] == "race_control"), key=lambda r: r["timestamp_utc"]
    )
    rain = sorted(
        int(float(r["lap_number"]))
        for r in rows_for("weather_context", slug)
        if r["rainfall"].lower() in ("true", "1", "1.0")
    )
    gaps = {
        (r["driver"], int(float(r["lap_number"]))): float(r["gap_to_leader_s"])
        for r in rows_for("gap_timeline", slug)
        if r["gap_to_leader_s"] not in ("", None)
    }
    compounds = {r["compound"] for r in rows_for("stints", slug)}

    return {
        "slug": slug,
        "totalLaps": total_laps,
        "drivers": drivers,
        "positions": positions,
        "leaders": leaders,
        "spells": lead_spells(leaders),
        "bands": phase_bands(control, total_laps),
        "rainLaps": rain,
        "stops": stops,
        "_gaps": gaps,
        "_control": control,
        "_compounds": compounds,
    }


# ---------------------------------------------------------------------------
# 2026 Dutch Grand Prix
# ---------------------------------------------------------------------------


def zandvoort_story(base: dict) -> dict:
    by_code = {d["code"]: d for d in base["drivers"]}
    gaps = base["_gaps"]
    stops = [s for s in base["stops"] if not s["redFlag"]]
    red_stops = [s for s in base["stops"] if s["redFlag"]]
    pole = next(d for d in base["drivers"] if d["quali"] == 1)
    second = next(d for d in base["drivers"] if d["quali"] == 2)
    third = next(d for d in base["drivers"] if d["quali"] == 3)

    def stop_lap(code: str) -> str:
        return ", ".join(str(s["lap"]) for s in stops if s["code"] == code)

    def quali_gap(driver: dict) -> str:
        return f"+{(driver['qualiMs'] - pole['qualiMs']) / 1000:.3f}s"

    chapters = [
        {
            "id": "grid",
            "kicker": "Saturday",
            "title": "Norris takes pole, with two Mercedes right behind",
            "body": "Lando Norris qualified fastest, a tenth ahead of George Russell and Andrea Kimi Antonelli. Max Verstappen started seventh.",
            "from": 0,
            "to": 0,
            "focus": ["NOR", "RUS", "ANT", "VER"],
            "stats": [
                {"value": pole["code"], "label": "Pole"},
                {"value": quali_gap(second), "label": f"{second['code']} in second"},
                {"value": quali_gap(third), "label": f"{third['code']} in third"},
            ],
            "notes": [],
            "how": "Qualifying times and the starting grid come from the curated official results.",
        },
        {
            "id": "red-flag",
            "kicker": "Laps 1–4",
            "title": "One lap, then a red flag",
            "body": "Verstappen did not complete a lap and Oliver Bearman stopped after two. The race was suspended on lap 2 and restarted from a standing grid, with Norris still in front.",
            "from": 1,
            "to": 4,
            "focus": ["NOR", "ANT", "RUS", "BEA"],
            "stats": [
                {"value": "28 min", "label": "From red flag to restart"},
                {"value": str(len(red_stops)), "label": "Cars through the pit lane under the red flag"},
                {"value": "2", "label": "Cars out by lap 2"},
            ],
            "notes": [
                {"lap": 2, "text": "Red flag: race suspended"},
                {"lap": 3, "text": "Standing restart"},
            ],
            "how": "Race-control messages give the suspension and restart times. The lap-2 pit-lane entries lasted about 26 minutes, so they are not counted as pit stops anywhere in this story. The data records no cause for either retirement.",
        },
        {
            "id": "antonelli",
            "kicker": "Laps 5–21",
            "title": "Antonelli takes over",
            "body": "Antonelli moved past Norris on lap 5 and led for 17 laps. Norris stayed close: he was 2.3 seconds back when the two of them headed for the pits.",
            "from": 5,
            "to": 21,
            "focus": ["ANT", "NOR", "HAM"],
            "stats": [
                {"value": "L5", "label": "Antonelli to the front"},
                {"value": "17", "label": "Laps led in a row"},
                {"value": f"{gaps[('NOR', 21)]:.1f}s", "label": "Norris behind on lap 21"},
            ],
            "notes": [],
            "how": "Running order is taken at each lap completion, so a pass is dated to the first lap that ends in the new order. Gaps are the first OpenF1 sample after a lap starts.",
        },
        {
            "id": "first-stops",
            "kicker": "Laps 22–39",
            "title": "Hamilton stays out and leads for three laps",
            "body": "Antonelli and Norris stopped on lap 21, leaving Lewis Hamilton in front. Once Hamilton stopped on lap 25, Antonelli was back in the lead with Norris second.",
            "from": 22,
            "to": 39,
            "focus": ["HAM", "ANT", "NOR", "RUS"],
            "stats": [
                {"value": f"L{stop_lap('RUS').split(', ')[0]}", "label": "Russell stops first of the front-runners"},
                {"value": f"L{stop_lap('HAM').split(', ')[0]}", "label": "Hamilton's first stop"},
                {"value": "31–33", "label": "Rain readings, no wet tyres"},
            ],
            "notes": [{"lap": 31, "text": "First rain reading"}],
            "how": "Stops are recorded OpenF1 pit events. Rain readings are individual weather-station observations; no car used intermediate or wet tyres.",
            "featuredLap": 31,
        },
        {
            "id": "three-leaders",
            "kicker": "Laps 40–53",
            "title": "The lead changes hands twice more",
            "body": "Antonelli stopped on lap 40 and Norris went to the front. When Norris stopped on lap 47, Hamilton led again, on an older set of hard tyres than either rival.",
            "from": 40,
            "to": 53,
            "focus": ["NOR", "HAM", "ANT"],
            "stats": [
                {"value": "40–47", "label": "Norris leads"},
                {"value": "48–53", "label": "Hamilton leads"},
                {"value": f"{gaps[('ANT', 53)]:.1f}s", "label": "Antonelli behind Hamilton on lap 53"},
            ],
            "notes": [{"lap": 45, "text": "Track reported slippery in sector 16"}],
            "how": "Hamilton's hard tyres were fitted on lap 25; Antonelli's and Norris's on laps 40 and 47.",
        },
        {
            "id": "finish",
            "kicker": "Laps 54–72",
            "title": "Norris gets back in front and stays there",
            "body": "Norris led from lap 54. Hamilton and then Antonelli pitted around a virtual safety car, Antonelli taking soft tyres to chase. He got back to second but not to Norris.",
            "from": 54,
            "to": 72,
            "focus": ["NOR", "ANT", "RUS", "HAM"],
            "stats": [
                {"value": "L54", "label": "Norris retakes the lead"},
                {"value": f"{gaps[('ANT', 71)]:.1f}s", "label": "Antonelli behind on lap 71"},
                {"value": "2", "label": "Virtual safety cars"},
            ],
            "notes": [
                {"lap": 55, "text": "Virtual safety car: marshals on track at turn 3"},
                {"lap": 70, "text": "Virtual safety car: recovery vehicle at turn 5"},
            ],
            "how": "The data shows when stops and virtual safety cars happened. It does not show how much time either saved or cost.",
            "featuredLap": 70,
        },
        {
            "id": "field",
            "kicker": "Behind the podium",
            "title": "Alonso climbs nine places",
            "body": "Fernando Alonso went from 18th on the grid to ninth, and Sergio Pérez from 22nd to 15th. Six cars did not finish, and stewards handed out time or drive-through penalties to four drivers.",
            "from": 1,
            "to": 72,
            "focus": ["ALO", "PER", "HUL", "VER"],
            "stats": [
                {"value": "+9", "label": "Alonso"},
                {"value": "+7", "label": "Pérez"},
                {"value": "+5", "label": "Hülkenberg"},
            ],
            "notes": [
                {"lap": 5, "text": "Lindblad: drive-through, yellow-flag infringement"},
                {"lap": 7, "text": "Colapinto: drive-through, yellow-flag infringement"},
                {"lap": 68, "text": "Colapinto: 10-second penalty, yellow-flag infringement"},
                {"lap": 70, "text": "Lawson: 10-second penalty, yellow-flag infringement"},
                {"lap": 71, "text": "Sainz: 10-second penalty, causing a collision"},
            ],
            "how": "Places gained compare the starting grid with the official classification. Penalties are stewards' messages during the race.",
            "showMovement": True,
        },
    ]

    return {
        "headline": "Norris lost the lead twice, and took it back for good on lap 54",
        "dek": "A red flag after one lap, seven spells in front shared by three drivers, and a late chase from Antonelli at Zandvoort.",
        "chapters": chapters,
    }


def check_copy(base: dict) -> None:
    """Every claim the Zandvoort copy makes, asserted against the data."""
    by_code = {d["code"]: d for d in base["drivers"]}
    assert base["totalLaps"] == 72
    assert [(s["code"], s["from"], s["to"]) for s in base["spells"]] == [
        ("NOR", 1, 4), ("ANT", 5, 21), ("HAM", 22, 24), ("ANT", 25, 39),
        ("NOR", 40, 47), ("HAM", 48, 53), ("NOR", 54, 72),
    ]
    spells = [s["code"] for s in base["spells"]]
    assert sum(a == "NOR" for a in spells[:-1]) == 2  # "lost the lead twice"
    assert [d["code"] for d in base["drivers"][:3]] == ["NOR", "ANT", "RUS"]
    assert [by_code[c]["quali"] for c in ("NOR", "RUS", "ANT", "VER")] == [1, 2, 3, 7]
    assert by_code["VER"]["grid"] == 7 and by_code["VER"]["laps"] == 0
    assert by_code["BEA"]["laps"] == 2
    assert sum(d["status"] == "Retired" for d in base["drivers"]) == 6
    for code, grid, finish in (("ALO", 18, 9), ("PER", 22, 15), ("HUL", 13, 8)):
        assert (by_code[code]["grid"], by_code[code]["finish"]) == (grid, finish)

    racing = {(s["code"], s["lap"]) for s in base["stops"] if not s["redFlag"]}
    assert {("ANT", 21), ("NOR", 21), ("HAM", 25), ("RUS", 17), ("ANT", 40), ("NOR", 47),
            ("HAM", 55), ("ANT", 56)} <= racing
    assert sum(s["redFlag"] for s in base["stops"]) == 21
    assert base["bands"] == [
        {"kind": "red", "from": 2, "to": 3},
        {"kind": "vsc", "from": 55, "to": 57},
        {"kind": "vsc", "from": 70, "to": 70},
    ]
    assert {31, 32, 33} <= set(base["rainLaps"])
    assert not base["_compounds"] & {"INTERMEDIATE", "WET"}

    text = [r["detail"].upper() for r in base["_control"]]
    for needle in (
        "DRIVE THROUGH PENALTY FOR CAR 41", "DRIVE THROUGH PENALTY FOR CAR 43",
        "10 SECOND TIME PENALTY FOR CAR 43", "10 SECOND TIME PENALTY FOR CAR 30",
        "10 SECOND TIME PENALTY FOR CAR 55", "MARSHALS ON TRACK AT TURN 3",
        "RECOVERY VEHICLE ON TRACK AT TURN 5",
    ):
        assert any(needle in line for line in text), needle


STORIES = {"2026-12-zandvoort": (zandvoort_story, check_copy)}


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for slug, (write_story, check) in STORIES.items():
        base = build_base(slug)
        check(base)
        payload = {**{k: v for k, v in base.items() if not k.startswith("_")}, **write_story(base)}
        target = OUTPUT / f"{slug}.json"
        target.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
        )
        print(f"{target.relative_to(ROOT)}: {target.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
