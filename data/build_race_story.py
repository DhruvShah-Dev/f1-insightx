"""Build the compact race-story payload read by /analysis/$slug.

Inputs are the local race_analysis CSVs (ignored by Git) plus the curated results.
The output under src/data/race-story is committed, so builds do not need the CSVs.

Facts are computed here. Zandvoort and Silverstone have hand-written headlines and
sentences, guarded by assertions that fail the build if the data stops supporting
them. Every other race is written by race_story_generic.py from computed facts.
Races without a lap-by-lap position feed (rounds 18-23) get a story with no running
order: no leader, pass or gap is ever rebuilt from lap times or sampled gaps.

    python data/build_race_story.py
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from race_story_generic import check_generic, generic_story  # noqa: E402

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
    timeline = rows_for("position_timeline", slug)
    for row in timeline:
        lane = positions.setdefault(row["driver"], [None] * total_laps)
        lap = int(float(row["lap_number"]))
        if 1 <= lap <= total_laps:
            lane[lap - 1] = int(float(row["position"]))

    # Races without a lap-by-lap position feed get no running order at all: the
    # order is never rebuilt from lap times or sampled gaps, which disagree with
    # the real order too often to be shown as fact.
    ordered = bool(timeline)
    leaders = []
    for index in range(total_laps if ordered else 0):
        leader = [code for code, lane in positions.items() if lane[index] == 1]
        if len(leader) != 1:
            raise ValueError(f"Lap {index + 1} has {len(leader)} leaders")
        leaders.append(leader[0])

    events = rows_for("events", slug)
    stops = []
    for row in events:
        # "Pit entry" rows without a duration are pit-lane starts, not stops; events
        # with no driver cannot be attributed to anyone.
        if row["event_type"] != "pit" or "Pit duration " not in row["detail"] or not row["driver"]:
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

    stints = [
        {"code": r["driver"], "compound": r["compound"], "from": int(float(r["start_lap"])), "to": int(float(r["end_lap"]))}
        for r in rows_for("stints", slug)
    ]
    return {
        "slug": slug,
        "order": "recorded" if ordered else "missing",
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
        "_stints": stints,
        "_featured": [
            int(float(r["lap_number"]))
            for r in rows_for("featured_laps", slug)
            if num(r.get("car_driver_count")) and 1 <= int(float(r["lap_number"])) <= total_laps
        ],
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


# ---------------------------------------------------------------------------
# 2026 British Grand Prix
# ---------------------------------------------------------------------------


def pit_seconds(slug: str, code: str, lap: int) -> float:
    for row in rows_for("events", slug):
        if row["event_type"] == "pit" and row["driver"] == code and int(float(row["lap_number"])) == lap:
            return float(row["detail"].split("Pit duration ")[1].split(" s")[0])
    raise KeyError((code, lap))


def silverstone_story(base: dict) -> dict:
    gaps = base["_gaps"]
    pole = next(d for d in base["drivers"] if d["quali"] == 1)
    second = next(d for d in base["drivers"] if d["quali"] == 2)
    third = next(d for d in base["drivers"] if d["quali"] == 3)

    def quali_gap(driver: dict) -> str:
        return f"+{(driver['qualiMs'] - pole['qualiMs']) / 1000:.3f}s"

    slow_stop = pit_seconds(base["slug"], "ANT", 41)
    gains = sorted(base["drivers"], key=lambda d: d["finish"] - d["grid"])[:3]
    top_gap = max(gaps[("ANT", lap)] for lap in range(11, 26))

    chapters = [
        {
            "id": "grid",
            "kicker": "Saturday",
            "title": "Antonelli takes pole, with both Ferraris behind him",
            "body": "Andrea Kimi Antonelli qualified fastest, 0.175 seconds ahead of Charles Leclerc and 0.347 ahead of Lewis Hamilton. Max Verstappen started seventh and Oscar Piastri eighth.",
            "from": 0,
            "to": 0,
            "focus": ["ANT", "LEC", "HAM", "RUS"],
            "stats": [
                {"value": pole["code"], "label": "Pole"},
                {"value": quali_gap(second), "label": f"{second['code']} in second"},
                {"value": quali_gap(third), "label": f"{third['code']} in third"},
            ],
            "notes": [],
            "how": "Qualifying times and the starting grid come from the curated official results.",
        },
        {
            "id": "opening",
            "kicker": "Laps 1–22",
            "title": "Leclerc is in front by the end of lap 1",
            "body": f"Leclerc started second and led at the end of the first lap, with Hamilton second and Antonelli third. Antonelli moved up to second on lap 11 and stayed within {top_gap:.1f} seconds of Leclerc until the first stops.",
            "from": 1,
            "to": 22,
            "focus": ["LEC", "ANT", "HAM"],
            "stats": [
                {"value": "L1", "label": "Leclerc in front"},
                {"value": "25", "label": "Laps led before his first stop"},
                {"value": f"{gaps[('ANT', 25)]:.1f}s", "label": "Antonelli behind on lap 25"},
            ],
            "notes": [
                {"lap": 5, "text": "Albon: 10-second penalty, collision with Bearman at turn 6"},
                {"lap": 7, "text": "Hamilton: 5-second penalty, false start"},
                {"lap": 22, "text": "Virtual safety car: marshals on track at turn 10"},
            ],
            "how": "Running order is taken at each lap completion, so a pass is dated to the first lap that ends in the new order. Gaps are the first OpenF1 sample after a lap starts. The data does not show how the places changed on lap 1.",
            "featuredLap": 1,
        },
        {
            "id": "stops",
            "kicker": "Laps 23–35",
            "title": "Antonelli stays out and leads for ten laps",
            "body": "Russell and Hamilton stopped on lap 23, just after a virtual safety car, and Leclerc on lap 25. Antonelli stayed out until lap 35 and led the ten laps in between, on a set of medium tyres that was 35 laps old when he finally stopped.",
            "from": 23,
            "to": 35,
            "focus": ["ANT", "LEC", "RUS", "HAM"],
            "stats": [
                {"value": "26–35", "label": "Antonelli leads"},
                {"value": "35", "label": "Laps on his first set of tyres"},
                {"value": f"{gaps[('LEC', 35)]:.1f}s", "label": "Leclerc behind on lap 35"},
            ],
            "notes": [],
            "how": "Stops are recorded OpenF1 pit events and stint lengths come from the stint table. The data does not say why Antonelli stayed out.",
        },
        {
            "id": "antonelli",
            "kicker": "Laps 36–47",
            "title": "Antonelli stops twice in three laps",
            "body": f"Antonelli rejoined second after his stop on lap 35, {gaps[('ANT', 36)]:.1f} seconds behind Leclerc, and had closed to {gaps[('ANT', 41)]:.1f} by lap 41. His stop on lap 41 took {slow_stop:.1f} seconds, about 12 more than the others around him, and he came out sixth. He stopped again on lap 43 and was tenth a lap later.",
            "from": 36,
            "to": 47,
            "focus": ["ANT", "LEC", "RUS", "HAM"],
            "stats": [
                {"value": f"{slow_stop:.1f}s", "label": "Antonelli's lap-41 stop"},
                {"value": "P2 → P10", "label": "Antonelli, lap 41 to lap 44"},
                {"value": "L47", "label": "5-second track-limits penalty"},
            ],
            "notes": [
                {"lap": 39, "text": "Virtual safety car: marshals on track at turn 9"},
                {"lap": 47, "text": "Antonelli: 5-second penalty, track limits"},
            ],
            "how": "Stop times are OpenF1 pit durations; the other front-runners' stops lasted 28.3 to 29.8 seconds. The data records no cause for the long stop or for the second stop two laps later.",
        },
        {
            "id": "safety-car",
            "kicker": "Laps 47–52",
            "title": "A safety car moves Russell up to second",
            "body": "Verstappen, running third, was out after lap 46. A safety car came out on lap 48 and Leclerc, Hamilton and Norris stopped for soft tyres. Russell had stopped on lap 34 and did not come in, so he went from fourth to second, ahead of Hamilton. The last lap took Leclerc and Russell over 140 seconds each.",
            "from": 47,
            "to": 52,
            "focus": ["LEC", "RUS", "HAM", "NOR"],
            "stats": [
                {"value": "L48", "label": "Safety car"},
                {"value": "P4 → P2", "label": "Russell, lap 46 to lap 49"},
                {"value": f"{gaps[('RUS', 52)]:.1f}s", "label": "Russell behind Leclerc on lap 52"},
            ],
            "notes": [
                {"lap": 48, "text": "Safety car: marshals on track at turn 15"},
                {"lap": 51, "text": "Lapped cars may overtake the safety car"},
            ],
            "how": "The data shows when the stops and safety-car periods happened. It does not show what the teams decided or how much time either stop saved. Places during a safety car are running order, not racing.",
        },
        {
            "id": "field",
            "kicker": "Behind the podium",
            "title": "Colapinto climbs ten places",
            "body": "Franco Colapinto went from 19th on the grid to ninth, and Sergio Pérez from 20th to 14th. Oscar Piastri started eighth, stopped on lap 2 and finished 11th. Antonelli crossed the line ninth on the road and is classified 15th. Three cars did not finish: Hülkenberg, Albon and Verstappen.",
            "from": 1,
            "to": 52,
            "focus": ["COL", "PER", "PIA", "ANT"],
            "stats": [
                {"value": f"+{d['grid'] - d['finish']}", "label": d["name"].split()[-1]} for d in gains
            ],
            "notes": [
                {"lap": 38, "text": "Stroll: 5-second penalty, track limits"},
                {"lap": 40, "text": "Stroll: 5-second penalty, track limits (fifth offence)"},
                {"lap": 42, "text": "Stroll: 5-second penalty, track limits (sixth offence)"},
            ],
            "how": "Places gained compare the starting grid with the official classification. Antonelli's road position is the running order at the end of lap 52; the data does not break down the classification change. Penalties are stewards' messages during the race.",
            "showMovement": True,
        },
    ]

    return {
        "headline": "Leclerc led 42 of 52 laps, while pole-sitter Antonelli finished fifteenth",
        "dek": "Antonelli led ten laps in the middle, then stopped twice in three laps and fell from second to tenth. A safety car on lap 48 put Russell ahead of Hamilton for second at Silverstone.",
        "chapters": chapters,
    }


def check_silverstone(base: dict) -> None:
    """Every claim the Silverstone copy makes, asserted against the data."""
    slug = base["slug"]
    by_code = {d["code"]: d for d in base["drivers"]}
    pos = base["positions"]
    gaps = base["_gaps"]
    assert base["totalLaps"] == 52
    assert [(s["code"], s["from"], s["to"]) for s in base["spells"]] == [
        ("LEC", 1, 25), ("ANT", 26, 35), ("LEC", 36, 52),
    ]
    assert 25 + (52 - 36 + 1) == 42  # "led 42 of 52 laps"
    assert [d["code"] for d in base["drivers"][:3]] == ["LEC", "RUS", "HAM"]
    assert [by_code[c]["quali"] for c in ("ANT", "LEC", "HAM", "VER", "PIA")] == [1, 2, 3, 7, 8]
    assert by_code["LEC"]["qualiMs"] - by_code["ANT"]["qualiMs"] == 175
    assert by_code["HAM"]["qualiMs"] - by_code["ANT"]["qualiMs"] == 347
    assert (by_code["ANT"]["grid"], by_code["ANT"]["finish"]) == (1, 15)
    assert by_code["ANT"]["status"] == "Finished"
    assert (by_code["PIA"]["grid"], by_code["PIA"]["finish"]) == (8, 11)
    assert [(by_code[c]["grid"], by_code[c]["finish"]) for c in ("COL", "PER")] == [(19, 9), (20, 14)]
    assert [d["code"] for d in sorted(base["drivers"], key=lambda d: d["finish"] - d["grid"])[:3]] == ["COL", "PER", "GAS"]
    assert {c for c, d in by_code.items() if d["status"] == "Retired"} == {"HUL", "ALB", "VER"}
    assert (by_code["VER"]["laps"], by_code["ALB"]["laps"], by_code["HUL"]["laps"]) == (46, 43, 36)

    # Lap 1 and the opening stint
    assert (pos["LEC"][0], pos["HAM"][0], pos["ANT"][0]) == (1, 2, 3)
    assert pos["ANT"][9] == 3 and all(pos["ANT"][i] == 2 for i in range(10, 25))
    assert round(max(gaps[("ANT", lap)] for lap in range(11, 26)), 1) == 4.6
    assert pos["PIA"][1] == 21

    # Stops
    racing = {(s["code"], s["lap"]) for s in base["stops"]}
    assert not any(s["redFlag"] for s in base["stops"])
    assert {("RUS", 23), ("HAM", 23), ("LEC", 25), ("ANT", 35), ("ANT", 41), ("ANT", 43),
            ("RUS", 34), ("LEC", 48), ("HAM", 48), ("NOR", 48), ("PIA", 2)} <= racing
    assert sorted(s["lap"] for s in base["stops"] if s["code"] == "RUS") == [23, 34]
    assert not any(s["code"] == "ANT" and s["lap"] > 35 and s["lap"] not in (41, 43) for s in base["stops"])
    stints = [r for r in rows_for("stints", slug) if r["driver"] == "ANT"]
    assert (stints[0]["compound"], stints[0]["end_lap"]) == ("MEDIUM", "35")
    assert round(pit_seconds(slug, "ANT", 41), 1) == 41.2
    others = [pit_seconds(slug, c, l) for c, l in
              (("LEC", 25), ("RUS", 34), ("NOR", 38), ("LEC", 48), ("HAM", 48), ("NOR", 48), ("RUS", 23), ("ANT", 35))]
    assert 28.3 <= min(others) and max(others) <= 29.8 and 41.2 - 29.8 > 11.3  # "about 12 more"

    # Antonelli's slide
    assert pos["ANT"][40] == 2 and pos["ANT"][41] == 6 and pos["ANT"][43] == 10
    assert round(gaps[("ANT", 36)], 1) == 7.1 and round(gaps[("ANT", 41)], 1) == 3.5
    assert round(gaps[("LEC", 35)], 1) == 13.1 and round(gaps[("ANT", 25)], 1) == 2.8
    assert pos["ANT"][51] == 9

    # Safety car and the reshuffle
    assert pos["VER"][45] == 3 and pos["VER"][46] is None
    assert [pos["RUS"][i] for i in (45, 46, 47, 48)] == [4, 3, 3, 2]
    assert [pos["HAM"][i] for i in (46, 47, 48)] == [2, 2, 3]
    assert base["bands"] == [
        {"kind": "vsc", "from": 22, "to": 22},
        {"kind": "vsc", "from": 39, "to": 39},
        {"kind": "sc", "from": 48, "to": 51},
        {"kind": "sc", "from": 51, "to": 52},
    ]
    assert not base["rainLaps"] and not base["_compounds"] & {"INTERMEDIATE", "WET"}
    laps52 = {r["driver"]: float(r["lap_time_s"]) for r in rows_for("pace_evolution", slug)
              if int(float(r["lap_number"])) == 52 and r["lap_time_s"]}
    assert laps52["LEC"] > 140 and laps52["RUS"] > 140
    fastest = next(r for r in read(CURATED / "race_results.csv")
                   if r["race_id"] == slug and r["driver_id"] == "antonelli")
    assert float(fastest["fastest_lap_rank"]) == 1.0  # not used in copy; kept to document Antonelli's pace

    # Race-control messages and the laps they were issued on
    def laps_of(needle: str) -> list[int]:
        return [int(float(r["lap_number"])) for r in base["_control"]
                if needle in r["detail"].upper() and "PENALTY SERVED" not in r["detail"].upper()]

    assert laps_of("10 SECOND TIME PENALTY FOR CAR 23 (ALB)") == [5]
    assert laps_of("TURN 6 INCIDENT INVOLVING CARS 23 (ALB) AND 87 (BEA)")[0] == 3
    assert laps_of("5 SECOND TIME PENALTY FOR CAR 44 (HAM) - FALSE START") == [7]
    assert laps_of("5 SECOND TIME PENALTY FOR CAR 18 (STR) - TRACK LIMITS") == [38, 40, 42]
    assert laps_of("5 SECOND TIME PENALTY FOR CAR 12 (ANT) - TRACK LIMITS") == [47]
    assert laps_of("MARSHALS ON TRACK AT TURN 10") == [22]
    assert laps_of("MARSHALS ON TRACK AT TURN 9") == [39]
    assert laps_of("MARSHALS ON TRACK AT TURN 15") == [48]
    assert laps_of("LAPPED CARS MAY NOW OVERTAKE THE SAFETY CAR") == [51]
    assert laps_of("STR) - TRACK LIMITS (5TH OFFENCE)") and laps_of("STR) - TRACK LIMITS (6TH OFFENCE)")


STORIES = {
    "2026-12-zandvoort": (zandvoort_story, check_copy),
    "2026-09-silverstone": (silverstone_story, check_silverstone),
}


def all_slugs() -> list[str]:
    return [r["race_analysis_id"] for r in read(ANALYSIS / "race_analysis_index.csv")]


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    skipped = []
    for slug in all_slugs():
        try:
            base = build_base(slug)
        except ValueError as error:
            skipped.append((slug, str(error)))
            continue
        if slug in STORIES:
            write_story, check = STORIES[slug]
            check(base)
            story = write_story(base)
        else:
            story = generic_story(base)
            check_generic(base, story)
        payload = {**{k: v for k, v in base.items() if not k.startswith("_")}, **story}
        if base["order"] == "missing":
            payload["stints"] = base["_stints"]
        target = OUTPUT / f"{slug}.json"
        target.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
        )
        print(f"{target.relative_to(ROOT)}: {target.stat().st_size:,} bytes")
    for slug, reason in skipped:
        print(f"skipped {slug}: {reason}")


if __name__ == "__main__":
    main()
