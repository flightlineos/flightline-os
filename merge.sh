#!/usr/bin/env bash
# Usage: bash merge.sh <dir-with-the-5-step-zips> <target-project-dir>
# Unzips flightline-step2..6 IN ORDER over <target-project-dir> (create-next-app output). Later steps win on
# any collision; every overwritten file is listed so you can see it is one of the intended replacements.
set -euo pipefail
[ $# -eq 2 ] || { echo "usage: bash merge.sh <zips-dir> <project-dir>"; exit 2; }
ZIPS="$1"; OUT="$2"; mkdir -p "$OUT"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
for n in 2 3 4 5 6; do
  [ -f "$ZIPS/flightline-step$n.zip" ] || { echo "missing $ZIPS/flightline-step$n.zip"; exit 1; }
  rm -rf "$TMP/x"; mkdir "$TMP/x"; unzip -q "$ZIPS/flightline-step$n.zip" -d "$TMP/x"
  ( cd "$TMP/x/flightline-step$n" && find . -type f ) | sed 's#^\./##' | while read -r f; do
    if [ -e "$OUT/$f" ] && ! cmp -s "$OUT/$f" "$TMP/x/flightline-step$n/$f"; then
      echo "step $n overwrites: $f"
    fi
    mkdir -p "$OUT/$(dirname "$f")"; cp "$TMP/x/flightline-step$n/$f" "$OUT/$f"
  done
done
# Step 6's tests/render.test.tsx includes and replaces Step 5's render test (which predates the new aircraft meter fields).
rm -f "$OUT/tests/dispatch.render.test.tsx" && echo "removed superseded: tests/dispatch.render.test.tsx"
echo "merged into $OUT"
