"""python3 run_local_allow_r4_legacy.py - tests/run_local_allow_r4.py's table (T1 ... T4) in the legacy look, run apart so
each run stays under 10 minutes. TDSDESK_SITE=../app/dist-test python3 run_local_allow_r4_legacy.py"""
import os, sys
os.environ["LA4_LOOKS"] = "legacy"
os.environ.setdefault("TALLY_PORT", "9677")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_local_allow_r4
if __name__ == "__main__":
    run_local_allow_r4.main()
