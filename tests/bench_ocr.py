"""Today's OCR (Tesseract, as the browser's built-in) against RapidOCR on the synthetic pages of ocr_bench_pages.py:
  python3 tests/ocr_bench_pages.py DIR && python3 tests/bench_ocr.py DIR OUTDIR [engine-name filter]
Prints, per engine and page: seconds (median of 2 warm runs), CER, word recall and key fields (GSTIN, amounts...) found."""
import sys, os, time, subprocess, re, json, statistics, resource
from collections import Counter
from rapidocr import RapidOCR, LangRec, OCRVersion, ModelType
IMG = sys.argv[1]
V5 = {"Det.ocr_version": OCRVersion.PPOCRV5, "Rec.ocr_version": OCRVersion.PPOCRV5, "Det.model_type": ModelType.MOBILE, "Rec.model_type": ModelType.MOBILE}
KEYS = {"invoice": ["27AAPFS1234K1Z5", "27AACCK5678M1Z2", "SGT/24-25/0187", "14/08/2024", "17,130.00", "1,541.70", "20,213.40", "HDFC0001234", "50200012345678"],
        "bank_scan": ["00000031234567890", "01/04/2024", "30/04/2024"], "hindi_notice": ["15/08/2024", "25,000.00", "1,48,750.50"]}
def lev(a, b):
    p = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        c = [i]
        for j, cb in enumerate(b, 1): c.append(min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (ca != cb)))
        p = c
    return p[-1]
def score(out, truth, keys):
    o, t = re.sub(r"\s", "", out), re.sub(r"\s", "", truth)
    tt, ot = Counter(truth.split()), Counter(out.split())
    rec = sum(min(n, ot[w]) for w, n in tt.items()) / sum(tt.values())
    return {"cer": round(lev(o, t) / len(t), 3), "words": round(rec, 3), "keys": f"{sum(k in o for k in keys)}/{len(keys)}"}
def tess(lang, psm):
    return lambda p: subprocess.run(["tesseract", p, "-", "-l", lang, "--psm", psm], capture_output=True, text=True, env=dict(os.environ, OMP_THREAD_LIMIT="1")).stdout
def rapid(params):
    e = RapidOCR(params=dict(params, **{"Global.log_level": "warning"}))
    return lambda p: "\n".join(e(p).txts or ())
engines = {"tesseract eng psm3 (~today's built-in)": tess("eng", "3"), "tesseract eng psm6": tess("eng", "6"),
           "tesseract hin+eng": tess("hin+eng", "3"), "tesseract hin (hindi only)": tess("hin", "3"),
           "rapidocr default (PP-OCRv6 small)": rapid({}),
           "rapidocr PP-OCRv5 en": rapid(dict(V5, **{"Rec.lang_type": LangRec.EN})),
           "rapidocr PP-OCRv5 devanagari": rapid(dict(V5, **{"Rec.lang_type": LangRec.DEVANAGARI})),
           "rapidocr PP-OCRv5 devanagari no-cls": rapid(dict(V5, **{"Rec.lang_type": LangRec.DEVANAGARI, "Global.use_cls": False})),
           "rapidocr PP-OCRv5 devanagari no-cls 1 thread": rapid(dict(V5, **{"Rec.lang_type": LangRec.DEVANAGARI, "Global.use_cls": False, "EngineConfig.onnxruntime.intra_op_num_threads": 1, "EngineConfig.onnxruntime.inter_op_num_threads": 1})),
           "rapidocr PP-OCRv5 devanagari 1 thread": rapid(dict(V5, **{"Rec.lang_type": LangRec.DEVANAGARI, "EngineConfig.onnxruntime.intra_op_num_threads": 1, "EngineConfig.onnxruntime.inter_op_num_threads": 1}))}
engines = {k: v for k, v in engines.items() if len(sys.argv) < 4 or sys.argv[3] in k}
files = sorted(f for f in os.listdir(IMG) if not f.endswith(".txt"))
rows = []
for name, fn in engines.items():
    for f in files:
        base = f.rsplit(".", 1)[0]; truth = open(os.path.join(IMG, base + ".txt")).read()
        keys = KEYS["invoice" if base.startswith("invoice") else base]
        p = os.path.join(IMG, f); t0 = time.perf_counter(); out = fn(p); first = time.perf_counter() - t0
        ts = []
        for _ in range(2): t0 = time.perf_counter(); fn(p); ts.append(time.perf_counter() - t0)
        r = dict(engine=name, image=f, secs=round(statistics.median(ts), 2), first=round(first, 2), **score(out, truth, keys))
        rows.append(r); print(json.dumps(r, ensure_ascii=False), flush=True)
        open(os.path.join(sys.argv[2], f"{base}__{re.sub(r'[^a-z0-9]+', '_', name.lower())}.out"), "w").write(out)
print("maxrss_mb", resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024)
