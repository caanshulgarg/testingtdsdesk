#!/bin/bash
# Puts the build being tried at staging.fincom.live/next/ live at staging.fincom.live/review/ (docs/RELEASE-FLOW.md):
# the files of next/ on main copied to review/ as they are, byte for byte, with no new build, so what was tried is what
# goes live. Nothing needs rewriting: the build asks for its files by ./ addresses (Vite's base "./"), and its service
# worker takes its scope and its cache names (fincom-shell:/review/:<build>, fincom-files:/review/) from the address it
# is served at; only the TRIAL strip depends on the address, and index.html decides that when the page opens.
# Writes review/last-good.json (the build review/ held until now, for ./rollback-review.sh) and keeps that build at
# review-prev/ (the page's own healer opens it: docs/NEVER-BLANK.md). Only review/ and review-prev/ change on main.
# Refuses when next/ holds no complete build, when it is review/'s build already, or when it is older than review/'s.
#   ./promote-next.sh            DRY=1 ./promote-next.sh   (commit locally, show what would change, push nothing)
set -e
cd "$(dirname "$0")"
. ./release-lib.sh
main_checkout
cd "$tmp"
for f in index.html build.json legacy.js guard.js sw.js; do
  [ -f "next/$f" ] || die "next/ on main holds no complete build (no next/$f): publish one first, ./publish-preview.sh next \"<banner>\"."
done
nb=$(build_of next/build.json); rb=$(build_of review/build.json)
[ -n "$nb" ] || die "next/build.json names no build: stopped."
[ "$nb" != "$rb" ] || die "review/ already holds the build of next/ ($nb, $(stamp_of next/build.json)): nothing to promote."
if [ -n "$rb" ] && [ "$(built_ms "$nb")" -le "$(built_ms "$rb")" ]; then
  die "next/ holds an older build than review/: refused. next/ $nb ($(stamp_of next/build.json)), review/ $rb ($(stamp_of review/build.json)). Publish a new build to next/ first."
fi
! grep -qE '(src|href)="/[^/]' next/index.html || die "next/index.html asks for a file from the site's root instead of ./: it cannot be served from review/ unchanged. Stopped."
# FinCom Bridge's update list: a signature beside it goes live only if it verifies with the bridge's own key
# (bridge-go/update.go); a list without one (bridges do not update themselves) goes as it is
if [ -f next/assets/bridge-go/latest.json.sig ]; then
  python3 "$here_dir/../tools/bridge_list_sign.py" verify next/assets/bridge-go || die "next/'s bridge update list is not signed well (publish again with FINCOM_SIGN_BRIDGE_LIST=1): stopped."
fi
# 30-Dec-2026 (bridge 2.5.47): an unsigned list never replaces review/'s (no bridge would update itself), and a next/
# without the bridge's files never removes review/'s (the bridges would get "not found")
if [ -f next/assets/bridge-go/latest.json ] && [ ! -f next/assets/bridge-go/latest.json.sig ] && [ "${FINCOM_BRIDGE_UNSIGNED_OK:-}" != 1 ]; then
  die "next/'s bridge update list has no signature, so no bridge would update itself: stopped (publish next again with FINCOM_SHIP_BRIDGE=1 FINCOM_SIGN_BRIDGE_LIST=1, or FINCOM_BRIDGE_UNSIGNED_OK=1)."
fi
if [ ! -e next/assets/bridge-go ] && [ -d review/assets/bridge-go ]; then
  die "next/ has no FinCom Bridge files but review/ has: promoting would remove the bridges' downloads and update list. Publish next with FINCOM_SHIP_BRIDGE=1: stopped."
fi
last_good_save "$nb" "promote"
replace_folder next review
last_good_put
# what goes live is exactly what was tried
diff -rq -x README.txt -x last-good.json next review >/dev/null || { diff -rq -x README.txt -x last-good.json next review | head; die "review/ is not an exact copy of next/: stopped."; }
finish "review review-prev" "Promote: the build tried at next/ ($nb, $(stamp_of next/build.json)) to review/ (was ${rb:-none})" \
  "Promoted; staging.fincom.live/review/ shows build $nb in about a minute. If it is wrong: ./rollback-review.sh"
