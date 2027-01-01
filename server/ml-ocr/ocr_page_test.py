"""python3 server/ml-ocr/ocr_page_test.py (needs rapidocr, onnxruntime, pillow). Synthetic pages only, no client data."""
import json, os, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ocr_page

TMP = tempfile.mkdtemp()
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
DEVA = "/usr/share/fonts/truetype/lohit-devanagari/Lohit-Devanagari.ttf"

def page(name, lines, font, rotate=0):
    im = Image.new("RGB", (1240, 120 + 60 * len(lines)), "white"); d = ImageDraw.Draw(im)
    for i, t in enumerate(lines): d.text((80, 60 + 60 * i), t, fill="black", font=ImageFont.truetype(font, 30))
    if rotate: im = im.rotate(rotate, expand=True, fillcolor=(110, 100, 90))
    p = os.path.join(TMP, name); im.save(p); return p

def flat(r): return "".join(r["text"].split())

# a printed bill: its words, each with a box inside the page and a confidence 0-100 (the shape googleWords/ocrWords give)
p = page("bill.png", ["GSTIN: 27AAPFS1234K1Z5", "Invoice No: SGT/24-25/0187", "Grand Total 20,213.40"], SANS)
r = ocr_page.read(p)
assert r["ok"], r["why"]
for k in ("27AAPFS1234K1Z5", "SGT/24-25/0187", "20,213.40"): assert k in flat(r), (k, r["text"])
W, H = Image.open(p).size
for w in r["words"]:
    assert set(w) == {"s", "x", "y", "w", "h", "conf"} and w["s"].strip(), w
    assert 0 <= w["x"] and 0 <= w["y"] and w["x"] + w["w"] <= W + 2 and w["y"] + w["h"] <= H + 2, w
    assert isinstance(w["conf"], int) and 0 <= w["conf"] <= 100, w
assert r["lines"] == 3, r["lines"]

# the image's bytes are read the same as its file (the server never writes a page to disk)
assert ocr_page.read(open(p, "rb").read())["text"] == r["text"]

# a phone photo held at a slant
r = ocr_page.read(page("tilt.png", ["Invoice No: SGT/24-25/0187", "Date: 14/08/2024"], SANS, rotate=6))
assert r["ok"] and "14/08/2024" in flat(r), r

# Hindi with English figures: one model reads both
r = ocr_page.read(page("hi.png", ["दिनांक 15/08/2024 को 25,000.00 रुपये जमा", "कुल शेष राशि"], DEVA))
assert r["ok"] and "25,000.00" in flat(r) and all(w in r["text"] for w in ("दिनांक", "जमा", "कुल", "राशि")), r

# never silent: a blank page, a broken file and a missing file come back not ok, with the reason, and no exception
r = ocr_page.read(page("blank.png", [], SANS))
assert not r["ok"] and r["why"] == "no text found" and r["words"] == [], r
bad = os.path.join(TMP, "bad.jpg"); open(bad, "wb").write(b"not an image")
for f in (bad, os.path.join(TMP, "missing.png")):
    r = ocr_page.read(f)
    assert not r["ok"] and r["why"].startswith("could not read"), r

# unsure words: ok=False but the words are kept, so the page is flagged rather than dropped
r = ocr_page.judge([{"s": "7318", "x": 0, "y": 0, "w": 9, "h": 9, "conf": 41}, {"s": "bolts", "x": 0, "y": 0, "w": 9, "h": 9, "conf": 55}], 1)
assert not r["ok"] and r["why"].startswith("unsure") and len(r["words"]) == 2, r

# the Devanagari recogniser sometimes gives a Devanagari digit inside an English figure ("25,0०0.00"): always ASCII digits
assert ocr_page.ascii_digits("25,0०0.00 रुपये १२") == "25,000.00 रुपये 12"

# the command line: JSON on stdout; exit 0 when read, 1 when the caller must fall back
cli = [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "ocr_page.py")]
out = subprocess.run(cli + [p], capture_output=True, text=True)
assert out.returncode == 0 and json.loads(out.stdout)["ok"], out.stderr[-500:]
out = subprocess.run(cli + [bad], capture_output=True, text=True)
assert out.returncode == 1 and not json.loads(out.stdout)["ok"], out.stderr[-500:]
print("ocr_page: all checks passed")
