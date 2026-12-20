#!/usr/bin/env bash
# Splits the e2e spec files into N batches of about the same number of files, for the weekly
# pre-production pass (#1592; four batches since #1993, docs/e2e-preprod-cost.md). Prints « b1=… »
# to « bN=… »: space-separated e2e/x.spec.ts.
# Usage: ci/preprod/weekly-batches.sh [DIR] [N]   (DIR: the e2e folder, e2e by default; N: 3)
set -euo pipefail
dir=${1:-e2e}
count=${2:-3}
mapfile -t specs < <(find "$dir" -maxdepth 1 -name '*.spec.ts' | sort)
n=${#specs[@]}
[ "$n" -gt 0 ] || { echo "::error::No spec file in $dir" >&2; exit 1; }
size=$(((n + count - 1) / count))
for ((b = 1; b <= count; b++)); do
  echo "b$b=${specs[*]:$(((b - 1) * size)):$size}"
done
