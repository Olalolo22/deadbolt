#!/usr/bin/env bash
# Publish the DeadBolt Move package to Sui testnet and print its package id.
#
#   move/scripts/publish-testnet.sh            # uses the active `sui client` address
#   GAS_BUDGET=2000000000 move/scripts/publish-testnet.sh   # budget in MIST (1 SUI = 1,000,000,000 MIST)
#
# What it does, in order:
#   1. refuses to run unless the active environment is testnet (it never switches it for you);
#   2. checks the active address has enough gas, and if not, prints the address, its balance and the faucet link;
#   3. runs `sui move test` (nothing is published if a test fails);
#   4. publishes, and writes move/deployments/testnet.json (package id, UpgradeCap id, digest).
#
# The UpgradeCap is KEPT by the publishing address on purpose (bug fixes are still possible during the hackathon).
# The package is NOT made immutable. That is a separate, deliberate step after audit (design.md: make_immutable).
set -euo pipefail

cd "$(dirname "$0")/.."
SUI="${SUI:-sui}"
# 1.50 SUI, in MIST. A dry run put the publish at about 1.06 SUI; the budget is a ceiling, only what is used is charged.
GAS_BUDGET="${GAS_BUDGET:-1500000000}"

command -v "$SUI" >/dev/null || { echo "sui CLI not found (set SUI=/path/to/sui)." >&2; exit 1; }

env="$("$SUI" client active-env)"
if [ "$env" != "testnet" ]; then
  echo "The active Sui environment is '$env', not testnet. Nothing was published." >&2
  echo "Switch with:  $SUI client switch --env testnet" >&2
  exit 1
fi

addr="$("$SUI" client active-address)"
mist="$("$SUI" client gas --json | python3 -c 'import json,sys; print(int(json.load(sys.stdin)["addressMistBalance"]))')"
sui_balance="$(python3 -c "print(f'{$mist / 1e9:.4f}')")"
echo "Publishing from $addr on testnet (balance: $sui_balance SUI)."

if [ "$mist" -lt "$GAS_BUDGET" ]; then
  need="$(python3 -c "print(f'{$GAS_BUDGET / 1e9:.2f}')")"
  echo "" >&2
  echo "Not enough gas: $sui_balance SUI, and the publish budget is $need SUI. Nothing was published." >&2
  echo "Fund this address, then run the script again:" >&2
  echo "  address: $addr" >&2
  echo "  faucet:  https://faucet.sui.io/?address=$addr" >&2
  echo "  or:      $SUI client faucet" >&2
  exit 2
fi

echo "Running the Move tests first…"
"$SUI" move test

echo "Publishing…"
errfile="$(mktemp)"
trap 'rm -f "$errfile"' EXIT
# Capture the exit code ourselves: under `set -e` a failed publish would otherwise exit with no message.
set +e
out="$("$SUI" client publish --gas-budget "$GAS_BUDGET" --json 2>"$errfile")"
code=$?
set -e
if [ "$code" -ne 0 ]; then
  echo "" >&2
  echo "sui client publish failed (exit $code). Nothing was recorded." >&2
  [ -s "$errfile" ] && { echo "--- error ---" >&2; cat "$errfile" >&2; }
  [ -n "$out" ] && { echo "--- output ---" >&2; echo "$out" >&2; }
  exit "$code"
fi

mkdir -p deployments
PUBLISH_JSON="$out" ADDR="$addr" python3 - <<'PY'
import json, os, sys, datetime
out = json.loads(os.environ["PUBLISH_JSON"])
status = out.get("effects", {}).get("status", {})
if status.get("status") != "success":
    sys.exit(f"Publish failed on chain: {status.get('error') or status}")
changes = out.get("objectChanges", [])
package = next(c["packageId"] for c in changes if c.get("type") == "published")
cap = next((c["objectId"] for c in changes if c.get("type") == "created" and c.get("objectType", "").endswith("::package::UpgradeCap")), None)
record = {
    "network": "testnet",
    "packageId": package,
    "upgradeCap": cap,
    "publisher": os.environ["ADDR"],
    "digest": out.get("digest"),
    "publishedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
    "immutable": False,
}
with open("deployments/testnet.json", "w") as f:
    json.dump(record, f, indent=2)
    f.write("\n")
print()
print(f"PACKAGE_ID={package}")
print(f"UPGRADE_CAP={cap}  (kept by {record['publisher']}; the package is upgradable, not immutable)")
print(f"DIGEST={record['digest']}")
print("Written to move/deployments/testnet.json")
PY
