#!/usr/bin/env python3
"""
Export cross-language test vectors from the Python reference engine.

    python scripts/export_vectors.py          # writes tests/vectors/*.json

The Python engine (src/vault.py, src/crypto.py) is the reference. The web app
must reproduce these vectors exactly. Nothing here is hand-written: every
expected value is read back from the engine after driving it.

Lifecycle driver
----------------
HeartbeatVault.tick() counts one missed interval per call, so the engine is
driven the way a monitor would run: it is ticked at each deadline it is waiting
for (next_checkin_due, or grace_period_end), and once more at `now`. Check-ins
are applied with real single-use tokens. A scenario's `last_checkin_ms` is the
engine's own `last_checkin_at` after the run, so a rejected check-in (after
release) does not move it.

Crypto determinism
------------------
src/crypto.py draws keys, Shamir coefficients and nonces from os.urandom. To
make the files reproducible, os.urandom is replaced for the duration of the run
by a fixed SHA-256 counter stream. This is only for generating test vectors.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from src import crypto  # noqa: E402
from src.vault import (  # noqa: E402
    FinalStateError,
    HeartbeatVault,
    VaultState,
)

VECTOR_DIR = ROOT / "tests" / "vectors"
LIFECYCLE_PATH = VECTOR_DIR / "lifecycle.json"
CRYPTO_PATH = VECTOR_DIR / "crypto.json"

# Engine name -> UI name (deadbolt-ui design.md, "State names").
UI_NAME = {
    VaultState.ACTIVE: "ALIVE",
    VaultState.PING_MISSED: "FLATLINE",
    VaultState.GRACE_PERIOD: "GRACE",
    VaultState.DECEASED_RELEASED: "RELEASED",
}

EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)
T0 = datetime(2026, 1, 1, tzinfo=timezone.utc)
MS = timedelta(milliseconds=1)
DAY = timedelta(days=1)
GRACE = timedelta(days=14)
INTERVALS = (7, 30, 90)


def to_ms(dt: datetime) -> int:
    return int((dt - EPOCH) / MS)


# ---------------------------------------------------------------------------
# Lifecycle
# ---------------------------------------------------------------------------

def run_scenario(interval_days: int, checkins: list[timedelta], now_off: timedelta):
    """Drive a real HeartbeatVault. Offsets are relative to T0.

    Returns (vault, rejected) where rejected lists check-ins refused by the engine.
    """
    vault = HeartbeatVault(
        vault_id=f"vec-{interval_days}",
        checkin_interval=timedelta(days=interval_days),
    )
    vault.initialize(T0)
    now = T0 + now_off
    events = sorted(T0 + c for c in checkins)
    rejected: list[int] = []

    def deadline():
        if vault.state == VaultState.GRACE_PERIOD:
            return vault.grace_period_end
        if vault.state == VaultState.DECEASED_RELEASED:
            return None
        return vault.next_checkin_due

    for ev in events + [None]:
        target = ev if ev is not None else now
        while True:
            d = deadline()
            if d is not None and d <= target:
                vault.tick(d)
            else:
                break
        if ev is None:
            vault.tick(now)
            break
        try:
            vault.record_checkin(vault.generate_token(), ev)
        except FinalStateError:
            rejected.append(to_ms(ev))
    return vault, rejected


def lifecycle_cases():
    """(name, group, checkin offsets, now offset) for every interval."""
    out = []
    for n in INTERVALS:
        I = timedelta(days=n)
        D = lambda x: x  # readability
        grid = [
            ("t0", timedelta(0)),
            ("deadline1-1ms", I - MS), ("deadline1", I), ("deadline1+1ms", I + MS),
            ("deadline2-1ms", 2 * I - MS), ("deadline2", 2 * I), ("deadline2+1ms", 2 * I + MS),
            ("deadline3-1ms", 3 * I - MS), ("deadline3", 3 * I), ("deadline3+1ms", 3 * I + MS),
            ("release-1ms", 3 * I + GRACE - MS), ("release", 3 * I + GRACE),
            ("release+1ms", 3 * I + GRACE + MS),
            ("mid-alive", I / 2), ("mid-flatline1", 3 * I / 2), ("mid-flatline2", 5 * I / 2),
            ("mid-grace", 3 * I + 7 * DAY), ("long-after-release", 3 * I + GRACE + 365 * DAY),
        ]
        for label, off in grid:
            out.append((f"{n}d boundary {label}", "boundary", n, [], off))

        def with_checkin(group, ck_off):
            # new deadline is ck + I; look 1 ms either side of it
            out.append((f"{n}d {group}: 1ms before next deadline", group, n, [ck_off], ck_off + I - MS))
            out.append((f"{n}d {group}: at next deadline", group, n, [ck_off], ck_off + I))

        with_checkin("checkin-early", I / 2)
        with_checkin("checkin-on-time", I - MS)
        with_checkin("checkin-after-1-miss", I + DAY)
        with_checkin("checkin-after-2-misses", 2 * I + DAY)
        with_checkin("checkin-during-grace", 3 * I + DAY)
        # after release the engine must refuse the check-in
        late = 3 * I + GRACE + DAY
        out.append((f"{n}d checkin-after-release: rejected", "checkin-after-release", n, [late], late + I))
        out.append((f"{n}d checkin-after-release: rejected, long after", "checkin-after-release", n, [late], late + 365 * DAY))
    return out


def build_lifecycle() -> dict:
    vectors = []
    for name, group, n, checkins, now_off in lifecycle_cases():
        vault, rejected = run_scenario(n, checkins, now_off)
        vectors.append({
            "id": len(vectors) + 1,
            "name": name,
            "group": group,
            "interval_days": n,
            "last_checkin_ms": to_ms(vault.last_checkin_at),
            "now_ms": to_ms(T0 + now_off),
            "expected_state": UI_NAME[vault.state],
            "missed_count": vault.missed_ping_count,
            "checkin_rejected": bool(rejected),
        })
    return {
        "about": "Generated by scripts/export_vectors.py from src/vault.py. Do not edit by hand.",
        "state_names": {k.name: v for k, v in UI_NAME.items()},
        "grace_days": 14,
        "max_missed": 3,
        "vectors": vectors,
    }


# ---------------------------------------------------------------------------
# Crypto
# ---------------------------------------------------------------------------

@contextmanager
def deterministic_urandom(seed: bytes):
    state = {"counter": 0, "buf": b""}

    def fake(n: int) -> bytes:
        while len(state["buf"]) < n:
            block = hashlib.sha256(seed + state["counter"].to_bytes(8, "big")).digest()
            state["counter"] += 1
            state["buf"] += block
        out, state["buf"] = state["buf"][:n], state["buf"][n:]
        return out

    with mock.patch.object(os, "urandom", fake):
        yield


MESSAGE = "DeadBolt test vector: the quick brown fox jumps over the lazy dog."


def build_crypto() -> dict:
    vectors = []
    with deterministic_urandom(b"deadbolt-crypto-vectors-v1"):
        for i in range(20):
            key = os.urandom(32)
            shards = crypto.shamir_split(key)
            vault, _ = crypto.encrypt_secret(MESSAGE.encode(), master_key=key)
            # self-check against the engine before writing anything
            assert crypto.shamir_combine([shards[0], shards[1]]) == key
            assert crypto.shamir_combine([shards[0], shards[2]]) == key
            assert crypto.shamir_combine([shards[1], shards[2]]) == key
            assert crypto.decrypt_secret(vault, key) == MESSAGE.encode()
            vectors.append({
                "id": i + 1,
                "key_hex": key.hex(),
                "shares": [{"x": s.index, "y_hex": s.value.hex()} for s in shards],
                "message_utf8": MESSAGE,
                "iv_hex": vault.nonce.hex(),
                "ciphertext_hex": vault.ciphertext.hex(),  # ciphertext || 16-byte GCM tag
            })
    return {
        "about": "Generated by scripts/export_vectors.py from src/crypto.py. Do not edit by hand.",
        "note": "Randomness came from a fixed SHA-256 stream, only to make this file reproducible. "
                "ciphertext_hex ends with the 16-byte tag (the WebCrypto layout). AAD is empty.",
        "vectors": vectors,
    }


# ---------------------------------------------------------------------------

def render(data: dict) -> str:
    return json.dumps(data, indent=2) + "\n"


def generate() -> dict[Path, str]:
    return {LIFECYCLE_PATH: render(build_lifecycle()), CRYPTO_PATH: render(build_crypto())}


def main() -> None:
    VECTOR_DIR.mkdir(parents=True, exist_ok=True)
    for path, text in generate().items():
        path.write_text(text)
        print(f"wrote {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
