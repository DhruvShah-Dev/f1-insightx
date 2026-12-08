"""Check that deployable analytics assets cover the validated source views."""

from __future__ import annotations

import csv
import gzip
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
INDEX = ROOT / "analytics" / "indexed"
MANIFEST = INDEX / "analytics_session_manifest.json"
SOURCES = {
    "overview": "analytics_driver_comparison.csv",
    "track_summary": "analytics_track_summary.csv",
    "corner_segments": "analytics_segment_comparison.csv",
    "braking": "analytics_braking_comparison.csv",
    "throttle": "analytics_throttle_comparison.csv",
    "straights": "analytics_straight_comparison.csv",
    "energy_proxy": "analytics_energy_proxy_comparison.csv",
}
MAX_FILE_BYTES = 1024 * 1024
MAX_TOTAL_BYTES = 64 * 1024 * 1024


def validate_runtime_assets() -> list[str]:
    errors: list[str] = []
    if not MANIFEST.is_file():
        return [f"Missing analytics runtime manifest: {MANIFEST}"]
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    sessions = manifest.get("sessions", {})
    if not isinstance(sessions, dict) or not sessions:
        return ["Analytics runtime manifest has no sessions"]

    source_counts: dict[str, Counter[str]] = {}
    index_path = ROOT / "analytics" / "analytics_session_index.csv"
    if not index_path.is_file():
        errors.append(f"Missing analytics source: {index_path}")
    else:
        with index_path.open(encoding="utf-8", newline="") as handle:
            indexed = {row["session_id"] for row in csv.DictReader(handle)}
        if indexed != set(sessions):
            errors.append(f"Session manifest differs from source index: {len(indexed)} source, {len(sessions)} assets")
    for key, name in SOURCES.items():
        path = ROOT / "analytics" / name
        if not path.is_file():
            errors.append(f"Missing analytics source: {path}")
            continue
        with path.open(encoding="utf-8", newline="") as handle:
            source_counts[key] = Counter(row["session_id"] for row in csv.DictReader(handle))

    total_bytes = 0
    for session_id, entry in sessions.items():
        path = INDEX / "sessions" / str(entry.get("file", ""))
        if not path.is_file():
            errors.append(f"Missing analytics asset: {session_id}")
            continue
        size = path.stat().st_size
        total_bytes += size
        if size > MAX_FILE_BYTES:
            errors.append(f"Analytics asset exceeds 1 MB: {path.name}")
        try:
            with gzip.open(path, "rt", encoding="utf-8") as handle:
                payload = json.load(handle)
        except (OSError, ValueError) as exc:
            errors.append(f"Invalid analytics asset {path.name}: {exc}")
            continue
        if payload.get("session", {}).get("session_id") != session_id:
            errors.append(f"Session ID mismatch: {path.name}")
        for key, counts in source_counts.items():
            rows = payload.get(key, [])
            expected = counts.get(session_id, 0)
            manifest_count = entry.get("counts", {}).get(key)
            if len(rows) != expected or (manifest_count is not None and manifest_count != expected):
                errors.append(f"{session_id}: {key} has {len(rows)} asset rows, expected {expected}")
            if any(row.get("session_id") != session_id for row in rows):
                errors.append(f"{session_id}: {key} contains another session")

    if total_bytes > MAX_TOTAL_BYTES:
        errors.append(f"Analytics assets exceed 64 MB ({total_bytes} bytes)")
    for key, counts in source_counts.items():
        missing = set(counts) - set(sessions)
        if missing:
            errors.append(f"{key} has {len(missing)} sessions absent from the manifest")
    return errors


if __name__ == "__main__":
    failures = validate_runtime_assets()
    if failures:
        raise SystemExit("\n".join(failures))
    print("Analytics runtime assets validated.")
