"""One page image in; its words, each with a box and a confidence, out. Read on the fincom-ml server's own CPU in Mumbai
with RapidOCR (PP-OCRv5 mobile detector + the Devanagari recogniser, which also reads English and figures; Apache-2.0):
nothing is sent anywhere. Words come in the shape googleWords/ocrWords give the browser ({s, x, y, w, h, conf 0-100},
top-left origin, in the image's pixels), so the statement and bill readers can take them as they are.
Never silent: a page with no words, unsure words or a file that cannot be read comes back ok=False with the reason,
and the caller falls back to today's path (built-in OCR, then Google OCR or Claude) or flags the page.
read() takes a path or the image's bytes (ocr_server.py passes bytes: the page is never written to disk).
The two model files are loaded from $OCR_MODELS (det.onnx, rec.onnx; fetched and checked by sha256 at install, never
downloaded here); without it (a developer's machine) RapidOCR fetches its own copies.
  python3 ocr_page.py PAGE.png   -> JSON on stdout; exit 0 when read, 1 when the caller must fall back.
  python3 ocr_page.py --serve    -> ocr_server.py's worker: "<bytes>\n" + an image on stdin, one JSON line out, in a loop."""
import json, os, sys, time

DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
MIN_CONF = 60   # mean word confidence below this: the page is flagged, not trusted (the built-in OCR's checks still run)
_engine = None

def _ocr():
    global _engine
    if _engine is None:
        from rapidocr import RapidOCR, LangRec, ModelType, OCRVersion
        _engine = RapidOCR(params={"Det.ocr_version": OCRVersion.PPOCRV5, "Det.model_type": ModelType.MOBILE,
                                   "Rec.ocr_version": OCRVersion.PPOCRV5, "Rec.model_type": ModelType.MOBILE,
                                   "Rec.lang_type": LangRec.DEVANAGARI, "Global.return_word_box": True,
                                   # the 0/180 angle classifier turns Devanagari crops upside down (Hindi words lost)
                                   "Global.use_cls": False,
                                   "EngineConfig.onnxruntime.intra_op_num_threads": int(os.environ.get("OCR_THREADS", "-1")),
                                   "Global.log_level": "error"}
                          | ({"Det.model_path": os.path.join(os.environ["OCR_MODELS"], "det.onnx"),
                              "Rec.model_path": os.path.join(os.environ["OCR_MODELS"], "rec.onnx")} if os.environ.get("OCR_MODELS") else {}))
    return _engine

def ascii_digits(s): return s.translate(DIGITS)

def judge(words, lines, text="", secs=0.0):
    mean = sum(w["conf"] for w in words) / len(words) if words else 0
    why = "no text found" if not words else "unsure (mean confidence %d)" % mean if mean < MIN_CONF else ""
    return {"ok": not why, "why": why, "words": words, "lines": lines, "text": text, "secs": round(secs, 2)}

def read(src):
    t0 = time.perf_counter()
    try:
        r = _ocr()(src)
    except Exception as e:   # a broken or missing file, a missing model: the caller falls back
        return dict(judge([], 0), why="could not read: %s" % (str(e).splitlines() or [type(e).__name__])[0][:200])
    words = []
    for line in (r.word_results if r.txts else ()):
        for s, score, box in line:
            if not s.strip() or not box: continue
            xs, ys = [p[0] for p in box], [p[1] for p in box]
            x, y = max(0, min(xs)), max(0, min(ys))
            words.append({"s": ascii_digits(s), "x": int(x), "y": int(y), "w": int(max(xs) - x), "h": int(max(ys) - y), "conf": int(round(score * 100))})
    return judge(words, len(r.txts or ()), ascii_digits("\n".join(r.txts or ())), time.perf_counter() - t0)

def serve(inp, out):
    _ocr()
    while True:
        head = inp.readline()
        if not head:
            return
        out.write(json.dumps(read(inp.read(int(head))), ensure_ascii=False).encode() + b"\n")
        out.flush()

if __name__ == "__main__":
    if sys.argv[1:] == ["--serve"]:
        sys.exit(serve(sys.stdin.buffer, sys.stdout.buffer))
    out = read(sys.argv[1])
    print(json.dumps(out, ensure_ascii=False))
    sys.exit(0 if out["ok"] else 1)
