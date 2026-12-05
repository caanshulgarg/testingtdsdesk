#!/usr/bin/env bash
# Runs the tests listed in tests/ci/tests.txt (or the list given), each with a time limit, prints a pass/fail table and
# exits non-zero when any test fails. Used by .github/workflows/ci.yml; runs the same on a developer's machine.
#
#   tests/ci/run_ci.sh                       # every test in tests/ci/tests.txt
#   tests/ci/run_ci.sh --shard 2/6           # the 2nd of 6 shares of about equal length (CI runs them in parallel)
#   tests/ci/run_ci.sh --list other.txt run_x.py ...   # another list, or tests named on the command line
#   tests/ci/run_ci.sh --shard 2/6 --dry-run # only print what would run (test, limit, settings)
#
# A line of the list: the test's file name in tests/, then optionally its time limit in seconds (default
# CI_TIMEOUT, 300; '-' for the default), then optionally VAR=value settings for that test only (paths relative to
# tests/) and @tag: the tests with the same tag go to the same share (@libreoffice: the tests that need LibreOffice, so
# ci.yml installs it on one share only; the share's lines in --dry-run end with the tag). '#' starts a comment.
# .js/.mjs run with node, .py with python3, from inside tests/.
# Needs: site-test/ (python3 build.py) and app/dist-test/ (cd app && npm ci && npm run legacy && npm run build:test).
# A test that uses pg_stand.py (a throwaway PostgreSQL 16) runs as root (via sudo when this script is not root).
# Each test's output goes to tests/out/ci-logs/<test>.log; the last lines of a failing test's output are printed.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TESTS="$(cd "$HERE/.." && pwd)"
LIST="$HERE/tests.txt"
SHARD=""
DRY=""
NAMES=()
while [ $# -gt 0 ]; do
  case "$1" in
    --shard) SHARD="$2"; shift 2 ;;
    --list) LIST="$2"; shift 2 ;;
    --dry-run) DRY=1; shift ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) NAMES+=("$1"); shift ;;
  esac
done
DEFAULT_TIMEOUT="${CI_TIMEOUT:-300}"
LOGS="${TDSDESK_OUT:-$TESTS/out}/ci-logs"
mkdir -p "$LOGS"

# the tests and their time limits
declare -a T L E G
if [ ${#NAMES[@]} -gt 0 ]; then
  for n in "${NAMES[@]}"; do T+=("$(basename "$n")"); L+=("$DEFAULT_TIMEOUT"); E+=(""); G+=(""); done
else
  while read -r name limit envs; do
    case "$name" in ''|'#'*) continue ;; esac
    envs="${envs%%#*}"; [ "$limit" = "-" ] && limit=""
    # the @tag (dealing only) apart from the settings (passed to the test)
    tag=""; rest=""
    read -r -a ws <<<"$envs"
    for w in "${ws[@]}"; do case "$w" in @*) tag="$w" ;; *) rest="$rest $w" ;; esac; done
    T+=("$name"); L+=("${limit:-$DEFAULT_TIMEOUT}"); E+=("${rest# }"); G+=("$tag")
  done < "$LIST"
fi
if [ -n "$SHARD" ]; then
  k="${SHARD%/*}"; n="${SHARD#*/}"
  # the longest first (by time limit), dealt out back and forth (1..n, n..1, ...) so the shares take about as long. A unit
  # is a test, or the tests sharing a @tag (their limits added up), dealt as one; untagged tests deal exactly as before
  # (ties in list order)
  declare -a T2 L2 E2 G2
  declare -A UL UF UM
  for i in "${!T[@]}"; do
    u="${G[$i]:-#$i}"
    UL[$u]=$(( ${UL[$u]:-0} + L[i] )); [ -n "${UF[$u]:-}" ] || UF[$u]=$i; UM[$u]="${UM[$u]:-} $i"
  done
  j=0
  for u in $(for u in "${!UL[@]}"; do echo "${UL[$u]} ${UF[$u]} $u"; done | sort -k1,1nr -k2,2n | awk '{print $3}'); do
    r=$(( j / n )); p=$(( j % n )); [ $(( r % 2 )) -eq 1 ] && p=$(( n - 1 - p ))
    if [ $p -eq $(( k - 1 )) ]; then for i in ${UM[$u]}; do T2+=("${T[$i]}"); L2+=("${L[$i]}"); E2+=("${E[$i]}"); G2+=("${G[$i]}"); done; fi
    j=$(( j + 1 ))
  done
  T=("${T2[@]}"); L=("${L2[@]}"); E=("${E2[@]}"); G=("${G2[@]}")
fi
[ ${#T[@]} -gt 0 ] || { echo "no tests to run"; exit 1; }
if [ -n "$DRY" ]; then for i in "${!T[@]}"; do echo "${T[$i]} ${L[$i]} ${E[$i]} ${G[$i]}"; done; exit 0; fi

# the made-up books' cache, made once here rather than by several tests at the same moment
if [ ! -e "$TESTS/data/Master.xml" ] && [ -z "${TDSDESK_DATA:-}" ]; then
  node "$TESTS/fixture_cache.js" "${TDSDESK_OUT:-$TESTS/out}/fixture-books-cache.json" >"$LOGS/_fixture_cache.log" 2>&1 \
    || { echo "fixture_cache.js failed:"; tail -20 "$LOGS/_fixture_cache.log"; exit 1; }
fi

SUDO=()
[ "$(id -u)" -eq 0 ] || SUDO=(sudo -E env "PATH=$PATH" "HOME=$HOME")

# the cloud function's imports fetched and compiled once, before any server test starts Deno: on a fresh machine the
# first `deno run` of index.ts spends its time downloading, and a test that waits 30 s for the function finds nothing
# listening (CI shard 1, 03-Oct-2026: run_clean_names_server and run_queue_server, the shard's first Deno tests)
DENO_BIN="${DENO:-$(command -v deno || true)}"
if [ -n "$DENO_BIN" ] && [ -x "$DENO_BIN" ]; then
  "$DENO_BIN" cache "$TESTS/../server/tally-cloud/index.ts" "$TESTS/../server/zoho-books/index.ts" >"$LOGS/_deno_cache.log" 2>&1 || { echo "deno cache failed (tests go on):"; tail -5 "$LOGS/_deno_cache.log"; }
fi

# a test that starts pg_stand.py runs as root: it names pg_stand itself, or imports a stand module that does
# (run_assistant_*.py import assistant_stand.py; CI run 38448880914: four of them failed chown'ing /tmp/fincom-pg-*)
needs_root(){
  grep -q "pg_stand" "$1" && return 0
  local m
  for m in $(grep -oE "^[[:space:]]*(import|from)[[:space:]]+[A-Za-z_]+_stand\b" "$1" | awk '{print $2}'); do
    grep -q "pg_stand" "$(dirname "$1")/$m.py" 2>/dev/null && return 0
  done
  return 1
}

declare -a R S
declare -A NTH
fails=0
start_all=$(date +%s)
cd "$TESTS"
for i in "${!T[@]}"; do
  # a test listed more than once (in parts, by its settings): each part's log apart (<test>.2.log, ...)
  t="${T[$i]}"; lim="${L[$i]}"; nth=$(( ${NTH[$t]:-0} + 1 )); NTH[$t]=$nth; log="$LOGS/$t.log"; [ $nth -gt 1 ] && log="$LOGS/$t.$nth.log"
  if [ ! -f "$TESTS/$t" ]; then R+=("MISSING"); S+=(0); fails=$((fails+1)); echo "MISSING $t"; continue; fi
  case "$t" in
    *.js|*.mjs) cmd=(node "$t") ;;
    *.py) cmd=(python3 "$t") ;;
    *) R+=("UNKNOWN"); S+=(0); fails=$((fails+1)); echo "UNKNOWN $t"; continue ;;
  esac
  pre=()
  needs_root "$t" && pre=("${SUDO[@]}")
  echo "::group::$t"
  s0=$(date +%s)
  read -r -a envs <<<"${E[$i]}"
  "${pre[@]}" env "${envs[@]}" timeout -k 10 "$lim" "${cmd[@]}" >"$log" 2>&1 </dev/null
  rc=$?
  # files a test run as root left behind are handed back, so the next tests can write over them
  [ ${#pre[@]} -gt 0 ] && sudo chown -R "$(id -u):$(id -g)" "${TDSDESK_OUT:-$TESTS/out}" "$TESTS" 2>/dev/null
  secs=$(( $(date +%s) - s0 ))
  if [ $rc -eq 0 ]; then res="pass"
  elif [ $rc -eq 124 ] || [ $rc -eq 137 ]; then res="TIMEOUT"; fails=$((fails+1))
  else res="FAIL($rc)"; fails=$((fails+1)); fi
  tail -n 3 "$log"
  echo "::endgroup::"
  printf '%-8s %4ss  %s\n' "$res" "$secs" "$t"
  if [ "$res" != "pass" ]; then
    echo "---- last lines of $t ----"; tail -n 40 "$log"; echo "----"
    # on GitHub, also as a check annotation (readable through the API when the job log is not): the FAIL lines, else the tail
    if [ -n "${GITHUB_ACTIONS:-}" ]; then
      msg="$( { grep -a "FAIL\|Traceback\|Error" "$log" | head -n 12; echo "-- tail:"; tail -n 8 "$log"; } | cut -c1-300 | tr -d '\r' | sed ':a;N;$!ba;s/\n/%0A/g' | cut -c1-3800)"
      echo "::error file=tests/$t,title=$res $t::$msg"
    fi
  fi
  R+=("$res"); S+=("$secs")
done

total=$(( $(date +%s) - start_all ))
table() {
  printf '| %-40s | %-10s | %6s |\n' "test" "result" "secs"
  printf '|%s|%s|%s|\n' "------------------------------------------" "------------" "--------"
  for i in "${!T[@]}"; do printf '| %-40s | %-10s | %6s |\n' "${T[$i]}" "${R[$i]}" "${S[$i]}"; done
}
echo
table
echo
echo "${#T[@]} tests, $(( ${#T[@]} - fails )) passed, $fails failed, ${total}s${SHARD:+ (shard $SHARD)}"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  { echo "### Tests${SHARD:+ (shard $SHARD)}: $(( ${#T[@]} - fails ))/${#T[@]} passed in ${total}s"; echo; table; } >> "$GITHUB_STEP_SUMMARY"
fi
[ $fails -eq 0 ]
