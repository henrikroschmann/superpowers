#!/usr/bin/env bash
# Characterization only; no production code and no external network.
set -euo pipefail
root=$(cd "${1:?pass pinned Superpowers checkout}" && pwd -P)
expected=22f0b463e7a5e579904dd6211a520321035526f7
[[ $(git -C "$root" rev-parse HEAD) == "$expected" ]]
[[ -z $(git -C "$root" status --porcelain) ]]
runner="$root/skills/executing-plans/scripts/task-done"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
cd "$tmp"
git init -q
git -c user.name=Fixture -c user.email=fixture@example.invalid commit --allow-empty -qm baseline
printf '# Fixture plan\n' > plan.md
git add plan.md
git -c user.name=Fixture -c user.email=fixture@example.invalid commit -qm plan
base=$(git rev-parse HEAD)
ledger=.superpowers/sdd/plan/progress.md
rc=0
bash "$runner" plan.md 1 "$base" -- false || rc=$?
[[ $rc == 1 && ! -e "$ledger" ]]
echo 'OBS control: failing command rejected'
bash "$runner" plan.md 2 "$base" -- true
grep -q 'Task 2: complete' "$ledger"
echo 'OBS unrelated zero-exit command accepted'
printf 'dirty\n' > untracked.txt
bash "$runner" plan.md 3 "$base" -- true
grep -q 'Task 3: complete' "$ledger"
echo 'OBS untracked file did not prevent completion'
bash "$runner" plan.md 3 "$base" -- true
[[ $(grep -c 'Task 3: complete' "$ledger") == 2 ]]
echo 'OBS duplicate completion accepted'
echo 'Characterization matched hypotheses; this is not a security certification.'

