"""
Cross-language vectors: tests/vectors/*.json must equal what the Python
engine produces right now. If this fails, either the engine changed (review it,
then run `python scripts/export_vectors.py` and commit the new files) or the
files were edited by hand (don't).
"""
import importlib.util
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
_spec = importlib.util.spec_from_file_location("export_vectors", ROOT / "scripts" / "export_vectors.py")
ev = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ev)

DAY_MS = 86_400_000


@pytest.mark.parametrize("path", [ev.LIFECYCLE_PATH, ev.CRYPTO_PATH], ids=lambda p: p.name)
def test_committed_vectors_match_engine(path):
    assert path.exists(), f"{path} is missing; run python scripts/export_vectors.py"
    fresh = ev.generate()[path]
    assert path.read_text() == fresh, (
        f"{path.name} differs from the engine's output. "
        "Run python scripts/export_vectors.py and review the diff."
    )


def test_generation_is_deterministic():
    assert ev.generate() == ev.generate()


def test_vector_counts_and_coverage():
    life = json.loads(ev.LIFECYCLE_PATH.read_text())["vectors"]
    assert len(life) >= 60
    assert {v["interval_days"] for v in life} == {7, 30, 90}
    assert {v["expected_state"] for v in life} == {"ALIVE", "FLATLINE", "GRACE", "RELEASED"}
    assert {"boundary", "checkin-early", "checkin-on-time", "checkin-after-1-miss",
            "checkin-after-2-misses", "checkin-during-grace", "checkin-after-release"} <= {v["group"] for v in life}
    assert len(json.loads(ev.CRYPTO_PATH.read_text())["vectors"]) == 20


def test_engine_agrees_with_ui_clock_formula():
    """The UI spec's stateOf() formula must give the engine's answer for every vector."""
    for v in json.loads(ev.LIFECYCLE_PATH.read_text())["vectors"]:
        interval = v["interval_days"] * DAY_MS
        elapsed = v["now_ms"] - v["last_checkin_ms"]
        if elapsed < interval:
            state = "ALIVE"
        elif elapsed < 3 * interval:
            state = "FLATLINE"
        elif elapsed < 3 * interval + 14 * DAY_MS:
            state = "GRACE"
        else:
            state = "RELEASED"
        assert (state, min(3, elapsed // interval)) == (v["expected_state"], v["missed_count"]), v["name"]
