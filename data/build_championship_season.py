"""Build the compact 2026 championship dataset used by the Championship page.

Reads the validated curated tables and writes src/data/championship-2026.json:
rounds, per-round cumulative standings (sprint points included), and every
race / sprint / qualifying result keyed by driver code. The page derives
all of its charts and stat boards from this one structure.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data"))
from build_web_fallback import CURRENT_DRIVER_NAMES  # noqa: E402

CURATED = ROOT / "data" / "curated"
OUT = ROOT / "src" / "data" / "championship-2026.json"
SEASON = 2026


def read(name: str) -> pd.DataFrame:
    return pd.read_csv(CURATED / name)


def num(value):
    return None if pd.isna(value) else int(value)


def main() -> None:
    races = read("races.csv")
    races = races[races["season"] == SEASON].sort_values("round")
    race_ids = list(races["id"])
    round_of = dict(zip(races["id"], races["round"].astype(int)))
    code = {k: v[0] for k, v in CURRENT_DRIVER_NAMES.items()}
    name = {v[0]: v[1] for v in CURRENT_DRIVER_NAMES.values()}
    drivers_csv = read("drivers.csv").set_index("id")

    def driver_code(driver_id: str) -> str:
        if driver_id in code:
            return code[driver_id]
        c = drivers_csv.loc[driver_id, "driver_code"]
        code[driver_id] = str(c) if isinstance(c, str) else driver_id[:3].upper()
        name.setdefault(code[driver_id], str(drivers_csv.loc[driver_id, "full_name"]))
        return code[driver_id]

    race_res = read("race_results.csv")
    race_res = race_res[race_res["race_id"].isin(race_ids)]
    sprint = read("sprint_results.csv")
    sprint = sprint[sprint["race_id"].isin(race_ids)]
    quali = read("qualifying_results.csv")
    quali = quali[quali["race_id"].isin(race_ids)]
    sprint_by = {(r.race_id, r.driver_id): r for r in sprint.itertuples()}
    quali_by = {(r.race_id, r.driver_id): r for r in quali.itertuples()}

    results = []
    for r in race_res.itertuples():
        s = sprint_by.get((r.race_id, r.driver_id))
        q = quali_by.get((r.race_id, r.driver_id))
        results.append({
            "round": round_of[r.race_id],
            "code": driver_code(r.driver_id),
            "team": r.constructor_id,
            "grid": num(r.grid_position),
            "finish": num(r.finish_position),
            "points": float(r.points) if not pd.isna(r.points) else 0,
            "status": r.finish_status,
            "laps": num(r.laps_completed),
            "fl": num(r.fastest_lap_rank),
            "quali": num(q.position) if q is not None else None,
            "sprintFinish": num(s.finish_position) if s is not None else None,
            "sprintGrid": num(s.grid_position) if s is not None else None,
            "sprintPoints": float(s.points) if s is not None and not pd.isna(s.points) else 0,
        })

    ds = read("driver_standings.csv")
    ds = ds[ds["season"] == SEASON]
    progression = [
        {"round": int(rnd), "entries": [
            {"code": driver_code(e.driver_id), "team": e.constructor_id,
             "points": float(e.points), "position": int(e.standing_position), "wins": int(e.wins)}
            for e in grp.itertuples()]}
        for rnd, grp in ds.sort_values("round").groupby("round")
    ]
    cs = read("constructor_standings.csv")
    cs = cs[cs["season"] == SEASON]
    cons_progression = [
        {"round": int(rnd), "entries": [
            {"id": e.constructor_id, "points": float(e.points),
             "position": int(e.standing_position), "wins": int(e.wins)}
            for e in grp.itertuples()]}
        for rnd, grp in cs.sort_values("round").groupby("round")
    ]

    out = {
        "season": SEASON,
        "rounds": [
            {"round": int(r.round), "name": r.race_name, "circuit": r.circuit_id,
             "sprint": bool(r.sprint_weekend), "date": r.scheduled_at[:10]}
            for r in races.itertuples()
        ],
        "names": name,
        "results": results,
        "progression": progression,
        "constructorProgression": cons_progression,
    }
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB): {len(results)} results, {len(progression)} rounds")


if __name__ == "__main__":
    main()
