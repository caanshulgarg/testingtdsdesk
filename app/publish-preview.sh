#!/bin/bash
# Put the React test build (staging database) at staging.fincom.live/<folder>/ for checking (see the "Checking the React
# FinCom" guide). Builds from the branch checked out here, copies app/dist-test into <folder>/ of main, and pushes main.
# Only <folder>/ changes on main: the push is refused if anything else would change. Run from app/:
#   ./publish-preview.sh                                   staging.fincom.live/react/ (the default)
#   ./publish-preview.sh next "REVIEW BUILD – Phase 1"     staging.fincom.live/next/: the trial address. The usual way
#                                                          (docs/RELEASE-FLOW.md): tried there, then ./promote-next.sh
#                                                          puts these same files at review/. Its strip says TRIAL at
#                                                          /next/, and the banner given here once it is at /review/
#   ./publish-preview.sh review "REVIEW BUILD – Phase 1"   staging.fincom.live/review/ straight away, with that banner
#                                                          (no trial: for an urgent fix only)
#   DRY=1 ./publish-preview.sh review …                    build and commit locally, show what would change, push nothing
# A publish to review/ writes review/last-good.json (the build it replaced), for ./rollback-review.sh, and keeps that build
# at review-prev/ for the page's own healer (docs/NEVER-BLANK.md).
# FINCOM_SKIP_BUILD=1: app/dist-test as it is, no new build (the release flow's own test, tests/run_release_flow.py).
set -e
cd "$(dirname "$0")"
. ./release-lib.sh
folder="${1:-react}"; banner="${2:-}"
case "$folder" in ""|.|..|*/*|assets|src|app|docs|tests|status|welcome|cloudflare|connector|server|bridge|build|retired) echo "Not a preview folder: $folder"; exit 1;; esac
if [ -z "${FINCOM_SKIP_BUILD:-}" ]; then
  ( cd .. && python3 build.py --react >/dev/null )
  # next-fix-sentry-tests: the one build that reports to Sentry's real address (any other test build reports to a
  # made-up one, so our own tests never reach Sentry: vite.config.js); FINCOM_SENTRY=off still leaves the reporting out
  if [ "${FINCOM_SENTRY:-}" = off ]; then sentry=off; else sentry=staging; fi
  FINCOM_BANNER="$banner" FINCOM_SENTRY="$sentry" npm run build:test >/dev/null
fi
# a build made for the tests (FINCOM_SKIP_BUILD=1 after a plain npm run build:test) would report nowhere: never published
if grep -q "sentry-test.fincom.invalid" dist-test/index.html 2>/dev/null; then
  echo "This build was made for the tests and would send FinCom's error reports nowhere: stopped (nothing published). Publish without FINCOM_SKIP_BUILD, or build with FINCOM_SENTRY=staging."; exit 1
fi
# FinCom Bridge's update list (FINCOM_SHIP_BRIDGE=1): the bridges take an update by themselves only with FinCom's
# signature on the exact bytes of latest.json (bridge-go/update.go); the cloud's gate (migration 139) then lets them
# through one at a time. The signature is kept beside the list (assets-test/bridge-go/latest.json.sig) and checked here
# with the bridge's own key: a signature that does not verify stops the publish. FINCOM_SIGN_BRIDGE_LIST=1 signs the list
# afresh (a new latest.json; the passphrase: FINCOM_SIGNING_PASS or FINCOM_SIGNING_PASS_FILE). A list with no signature
# goes as it is (no bridge updates itself), said here
# (11-Nov-2026: two publishes from a build made without build.py --react went out with no bridge files, so the bridges'
# update check got "not found"): asked to ship the bridge, a build without its update list is never published
if [ "${FINCOM_SHIP_BRIDGE:-}" = 1 ] && [ ! -f dist-test/assets/bridge-go/latest.json ]; then
  echo "FINCOM_SHIP_BRIDGE=1 but dist-test/assets/bridge-go/latest.json is missing (build with build.py --react): stopped (nothing published)."; exit 1
fi
if [ -f dist-test/assets/bridge-go/latest.json ]; then
  if [ "${FINCOM_SIGN_BRIDGE_LIST:-}" = 1 ]; then
    python3 "../tools/bridge_list_sign.py" sign dist-test/assets/bridge-go || { echo "The bridge's update list is not signed well: stopped (nothing published)."; exit 1; }
  elif [ -f dist-test/assets/bridge-go/latest.json.sig ]; then
    python3 "../tools/bridge_list_sign.py" verify dist-test/assets/bridge-go || { echo "The bridge's update list's signature does not verify (a new latest.json? sign it: FINCOM_SIGN_BRIDGE_LIST=1): stopped (nothing published)."; exit 1; }
  elif [ "${FINCOM_SHIP_BRIDGE:-}" = 1 ] && [ "${FINCOM_BRIDGE_UNSIGNED_OK:-}" != 1 ]; then
    # 30-Dec-2026 (bridge 2.5.47): 2.5.17-2.5.46 went out unsigned and no bridge updated itself for six weeks
    echo "FINCOM_SHIP_BRIDGE=1 but the bridge's update list has no signature, so no bridge would update itself: stopped (nothing published). Sign it (FINCOM_SIGN_BRIDGE_LIST=1; the passphrase is connector_signing_passphrase in the staging project's vault), or FINCOM_BRIDGE_UNSIGNED_OK=1 to ship it unsigned on purpose."; exit 1
  else
    echo "Bridge update list shipped unsigned: bridges do not update themselves (FINCOM_SIGN_BRIDGE_LIST=1 signs it)."
  fi
fi
# FinCom Bridge 2.4.5 (ROUND 102): the retired PowerShell bridge is never published (build.py leaves it out; checked here too)
[ ! -e dist-test/assets/connector/TDSBridge.ps1 ] || { echo "dist-test still holds assets/connector/TDSBridge.ps1 (the retired PowerShell bridge): stopped."; exit 1; }
grep -q "qbocskaiewaxqcvaunzc" dist-test/legacy.js && ! grep -q "nrtczucrlgalvtojwoes" dist-test/legacy.js || { echo "The build does not point at the staging database: stopped."; exit 1; }
# the trial address (docs/RELEASE-FLOW.md): the build names no folder of its own (base "./"; the worker's scope and cache
# names come from the address it is served at), so the files tried at next/ can go to review/ unchanged
! grep -qE '(src|href)="/[^/]' dist-test/index.html || { echo "index.html asks for a file from the site's root instead of ./: stopped (the build would work in one folder only)."; exit 1; }
dist=$(pwd)/dist-test
branch=$(git rev-parse --abbrev-ref HEAD); sha=$(git rev-parse --short HEAD)
new=$(build_of "$dist/build.json")
main_checkout
cd "$tmp"
[ "$folder" != review ] || last_good_save "$new" "publish"
# 30-Dec-2026 (bridge 2.5.47, review finding 5): a build without the bridge's files (no FINCOM_SHIP_BRIDGE=1) keeps the
# folder's FinCom Bridge downloads and signed update list as they are; else the bridges get "not found" and stop updating
keepb=""
if [ ! -e "$dist/assets/bridge-go" ] && [ -d "$folder/assets/bridge-go" ]; then keepb=$(mktemp -d); cp -a "$folder/assets/bridge-go" "$keepb/"; fi
replace_folder "$dist" "$folder"
if [ -n "$keepb" ]; then mkdir -p "$folder/assets"; cp -a "$keepb/bridge-go" "$folder/assets/"; rm -rf "${keepb:?}"; echo "FinCom Bridge's files at $folder/assets/bridge-go kept as they were (this build does not ship the bridge)."; fi
[ "$folder" != review ] || last_good_put
folders="$folder"; [ "$folder" != review ] || folders="review review-prev"
finish "$folders" "Preview: React FinCom from branch $branch ($sha) at $folder/ (build $new)" "Published; staging.fincom.live/$folder/ shows it in about a minute."
