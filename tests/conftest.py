"""Skip data-dependent tests when the gitignored pipeline outputs are absent."""

from pathlib import Path

import pytest


DATA = Path(__file__).resolve().parents[1] / "data"
GENERATED_INPUTS = {
    "test_ml_datasets": DATA / "ml" / "generated" / "pre_race_driver_features.csv",
    "test_opening_evidence": DATA / "race_analysis" / "race_analysis_opening_positions.csv",
    "test_race_analysis_views": DATA / "race_analysis" / "race_analysis_index.csv",
}


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    for item in items:
        required = GENERATED_INPUTS.get(item.path.stem)
        if required is not None and not required.exists():
            relative = required.relative_to(DATA.parent).as_posix()
            item.add_marker(pytest.mark.skip(reason=f"needs generated data: {relative}"))
