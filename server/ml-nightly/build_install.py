"""python3 build_install.py --write | --check - --write: writes install.sh from install.sh.in with train.py (and the
shared model's allow-list, shared_words.txt) embedded (one paste installs
the job), so the two cannot drift. --check: install.sh's embedded train.py equals train.py and install.sh is up to date."""
import os, sys
if sys.argv[1:] not in (["--write"], ["--check"]):
    sys.exit("usage: python3 build_install.py --write | --check")
H = os.path.dirname(os.path.abspath(__file__))
read = lambda n: open(os.path.join(H, n)).read()
py, tpl, sw = read("train.py"), read("install.sh.in"), read("shared_words.txt")
assert py.endswith("\n") and "\nFINCOM_TRAIN_PY\n" not in py and "\nFINCOM_INSTALL\n" not in py, "train.py holds a heredoc delimiter"
assert sw.endswith("\n") and "FINCOM_" not in sw, "shared_words.txt holds a heredoc delimiter"
out = tpl.replace("@@TRAIN_PY@@\n", py).replace("@@SHARED_WORDS@@\n", sw)
if "--check" in sys.argv:
    have = read("install.sh")
    a = have.index("<<'FINCOM_TRAIN_PY'\n") + len("<<'FINCOM_TRAIN_PY'\n")
    embedded = have[a:have.index("\nFINCOM_TRAIN_PY\n", a) + 1]
    same = embedded == py and have == out
    print("install.sh matches train.py" if same else "install.sh is stale: run python3 server/ml-nightly/build_install.py --write")
    sys.exit(0 if same else 1)
open(os.path.join(H, "install.sh"), "w").write(out)
os.chmod(os.path.join(H, "install.sh"), 0o755)
print("wrote install.sh (%d lines, %d of them train.py)" % (out.count("\n"), py.count("\n")))
