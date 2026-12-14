#!/usr/bin/env bash
# Splits the e2e spec files into three batches of about the same number of files, for the weekly
# pre-production pass (#1592). Prints « b1=… », « b2=… », « b3=… »: space-separated e2e/x.spec.ts.
# Usage: ci/preprod/weekly-batches.sh [DIR]   (DIR: the e2e folder, e2e by default)
set -euo pipefail
dir=${1:-e2e}
mapfile -t specs < <(find "$dir" -maxdepth 1 -name '*.spec.ts' | sort)
n=${#specs[@]}
[ "$n" -gt 0 ] || { echo "::error::No spec file in $dir" >&2; exit 1; }
size=$(((n + 2) / 3))
for b in 1 2 3; do
  echo "b$b=${specs[*]:$(((b - 1) * size)):$size}"
done
