# Open-source document AI repos for FinCom (OCR, layout, invoice and bank-statement extraction)

Research date: 1 Jan 2027. Method notes: the GitHub API and github.com were **blocked for direct curl** in this sandbox. Stars come from GitHub pages read through WebFetch (as shown on the page around late Dec 2026). "Latest release" comes from the PyPI JSON API (`pypi.org/pypi/<pkg>/json`), pulled live on 2027-01-01. Model-weight licences come from the Hugging Face API (`huggingface.co/api/models/<id>`) licence tags. Where no live source was reached, the item is marked *unverified*.

## Shortlist table (metadata)

| Repo | URL | Stars | Latest PyPI release | Code licence | Weights licence | Lang | CPU / GPU |
|---|---|---|---|---|---|---|---|
| PaddleOCR (PP-OCRv5/v6, PaddleOCR-VL) | github.com/PaddlePaddle/PaddleOCR | ~95.3k | paddleocr 3.8.0, 2026-12-03 | Apache-2.0 | Apache-2.0 (PaddleOCR-VL, VL-1.5 on HF) | Python/C++ | PP-OCR runs on CPU (ONNX/OpenVINO). VL 0.9B is GPU-preferred; CPU is slow |
| RapidOCR | github.com/RapidAI/RapidOCR | ~9.0k | rapidocr 3.10.1, 2026-12-08 | Apache-2.0 | Apache-2.0 (PaddleOCR-derived) | Python | CPU-first (ONNX Runtime/OpenVINO) |
| docTR | github.com/mindee/doctr | ~6.5k | python-doctr 1.2.0, 2026-11-24 | Apache-2.0 | Apache-2.0 (bundled) | Python | CPU OK, GPU faster |
| Surya | github.com/datalab-to/surya | ~21.7k | surya-ocr 0.24.1, 2026-12-04 | Apache-2.0 | **Modified OpenRAIL-M: free only under $5M funding/revenue, and no use that competes with the Datalab API** | Python | GPU-oriented. CPU via llama.cpp is slow |
| Marker | github.com/datalab-to/marker | ~41.4k | marker-pdf 2.2.1, 2026-11-27 | Apache-2.0 | **Same modified OpenRAIL-M ($5M cap)** | Python | "fast" mode CPU 23.6 pages/s. Best modes need GPU |
| Docling | github.com/docling-project/docling | ~72.7k | docling 2.159.2, 2026-12-23 | MIT | granite-docling-258M Apache-2.0. SmolDocling-256M CDLA-Permissive-2.0 | Python | CPU OK (standard pipeline). VLM pipeline better on GPU |
| MinerU | github.com/opendatalab/MinerU | ~91.0k | mineru 4.5.8, 2026-12-30 | **"MinerU Open Source License"** (Apache-2.0 plus conditions) | **MinerU2.5-2509-1.2B tagged AGPL-3.0 on HF** | Python | CPU via ONNX Runtime/llama.cpp. VLM backend best on GPU |
| Unstructured (OSS) | github.com/Unstructured-IO/unstructured | *unverified* | unstructured 0.27.40, 2026-12-20 | Apache-2.0 | depends on models used | Python | CPU |
| pdfplumber | github.com/jsvine/pdfplumber | *unverified* | 0.11.11, 2026-11-21 | MIT | n/a | Python | CPU |
| camelot | github.com/camelot-dev/camelot | *unverified* | camelot-py 2.3.0, 2026-12-19 | MIT | n/a | Python | CPU |
| tabula-py | github.com/chezou/tabula-py | *unverified* | 2.11.0, 2026-11-09 | MIT (wraps Java tabula) | n/a | Python+Java | CPU (needs JVM) |
| invoice2data | github.com/invoice-x/invoice2data | ~2.3k | 1.4.0, 2026-12-15 | MIT | n/a | Python | CPU |
| docext (Nanonets) | github.com/NanoNets/docext | ~2.1k | 0.1.14, 2025-06-30 (stale) | Apache-2.0 | Nanonets-OCR models: no licence tag on HF (base Qwen2.5-VL-3B carries the Qwen research licence; *verify*) | Python | GPU (3B VLM) |
| pypdfium2 | github.com/pypdfium2-team/pypdfium2 | *unverified* | 5.16.1, 2026-12-26 | BSD-3-Clause / Apache-2.0 | n/a | Python | CPU |
| pypdf | github.com/py-pdf/pypdf | *unverified* | 7.4.2, 2026-12-19 | BSD-3-Clause | n/a | Python | CPU |
| PyMuPDF (to avoid) | github.com/pymupdf/PyMuPDF | *unverified* | 2.3, 2026-12-18 | **AGPL-3.0 or commercial (dual)** | n/a | Python/C | CPU |
| OCRmyPDF | github.com/ocrmypdf/OCRmyPDF | *unverified* | 17.16.1, 2026-12-30 | MPL-2.0 (weak, file-level copyleft) | uses Tesseract | Python | CPU |
| EasyOCR | github.com/JaidedAI/EasyOCR | *unverified* | 1.7.2, **2024-09-24 (no release in 2+ years)** | Apache-2.0 | Apache-2.0 | Python | CPU/GPU |
| Tesseract / pytesseract | github.com/tesseract-ocr/tesseract | *unverified* | pytesseract 0.3.13, 2024-08-16 | Apache-2.0 | Apache-2.0 (traineddata incl. `hin`) | C++ | CPU |

Sources for the table: GitHub pages [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR), [RapidOCR](https://github.com/RapidAI/RapidOCR), [docTR](https://github.com/mindee/doctr), [Surya](https://github.com/datalab-to/surya), [Marker](https://github.com/datalab-to/marker), [Docling](https://github.com/docling-project/docling), [MinerU](https://github.com/opendatalab/MinerU), [invoice2data](https://github.com/invoice-x/invoice2data), [docext](https://github.com/NanoNets/docext). Releases and licences from the PyPI JSON API (e.g. [pypi.org/pypi/docling/json](https://pypi.org/pypi/docling/json)). Weight licences from the HF API (e.g. [huggingface.co/api/models/ibm-granite/granite-docling-258M](https://huggingface.co/api/models/ibm-granite/granite-docling-258M)).

## OCR and layout / PDF-to-structure: which handle Indian invoices, Hindi, phone photos and scanned bank statements?

### Takeaway
PaddleOCR is the strongest permissive (Apache-2.0) base for FinCom. It offers PP-OCRv5 multilingual (109 languages, including Devanagari) for cheap CPU OCR and PaddleOCR-VL (0.9B, top of OmniDocBench, Hindi supported) for hard pages. Docling (MIT) is the best permissive "PDF to structured document" orchestrator. For digital bank-statement PDFs, rule-based pdfplumber/camelot on top of pypdfium2 beats any ML. Marker, Surya and MinerU are strong but carry licence conditions that matter for a commercial SaaS.

### Cited Findings
- PaddleOCR has ~95.3k stars and is Apache-2.0. PP-OCRv5 multilingual recognition covers 109 languages and names Devanagari, Telugu and Tamil among added scripts. PP-OCRv6 is a unified 50-language model (Chinese, English, Japanese and 46 Latin-script languages), so **Hindi is in v5 multilingual, not v6**. PaddleOCR-VL lists Hindi (Devanagari) and VL-1.5 expanded to 111 languages. — [PaddleOCR GitHub](https://github.com/PaddlePaddle/PaddleOCR)
- PaddleOCR can export to ONNX and accelerate with OpenVINO, ONNX Runtime or TensorRT. Intel CPU is a listed backend, and PP-OCRv6 reports a 5.2× CPU speedup with OpenVINO. — [PaddleOCR GitHub](https://github.com/PaddlePaddle/PaddleOCR)
- PaddleOCR-VL-1.8 (0.9B) reports 97.44% on OmniDocBench v1.6. Earlier versions reported 94.5% (1.5) and >96.3% (1.6). — [PaddleOCR GitHub](https://github.com/PaddlePaddle/PaddleOCR). The PaddleOCR-VL-1.6 paper puts it at 96.33 vs MinerU2.5-Pro 95.75 on OmniDocBench v1.6, ahead of GLM-OCR and dots.ocr (3B). — [arXiv 2606.03264](https://arxiv.org/pdf/2606.03264). The VL-1.5 paper specifically targets "robust in-the-wild document parsing" (i.e. photographed and degraded docs). — [arXiv 2601.21957](https://arxiv.org/pdf/2601.21957)
- The OmniDocBench benchmark moved from v1.6 to v1.7 on 2026-04-30. Scores across versions are not comparable, and most figures are self-reported by model developers. — [OmniDocBench README](https://raw.githubusercontent.com/opendatalab/OmniDocBench/HEAD/README.md)
- MinerU reports 95.71 (OmniDocBench 1.6), 95.07 on Real5-OmniDocBench (all five degradation splits >94) and 91.85 on Wild-OmniDocBench. Real5 and Wild use 1.5 ground truth and are not directly comparable. It supports CPU inference via bundled ONNX Runtime and llama.cpp. — [MinerU GitHub](https://github.com/opendatalab/MinerU)
- RapidOCR (~9.0k stars, Apache-2.0) is an ONNX conversion of PaddleOCR models with Python/C++/Java/C# bindings. Its bundled models are Apache-2.0. — [RapidOCR GitHub](https://github.com/RapidAI/RapidOCR)
- docTR (~6.5k stars, Apache-2.0) has a `kie_predictor` that detects multiple classes (e.g. dates, addresses). Its README lists no supported languages or Hindi and no CPU benchmarks. — [docTR GitHub](https://github.com/mindee/doctr)
- Surya scores 85.9 on OmniParseBench and 83.7 on olmOCR-bench (Surya 2.5), and 74.9% on its internal 91-language benchmark. Its only speed figures are GPU (4.5 pages/s on an H100). CPU runs via llama.cpp, with no CPU numbers given. — [Surya GitHub](https://github.com/datalab-to/surya)
- Marker modes: `fast` runs on CPU with ~29 MB ONNX weights at 23.6 pages/s, scoring 78.6 on OmniParseBench. `no_ocr` runs on CPU at 57.0 pages/s, scoring 42.4. The GPU `balanced` mode scores 80.5 and `vllm` scores 85.9. Docling scored 67.5 on the same (Datalab-authored) benchmark. — [Marker GitHub](https://github.com/datalab-to/marker)
- Docling (~72.7k stars, MIT) does local and air-gapped execution, table structure recovery and JSON export, and supports VLMs such as GraniteDocling (`--vlm-model granite_docling`). It has no invoice-specific features. — [Docling GitHub](https://github.com/docling-project/docling)
- A Korean CPU benchmark on an Intel N100 measured ~1.79 s/image for Tesseract, ~7.93 s/image for PaddleOCR and 137.84 s/image for Surya OCR 2 via llama.cpp. — reported in search results summarising [thakicloud / related benchmark pages](https://thakicloud.github.io/en/research/paddleocr-vl-09b-multilingual-document-parsing/) (*secondary; the exact source page was not opened*)
- **Hindi evidence:** a 2026 stress test of ten systems on printed Devanagari found all score chrF++ 91–98 on clean synthetic renders, but nine of ten "collapse" on real scans. EasyOCR fell to 58.3 on real scans (from 93.6 synthetic), olmOCR-7B scored 40.5 and Qwen3-VL-8B scored 75.2 (best open model; fits one 24 GB GPU). Gemini 2.5 Flash scored 86.3 and Claude Opus 4.7 82.2. DeepSeek-OCR showed rare catastrophic repetition failures. Tesseract, PaddleOCR and Surya were not evaluated. — [arXiv 2606.29213](https://arxiv.org/abs/2606.29213)
- On handwritten Devanagari, Tesseract character error rates ranged 0.594–1.000 (i.e. unusable). — [arXiv 2602.18089](https://arxiv.org/pdf/2602.18089)
- EasyOCR's last PyPI release was 1.7.2 on 2024-09-24, and pytesseract's was 0.3.13 on 2024-08-16. — [PyPI easyocr](https://pypi.org/pypi/easyocr/json), [PyPI pytesseract](https://pypi.org/pypi/pytesseract/json)
- pdfplumber (MIT, 0.11.11, Nov 2026), camelot-py (MIT, 2.3.0, Dec 2026) and tabula-py (MIT, 2.11.0, Nov 2026) are all actively released. — [PyPI](https://pypi.org/pypi/camelot-py/json)
- Marker extracts embedded PDF text with `pdftext`. Its README does not name PyMuPDF. — [Marker GitHub](https://github.com/datalab-to/marker)

### Inferences
- **Recommended tiered pipeline:**
  1. Digital PDFs (most bank statements and e-invoices): pypdfium2 or pdfplumber text plus camelot or pdfplumber tables. This is deterministic, instant on CPU and needs no ML.
  2. Scans and phone photos: RapidOCR or PaddleOCR PP-OCRv5 (multilingual model for Hindi) on CPU.
  3. Low-confidence or messy pages: PaddleOCR-VL (0.9B, Apache) on a GPU box or via a slow CPU queue.
- Docling is a good MIT-licensed wrapper to standardise the output (DoclingDocument JSON) from PDFs, with pluggable OCR.
- EasyOCR and Tesseract are effectively legacy. EasyOCR is unmaintained and weak on real Hindi scans, and Tesseract is poor on photos and handwriting. Keep Tesseract only as a cheap fallback.
- "Indian invoice" layouts (GSTIN, HSN, CGST/SGST/IGST columns) are mostly English-script. Layout robustness on phone photos matters more than Hindi support. The in-the-wild scores for PaddleOCR-VL-1.5 and MinerU (Real5/Wild) are the most relevant public evidence.

### Gaps
- No public benchmark found on Indian GST invoices or Indian bank statements specifically.
- No head-to-head Hindi accuracy for PaddleOCR vs Surya vs Tesseract on printed scans (the Bharat Scene Text paper, [arXiv 2511.23071](https://arxiv.org/pdf/2511.23071), compares them on scene text, but its numbers were not retrieved).
- Stars for Tesseract, EasyOCR, Unstructured, pdfplumber, camelot, tabula, PyMuPDF, pypdf and pypdfium2 were not verified, because the GitHub API was blocked.

## Invoice/receipt extraction and bank statement parsers

### Takeaway
There is no mature open-source "Indian invoice to JSON" model. The practical options are:
- invoice2data (MIT): regex/YAML templates for repeat vendors.
- A small Apache-licensed VLM (Qwen3-VL-2B, or PaddleOCR-VL plus an LLM step) prompted or fine-tuned for GST fields.
- docext as a reference design (stale since mid-2025).

Open Indian bank-statement parsers exist but are small, single-bank hobby projects. Treat them as reference code, not dependencies.

### Cited Findings
- invoice2data (~2.3k stars, MIT, v1.4.0 Dec 2026) extracts text, then applies regex YAML/JSON templates to output CSV/JSON/XML. It has a `lines` plugin for line items and an optional Camelot table plugin. OCR backends include tesseract, ocrmypdf, docTR, paddleocr and gvision, with pdfium as the default text extractor. No Indian or GST templates are bundled. — [invoice2data GitHub](https://github.com/invoice-x/invoice2data), [PyPI](https://pypi.org/pypi/invoice2data/json)
- docext (~2.1k stars, Apache-2.0) does "OCR-free extraction of structured information (fields, tables, etc.)" from invoices, with confidence scoring, a REST API and an IDP leaderboard (idp-leaderboard.org). Its last changelog entry is 12-06-2025, and the last PyPI release is 0.1.14 on 2025-06-30. — [docext GitHub](https://github.com/NanoNets/docext), [PyPI](https://pypi.org/pypi/docext/json)
- Donut fine-tuned on receipts (CORD-v2) is MIT on HF, but was last modified in 2022. — [HF API](https://huggingface.co/api/models/naver-clova-ix/donut-base-finetuned-cord-v2)
- Qwen3-VL-2B-Instruct is Apache-2.0 (~2.1B params). Community 2B fine-tunes exist for receipts and invoices (e.g. ratlinghitman/qwen3vl-2b-receipt-extraction, tokimoa/jp-invoice-reader-2b). — [HF API](https://huggingface.co/api/models/Qwen/Qwen3-VL-2B-Instruct), [HF receipt fine-tune](https://huggingface.co/ratlinghitman/qwen3vl-2b-receipt-extraction), [HF jp-invoice-reader-2b](https://huggingface.co/tokimoa/jp-invoice-reader-2b)
- granite-docling-258M is Apache-2.0, and SmolDocling-256M-preview is CDLA-Permissive-2.0. Both are ~256M params, small enough for CPU. — [HF API granite-docling](https://huggingface.co/api/models/ibm-granite/granite-docling-258M), [HF API SmolDocling](https://huggingface.co/api/models/docling-project/SmolDocling-256M-preview)
- Other open document VLMs and their HF licence tags:
  - DeepSeek-OCR (~3.3B): MIT
  - olmOCR-2-7B: Apache-2.0
  - Chandra (~8.8B, Datalab): OpenRAIL
  - MinerU2.5-2509-1.2B: AGPL-3.0
  - Nanonets-OCR2-3B: no licence tag
  - Qwen2.5-VL-3B: no licence tag on HF (*it is widely reported to use the non-commercial Qwen Research licence; verify before use*)
  - LayoutLMv3: no tag returned (*commonly cited as CC-BY-NC-SA-4.0; verify*)

  — [HF API](https://huggingface.co/api/models/deepseek-ai/DeepSeek-OCR)
- Indian bank/credit-card statement parsers found:
  - **StmtForge** (PyPI): a local credit-card statement parser for nine Indian banks, with HDFC/ICICI/SBI marked "Tested" and an LLM fallback.
  - **vishwaraja/hdfc-pdf-converter**: HDFC-only, Camelot+Pandas, reportedly handled a 165-page statement.
  - **xfina**: Rust with Python bindings. Covers HDFC/ICICI/SBI/Axis, but mostly .xls formats.
  - **Ranjit0034/finance-entity-extractor** (HF-hosted): HDFC/ICICI/SBI/Axis/Kotak/Yes/PNB, with auto bank detection.
  - **codito/bout**: bank statement parsing.
  - **AnkitDand/Credit-Card-Statement-Parser**.
  - HDFC credit-card gists.

  Accuracy, licence and maintenance were not established for any of these. — [StmtForge PyPI](https://pypi.org/project/stmtforge/0.1.0/), [DEV article](https://dev.to/vishwaraja_pathivishwa/building-a-pdf-parser-for-hdfc-bank-statements-from-165-pages-to-csv-in-minutes-34c6), [xfina PyPI](https://pypi.org/project/xfina/), [HF finance-entity-extractor](https://huggingface.co/Ranjit0034/finance-entity-extractor/blob/main/src/finee/pdf_parser.py), [codito/bout](https://github.com/codito/bout), [GitHub topic hdfc-bank](https://www.github.com/topics/hdfc-bank)

### Inferences
- Best adoption path for invoices: OCR/markdown (PaddleOCR or Docling), then an LLM/VLM JSON-schema step, then GST validation rules (GSTIN checksum, CGST+SGST=IGST logic, totals reconciliation). Add invoice2data templates for high-volume repeat vendors to get zero-cost, deterministic extraction.
- Bank statements: build per-bank pdfplumber/camelot templates (about 10 banks cover most Indian volume) plus a generic table-detection fallback. Use the hobby repos above only as references for column layouts and password handling. Statement PDFs are often password-protected (pypdf/pypdfium2 can decrypt them).
- Fine-tuning Qwen3-VL-2B or PaddleOCR-VL on a few hundred labelled Indian invoices is the realistic "moat". Both are Apache-2.0.

### Gaps
- No public accuracy numbers for any open model on Indian GST invoices.
- IDP leaderboard (idp-leaderboard.org) scores were not retrieved.
- The licences of the Indian bank parser repos were not checked.

## CPU server in Mumbai vs GPU: cost and latency

### Takeaway
A modest CPU server can comfortably run text-layer PDF parsing, RapidOCR/PP-OCRv5 and Marker `fast`/Docling standard pipelines. Sub-1B VLMs (PaddleOCR-VL, granite-docling) run on CPU only at tens of seconds per page. 2B+ VLMs realistically need a GPU (or an async queue accepting minutes per page).

### Cited Findings
- Marker `fast` runs on CPU at 23.6 pages/s, and `no_ocr` at 57.0 pages/s. — [Marker GitHub](https://github.com/datalab-to/marker)
- PaddleOCR-VL on CPU (PaddlePaddle install, unaccelerated) measured ~32.65 s/page in one write-up. On GPU via llama.cpp GGUF (RTX A4000 8 GB), F16 took 118 s for 21 pages (~5.6 s/page), with Q4 ~1.7× faster and decode ~89% of runtime. The official A100 throughput is 1.6184 pages/s. — search-result summaries of [PaddleOCR-VL-1.6-GGUF card](https://huggingface.co/SanjeevSOLANKI/PaddleOCR-VL-1.6-GGUF) and [PaddleOCR-VL paper](https://arxiv.org/pdf/2510.14528v4) (*the 32.65 s figure comes from a secondary blog; treat as indicative*)
- An official PaddleOCR-VL-1.5 GGUF exists, and a community project runs PaddleOCR-VL on CPU behind an OpenAI-compatible API. — [HF PaddleOCR-VL-1.5-GGUF](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.5-GGUF/blob/main/README.md), [Think-Core/paddleocr-vl-cpu](https://github.com/Think-Core/paddleocr-vl-cpu)
- Intel N100 CPU per image: Tesseract ~1.79 s, PaddleOCR ~7.93 s, Surya OCR 2 via llama.cpp ~137.84 s. — (secondary, see above)
- Qwen3-VL-8B (the best open model on real Hindi scans) runs on a single 24 GB GPU. — [arXiv 2606.29213](https://arxiv.org/abs/2606.29213)
- MinerU bundles ONNX Runtime and llama.cpp for CPU, and claims ONNX CPU parsing is ≥1.3× faster than in 4.4. — [MinerU GitHub](https://github.com/opendatalab/MinerU)

### Inferences
- For data residency (India), everything above is self-hostable: no calls leave the box. An 8–16 vCPU Mumbai instance (AWS ap-south-1, Azure Central India, GCP asia-south1, or E2E/Yotta) can handle the classic OCR tier. Add a GPU instance in the same region (e.g. an L4/T4 class) only when VLM volume justifies it, or run the VLM tier as a slow background queue on CPU.
- Keep the Python ML server as the single place for this. Supabase/Deno edge functions should just enqueue jobs, since none of these libraries run in Deno.

### Gaps
- No measured CPU latency for Qwen3-VL-2B or granite-docling on x86 servers was found. FinCom should benchmark on its own invoices.
- No Mumbai instance pricing was gathered (out of scope; covered by the earlier paid-OCR research).

## Licence risk summary (owner never wants to publish code)

### Takeaway
Safe (permissive): PaddleOCR + PaddleOCR-VL weights, RapidOCR, docTR, Docling + granite-docling, Unstructured OSS, pdfplumber, camelot, tabula-py, invoice2data, pypdfium2, pypdf, Qwen3-VL-2B, DeepSeek-OCR, olmOCR-2, Tesseract, EasyOCR.

Avoid or handle with care:
- **PyMuPDF** (AGPL-3.0 or commercial).
- **MinerU2.5 weights** (AGPL-3.0 tag on HF).
- **MinerU code** (custom licence that requires prominent "MinerU used" attribution for online services, with licence termination if breached).
- **Surya/Marker/Chandra weights** (OpenRAIL-M: free only under $5M funding/revenue, and no competing with Datalab).
- **Qwen2.5-VL-3B / LayoutLMv3** (likely non-commercial; verify).
- **OCRmyPDF** (MPL-2.0: fine if unmodified).

### Cited Findings
- PyMuPDF PyPI licence field: "Dual Licensed - GNU AFFERO GPL 3.0 or Artifex Commercial". — [PyPI pymupdf](https://pypi.org/pypi/pymupdf/json)
- MinerU licence conditions:
  - Commercial use is allowed without a separate licence below 100M MAU and USD 20M monthly revenue.
  - Anyone providing online services must "clearly and prominently disclose" MinerU use in the UI or public docs.
  - Rights terminate automatically if a condition is breached.
  - There is no copyleft.

  — [MinerU LICENSE.md](https://github.com/opendatalab/MinerU/blob/master/LICENSE.md)
- The MinerU2.5-2509-1.2B HF model is tagged `license:agpl-3.0`. — [HF API](https://huggingface.co/api/models/opendatalab/MinerU2.5-2509-1.2B)
- The Surya and Marker weights use a modified OpenRAIL-M licence: "free for research, personal use, and startups under $5M funding/revenue", with no use that competes with the Datalab API. — [Surya GitHub](https://github.com/datalab-to/surya), [Marker GitHub](https://github.com/datalab-to/marker). The `surya_layout` HF repo (older, Dec 2024) is tagged CC-BY-NC-SA-4.0. — [HF API](https://huggingface.co/api/models/datalab-to/surya_layout)
- Docling code is MIT, and its models "follow their own licenses". — [Docling GitHub](https://github.com/docling-project/docling)
- pypdfium2 is BSD-3-Clause/Apache-2.0, pypdf is BSD-3-Clause, and OCRmyPDF is MPL-2.0. — [PyPI](https://pypi.org/pypi/pypdfium2/json)

### Inferences
- AGPL's network clause means a SaaS using PyMuPDF or the MinerU2.5 weights could be obliged to release source. FinCom should use pypdfium2/pypdf instead. Check transitive dependencies too: some tools optionally pull in PyMuPDF, so run a licence scan (e.g. `pip-licenses`) in CI.
- FinCom is likely under $5M revenue today, so Marker/Surya weights are technically usable now. But the licence bans competing with the Datalab API (FinCom's document-parsing feature could arguably compete), and costs change at scale. Avoid them as a core dependency.

### Gaps
- The exact current licence texts of Qwen2.5-VL-3B, LayoutLMv3 and Nanonets-OCR2 were not fetched, because the HF API returned no licence tag.
