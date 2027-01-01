"""python3 build_install.py --write | --check - --write: writes install.sh from install.sh.in with ocr_server.py, ocr_page.py
and requirements.txt embedded (one paste installs the OCR server), so they cannot drift. --check: install.sh is up to date."""
import os, sys
if sys.argv[1:] not in (["--write"], ["--check"]):
    sys.exit("usage: python3 build_install.py --write | --check")
H = os.path.dirname(os.path.abspath(__file__))
read = lambda n: open(os.path.join(H, n), encoding="utf-8").read()
srv, page, req, tpl = read("ocr_server.py"), read("ocr_page.py"), read("requirements.txt"), read("install.sh.in")
for name, body in (("ocr_server.py", srv), ("ocr_page.py", page), ("requirements.txt", req)):
    assert body.endswith("\n") and "FINCOM_OCR_" not in body, name + " holds a heredoc delimiter"
out = tpl.replace("@@OCR_SERVER_PY@@\n", srv).replace("@@OCR_PAGE_PY@@\n", page).replace("@@REQUIREMENTS@@\n", req)
assert "@@" not in out, "a placeholder was left"
if "--check" in sys.argv:
    same = os.path.exists(os.path.join(H, "install.sh")) and read("install.sh") == out
    print("install.sh is up to date" if same else "install.sh is stale: run python3 server/ml-ocr/build_install.py --write")
    sys.exit(0 if same else 1)
open(os.path.join(H, "install.sh"), "w", encoding="utf-8").write(out)
os.chmod(os.path.join(H, "install.sh"), 0o755)
print("wrote install.sh (%d lines)" % out.count("\n"))
