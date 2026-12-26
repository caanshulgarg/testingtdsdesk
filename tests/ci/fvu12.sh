#!/usr/bin/env bash
# Protean's official FVU 1.2 (Forms 138, 140, 143 and 144, tax year 2026-27 on) on FinCom's made-up statements, with no
# network. Run by .github/workflows/ci.yml (job fvu12) and the same by hand:
#
#   tests/ci/fvu12.sh                      # downloads Protean's zip
#   FVU12_ZIP=/path/TDS_STANDALONE_FVU_1.2.zip tests/ci/fvu12.sh     # a copy already here (checked the same way)
#
# 1. Protean's zip (never committed: it is Protean's) from its download page
#    (https://tinpan.proteantech.in/downloads/e-tds/eTDS-download-regular.html), checked against the pinned SHA-256
#    below: another file fails the job, as a new FVU version is a deliberate change (update FVU12_SHA256, then
#    docs/fvu-check.md and docs/tds-forms-2025/GAPS.md), and unzipped in a folder of its own.
# 2. With no network (unshare -n; via sudo when not root, the tests then run as this user again): FVU 1.2 runs as an
#    untrusted program, and its online version check cannot reach Protean (offline it checks the file all the same).
#    a. tests/run_fvu12_forms.py: tests/fvu12/RunFvu12.java under xvfb on every statement run_tds_forms_2025.js makes:
#       book-adjustment (V, B) and edge-case (I, S, X, R) statements fully valid; challan ones (F) only T-FV-1041 (no
#       .csi, which only TIN / the e-filing portal gives for a real TAN); Protean's samples (G) only T_FV_6506.
#    b. the bridge's own FVU 1.2 run (bridge-go TestFvu12RealJar, the test binary built before the network is cut): the
#       7 arguments, the class path and the folder FinCom Bridge uses, on V140 (accepted, .fvu made) and F140 (T-FV-1041).
# Needs: site-test/ (python3 build.py), Java 17+ with javac, xvfb-run, unzip, Node 22, Go (bridge-go/go.mod).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
FVU12_URL="https://tinpan.proteantech.in/downloads/e-tds/download/TDS_STANDALONE_FVU_1.2.zip"
FVU12_SHA256="21f7a5a45b42cdd2c952aa633a0049d6c81612e87d43d1d02720bd781943c06d"
WORK="${FVU12_WORK:-$ROOT/tests/out/fvu12-ci}"
FVU="$WORK/unzipped/TDS_STANDALONE_FVU_1.2"

# the part run with no network (this script again, inside the namespace)
if [ "${1:-}" = "--offline" ]; then
  fails=0
  echo "== run_fvu12_forms.py (FVU 1.2 in-process, xvfb)"
  TDSDESK_FVU12="$FVU" python3 -I "$ROOT/tests/run_fvu12_forms.py" | tee "$WORK/run_fvu12_forms.log" || fails=1
  # a skipped FVU step would pass while proving nothing
  grep -q "ok   FVU 1.2: " "$WORK/run_fvu12_forms.log" || { echo "FAIL nothing was run through FVU 1.2"; fails=1; }
  echo "== the bridge's FVU 1.2 run (TestFvu12RealJar)"
  ( cd "$ROOT/bridge-go" && TDSDESK_FVU12="$FVU" TDSDESK_FVU12_FILES="${TDSDESK_OUT:-$ROOT/tests/out}/forms2025" \
      xvfb-run -a "$WORK/bridge.test" -test.run '^TestFvu12RealJar$' -test.v -test.count=1 ) | tee "$WORK/bridge.log" || fails=1
  grep -q -- "--- PASS: TestFvu12RealJar" "$WORK/bridge.log" || { echo "FAIL the bridge's FVU 1.2 run did not pass"; fails=1; }
  exit $fails
fi

mkdir -p "$WORK"
ZIP="${FVU12_ZIP:-$WORK/TDS_STANDALONE_FVU_1.2.zip}"
if [ ! -f "$ZIP" ]; then
  curl -fsSL --retry 3 --max-time 300 -o "$ZIP" "$FVU12_URL"
fi
if ! echo "$FVU12_SHA256  $ZIP" | sha256sum -c -; then
  echo "::error::$ZIP is not Protean's FVU 1.2 build pinned here (sha256 $FVU12_SHA256): a new FVU version is a deliberate change (tests/ci/fvu12.sh)"
  exit 1
fi
rm -rf "${WORK:?}/unzipped"
mkdir -p "$WORK/unzipped"
unzip -q "$ZIP" -d "$WORK/unzipped"
[ -f "$FVU/TDS_STANDALONE_FVU_1.2.jar" ] || { echo "the zip has no TDS_STANDALONE_FVU_1.2/TDS_STANDALONE_FVU_1.2.jar"; exit 1; }
for t in java javac xvfb-run node go; do command -v "$t" >/dev/null || { echo "$t is not installed"; exit 1; }; done
( cd "$ROOT/bridge-go" && GOTOOLCHAIN=local go test -c -o "$WORK/bridge.test" . )

if [ "$(id -u)" -eq 0 ]; then
  exec unshare -n "$0" --offline
fi
exec sudo unshare -n sudo -u "$(id -un)" env PATH="$PATH" HOME="$HOME" ${TDSDESK_OUT:+TDSDESK_OUT="$TDSDESK_OUT"} FVU12_WORK="$WORK" "$0" --offline
