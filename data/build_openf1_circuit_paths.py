"""Build current-season circuit paths and sector splits from staged OpenF1 laps and locations."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd

from build_fastf1_track_paths import fit_points_to_path, simplify_points


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUTPUT = DATA / "race_week/circuit_track_paths.json"


def read_lap_path(session_dir: Path) -> dict | None:
    laps_path = session_dir / "laps.csv"
    location_path = session_dir / "location.csv"
    if not laps_path.exists() or not location_path.exists():
        return None

    laps = pd.read_csv(laps_path, low_memory=False)
    location = pd.read_csv(location_path, usecols=["date", "driver_number", "x", "y", "z"], low_memory=False)
    for column in ("lap_duration", "duration_sector_1", "duration_sector_2", "duration_sector_3"):
        laps[column] = pd.to_numeric(laps[column], errors="coerce")
    laps["date_start"] = pd.to_datetime(laps["date_start"], utc=True, errors="coerce", format="mixed")
    sector_total = laps[["duration_sector_1", "duration_sector_2", "duration_sector_3"]].sum(axis=1, min_count=3)
    valid = laps["lap_duration"].gt(0) & laps["date_start"].notna()
    valid &= (sector_total - laps["lap_duration"]).abs().le(0.5)
    valid &= ~laps["is_pit_out_lap"].fillna(False).astype(str).str.lower().eq("true")
    candidates = laps[valid].sort_values("lap_duration")

    location["date"] = pd.to_datetime(location["date"], utc=True, errors="coerce", format="mixed")
    location = location.dropna(subset=["date", "driver_number", "x", "y"])
    location = location[~(location["x"].eq(0) & location["y"].eq(0) & location["z"].eq(0))]
    by_driver = {int(number): frame.sort_values("date") for number, frame in location.groupby("driver_number")}

    for _, lap in candidates.iterrows():
        driver_number = int(lap["driver_number"])
        driver = by_driver.get(driver_number)
        if driver is None:
            continue
        start = lap["date_start"]
        duration = float(lap["lap_duration"])
        end = start + pd.to_timedelta(duration, unit="s")
        trace = driver[driver["date"].between(start - pd.Timedelta(seconds=2), end + pd.Timedelta(seconds=2), inclusive="both")].drop_duplicates("date")
        if len(trace) < 150:
            continue
        times = (trace["date"] - start).dt.total_seconds().to_numpy()
        if times[0] > 0 or times[-1] < duration or np.diff(times).max() > 2.5:
            continue
        raw_coordinates = trace[["x", "y"]].to_numpy(dtype=float)
        inside = (times > 0) & (times < duration)
        coordinates = np.vstack((
            [np.interp(0, times, raw_coordinates[:, 0]), np.interp(0, times, raw_coordinates[:, 1])],
            raw_coordinates[inside],
            [np.interp(duration, times, raw_coordinates[:, 0]), np.interp(duration, times, raw_coordinates[:, 1])],
        ))
        times = np.r_[0, times[inside], duration]
        xs, ys = coordinates[:, 0], coordinates[:, 1]
        diagonal = math.hypot(np.ptp(xs), np.ptp(ys))
        closure = math.dist(coordinates[0], coordinates[-1]) / max(diagonal, 1.0)
        if closure > 0.04:
            continue
        distances = np.r_[0, np.hypot(np.diff(xs), np.diff(ys)).cumsum()]
        if distances[-1] <= 0:
            continue
        split_1 = float(np.interp(float(lap["duration_sector_1"]), times, distances) / distances[-1])
        split_2 = float(np.interp(float(lap["duration_sector_1"] + lap["duration_sector_2"]), times, distances) / distances[-1])
        if not (0.05 < split_1 < 0.6 and 0.4 < split_2 < 0.95 and split_2 > split_1 + 0.1):
            continue
        simplified = simplify_points([tuple(point) for point in coordinates], minimum_distance=18.0)
        if len(simplified) < 80:
            continue
        return {
            "driverNumber": driver_number,
            "lapNumber": int(lap["lap_number"]),
            "pathData": fit_points_to_path(simplified),
            "sectorSplitFractions": [round(split_1, 5), round(split_2, 5)],
            "closureRatio": round(closure, 5),
        }
    return None


def race_laps_for_meeting(meeting_dir: Path) -> int | None:
    sessions = sorted(meeting_dir.glob("*_R"))
    if len(sessions) != 1 or not (sessions[0] / "session_result.csv").exists():
        return None
    results = pd.read_csv(sessions[0] / "session_result.csv", usecols=["position", "number_of_laps"])
    results["position"] = pd.to_numeric(results["position"], errors="coerce")
    winners = results[results["position"].eq(1)]
    if winners.empty:
        return None
    laps = pd.to_numeric(winners.iloc[0]["number_of_laps"], errors="coerce")
    return int(laps) if pd.notna(laps) and laps > 0 else None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--season", type=int, default=None)
    parser.add_argument("--require-all", action="store_true", help="Fail if any scheduled circuit lacks a complete OpenF1 lap")
    args = parser.parse_args()
    state = json.loads((DATA / "season_state.json").read_text(encoding="utf-8"))
    season = args.season or int(state["season"])
    races = pd.read_csv(DATA / "curated/races.csv")
    races = races[races["season"].eq(season)].sort_values("round")
    meetings_path = DATA / f"staged/openf1/{season}/meetings.csv"
    if not meetings_path.exists():
        if args.require_all:
            raise RuntimeError(f"OpenF1 meetings are unavailable for {season}")
        print(f"No staged OpenF1 meetings for {season}")
        return
    meetings = pd.read_csv(meetings_path)
    meetings["race_date"] = pd.to_datetime(meetings["date_end"], utc=True, errors="coerce").dt.date
    payload = json.loads(OUTPUT.read_text(encoding="utf-8")) if OUTPUT.exists() else {}
    updates: dict[str, dict] = {}

    def unavailable(reason: str) -> None:
        if args.require_all:
            raise RuntimeError(reason)
        print(f"Skipping: {reason}")

    for _, race in races.iterrows():
        race_date = pd.Timestamp(race["scheduled_at"]).date()
        match = meetings[meetings["race_date"].eq(race_date)]
        if len(match) != 1:
            unavailable(f"Expected one OpenF1 meeting for {race['race_name']} on {race_date}; found {len(match)}")
            continue
        meeting_key = int(match.iloc[0]["meeting_key"])
        meeting_dir = DATA / "staged/openf1" / str(season) / str(meeting_key)
        sessions = sorted(meeting_dir.glob("*_Q"))
        if len(sessions) != 1:
            unavailable(f"Expected one qualifying session for meeting {meeting_key}; found {len(sessions)}")
            continue
        sample = read_lap_path(sessions[0])
        if sample is None:
            unavailable(f"No complete OpenF1 qualifying lap for {race['circuit_id']}")
            continue
        circuit_id = str(race["circuit_id"])
        updates[circuit_id] = {
            "circuitId": circuit_id,
            "season": season,
            "round": int(race["round"]),
            "raceName": str(race["race_name"]),
            "sessionCode": "Q",
            "source": "openf1_location_and_laps",
            "meetingKey": meeting_key,
            "sessionKey": int(sessions[0].name.split("_")[0]),
            "driverNumber": sample["driverNumber"],
            "lapNumber": sample["lapNumber"],
            "raceLaps": race_laps_for_meeting(meeting_dir),
            "closureRatio": sample["closureRatio"],
            "sectorSplitFractions": sample["sectorSplitFractions"],
            "rotationDegrees": 0.0,
            "pathData": sample["pathData"],
        }
        print(f"{int(race['round']):02d} {circuit_id}: {len(sample['pathData'])} chars, splits {sample['sectorSplitFractions']}")

    payload.update(updates)
    if updates:
        OUTPUT.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Updated {len(updates)} OpenF1 circuit paths")


if __name__ == "__main__":
    main()
