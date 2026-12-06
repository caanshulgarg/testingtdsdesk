"""python3 run_local_allow_r3.py - next-fix-local-allow, review of round 3 (R3-1, R3-2, R3-4, R3-L3 ... R3-L8 of
tests/run_local_allow.py): both looks at 1366, run apart so each run stays under 10 minutes.
TDSDESK_SITE=../app/dist-test python3 run_local_allow_r3.py"""
import os, sys
os.environ["LA_ONLY"] = "r3"
os.environ.setdefault("TALLY_PORT", "9674")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_local_allow
if __name__ == "__main__":
    run_local_allow.main()
