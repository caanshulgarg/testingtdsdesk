"""python3 build_install.py --write | --check - --write: writes install.sh from install.sh.in with asr_server.py and
worker/src/main.rs embedded (one paste installs the voice server), so they cannot drift. --check: install.sh is up to date."""
import os, sys
if sys.argv[1:] not in (["--write"], ["--check"]):
    sys.exit("usage: python3 build_install.py --write | --check")
H = os.path.dirname(os.path.abspath(__file__))
read = lambda n: open(os.path.join(H, n)).read()
py, rs, tpl = read("asr_server.py"), read("worker/src/main.rs"), read("install.sh.in")
for name, body in (("asr_server.py", py), ("main.rs", rs)):
    assert body.endswith("\n") and "FINCOM_ASR_" not in body, name + " holds a heredoc delimiter"
out = tpl.replace("@@ASR_SERVER_PY@@\n", py).replace("@@MAIN_RS@@\n", rs)
if "--check" in sys.argv:
    same = os.path.exists(os.path.join(H, "install.sh")) and read("install.sh") == out
    print("install.sh is up to date" if same else "install.sh is stale: run python3 server/ml-asr/build_install.py --write")
    sys.exit(0 if same else 1)
open(os.path.join(H, "install.sh"), "w").write(out)
os.chmod(os.path.join(H, "install.sh"), 0o755)
print("wrote install.sh (%d lines)" % out.count("\n"))
