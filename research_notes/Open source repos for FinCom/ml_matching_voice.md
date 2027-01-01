# Open-source repos for FinCom: ML, record matching, LLM tooling and speech

Method note: repo stars, last push date, licence and language were pulled on 2027-01-01 from the ecosyste.ms repository mirror API (`https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/<owner>%2F<repo>`), because the GitHub API was not reachable from this session. Model licences were pulled from the Hugging Face model API (`https://huggingface.co/api/models/<id>`) licence tags. "Last push" is the date of the most recent push to any branch, not necessarily a release. Star counts are rounded where given as "~".

## 1. Transaction categorisation / bank narration parsing

### Takeaway
There is no mature, maintained open-source library for categorising Indian bank narrations (UPI/NEFT/IMPS/RTGS). Everything on GitHub is a small hobby project with 0–5 stars. FinCom's own per-client models are already ahead of what's out there. What's worth reusing is general libraries: a regex/rule layer for narrations, plus SetFit or sentence-transformers for few-shot classification.

### Cited Findings
- NPCI itself noted that member banks had no standard process for UPI narration, which is why parsers need per-bank rules — [NPCI UPI Circular No. 43 (2018)](https://www.npci.org.in/PDF/npci/upi/circular/2018/UPI%20-%20Circular%20No.43.pdf)
- namanj2003/TransactAI: DistilBERT plus rules over 16+ categories. 1 star, last push 2025-10-25, MIT, notebook only — [GitHub](https://github.com/namanj2003/TransactAI); metadata via [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/namanj2003%2FTransactAI)
- r4vi1/FinTrak: personal finance dashboard for India with auto-tagging rules and Account Aggregator integration. 0 stars, last push 2026-03-11, MIT, JavaScript — [GitHub](https://github.com/r4vi1/FinTrak)
- Other small projects: vinkamath/upi-ingestor (Gmail UPI debits, HDFC only), SurajMeena/upi-transaction-parser, gadia-aayush/Categorizing-Bank-Transactions (R), j-convey/BankTextCategorizer — [upi-ingestor](https://vinkamath.github.io/upi-ingestor), [upi-transaction-parser](https://github.com/SurajMeena/upi-transaction-parser), [BankTextCategorizer](https://github.com/j-convey/BankTextCategorizer)
- huggingface/setfit (few-shot classification on sentence-transformers): 2,894 stars, last push 2026-11-17, Apache-2.0 — [GitHub](https://github.com/huggingface/setfit)
- cleanlab/cleanlab (finds label errors in training data, e.g. ledgers that were mis-posted in history): 11,804 stars, last push 2026-01-13 (slowing down), Apache-2.0 — [GitHub](https://github.com/cleanlab/cleanlab)
- Academic reference: "Categorising SME Bank Transactions with Machine Learning and Synthetic Data Generation" (2025) — [arXiv 2508.05425](https://arxiv.org/html/2508.05425v1)

### Inferences
- Don't adopt any narration-categoriser repo. At most, read FinTrak or upi-transaction-parser for regex ideas on extracting UPI VPAs and merchant slugs.
- SetFit is a cheap way to improve the per-client "meaning" model for clients with very few labelled lines (about 8–16 examples per ledger), and it runs on CPU.
- cleanlab could flag ledger labels in a client's training history that are probably wrong before the nightly training run. The trade-off is that its last push was January 2026, so activity is slowing.

### Gaps
- I found no public benchmark dataset of Indian bank narrations.
- I did not check whether the aiaccountant.com and terra-insight narration articles describe any open code. They look like vendor blogs.

## 2. Entity resolution and fuzzy matching (party names, GSTIN, invoices, 2B reconciliation)

### Takeaway
RapidFuzz (MIT) and Splink (MIT) are the clear picks. RapidFuzz handles fast string scoring inside the 2B↔purchase-book matcher and the party dedupe. Splink does probabilistic party deduplication with explainable match weights, running on DuckDB on one CPU box. dedupe (MIT) has not been pushed since July 2025. recordlinkage has not been pushed since February 2024. Zingg is AGPL-3.0, so avoid it. The only substantial open GST-reconciliation code is ERPNext's india-compliance, which is GPL-3.0: read it for ideas, don't copy it.

### Cited Findings
| Repo | Stars | Last push | Licence | Lang | Note |
|---|---|---|---|---|---|
| [rapidfuzz/RapidFuzz](https://github.com/rapidfuzz/RapidFuzz) | 4,277 | 2027-01-01 | MIT | Python/C++ | Fast string similarity (ratio, token_set, Jaro-Winkler, Levenshtein) |
| [moj-analytical-services/splink](https://github.com/moj-analytical-services/splink) | 2,792 | 2026-12-24 | MIT | Python | Probabilistic (Fellegi-Sunter) linkage; DuckDB/Spark backends |
| [dedupeio/dedupe](https://github.com/dedupeio/dedupe) | 4,540 | 2025-07-29 | MIT | Python | Active-learning dedupe; maintenance slowing |
| [J535D165/recordlinkage](https://github.com/J535D165/recordlinkage) | 1,065 | 2024-02-21 | BSD-3 | Python | Effectively unmaintained |
| [zinggAI/zingg](https://github.com/zinggAI/zingg) | 1,286 | 2026-12-23 | **AGPL-3.0** | Java/Spark | Licence risk |
| [resilient-tech/india-compliance](https://github.com/resilient-tech/india-compliance) | 323 | 2027-01-01 | **GPL-3.0** | Python | ERPNext GST/TDS app, includes GSTR-2B purchase reconciliation |
| [vkWeb/gstr-reconciliation](https://github.com/vkWeb/gstr-reconciliation) | 4 | 2022-03-07 | none stated | Python/Django | Abandoned toy |

(All metadata: ecosyste.ms API, fetched 2027-01-01.)
- The vkWeb/gstr-reconciliation README describes a Django web app that reconciles GSTR-2B and purchase-register B2B invoices — [GitHub](https://github.com/vkWeb/gstr-reconciliation)
- ERPNext documents a "Purchase Reconciliation" tool for GSTR-2B mismatches, provided by the India Compliance app — [Frappe docs](https://docs.frappe.io/erpnext/purchase-reconciliation-gstr-2b-mismatch)
- A DEV Community tutorial shows GSTR-2A reconciliation with pandas plus fuzzy matching — [DEV](https://dev.to/robinsinghvi/how-to-automate-gstr-2a-reconciliation-with-python-a-practical-guide-for-indian-accountants-mpo)

### Inferences
- Recommended approach for 2B↔books: block by exact GSTIN (and financial period), normalise the invoice number (strip prefixes, "/", "-" and leading zeros, fold case), then score with RapidFuzz on invoice number, amount tolerance and date window. Adoption effort is low (pip install, no service). GSTIN carries a checksum character, so validate it before matching to catch typos. That check is deterministic code, not a library.
- Party dedupe across a client's masters: Splink on DuckDB, with comparisons on normalised name (RapidFuzz/Jaro-Winkler), PAN (GSTIN characters 3–12), state code and phone. Its match weights are explainable to a CA, which fits an "only auto-merge when very sure" policy. Adoption effort is medium: a few days to design the blocking rules and comparisons.
- Do not vendor code from india-compliance (GPL-3.0) or Zingg (AGPL-3.0). Under GPL, running the code privately on FinCom's server is generally fine and distribution is what triggers source obligations. AGPL also triggers on network use, which matters for a SaaS. The owner never wants to publish code, so treat both as off-limits for copying.

### Gaps
- I found no public benchmark comparing Splink and dedupe accuracy on Indian business names.
- I did not verify whether Splink handles Hindi or transliterated names well. Its comparisons are plain string metrics, so normalising Devanagari to Latin first (see AI4Bharat IndicXlit in section 5) would probably be needed.

## 3. CPU embeddings, vector search, calibration, drift, light AutoML

### Takeaway
The CPU-friendly, commercially safe stack is: pgvector (PostgreSQL licence) in the existing Postgres; multilingual-e5-small (MIT, 118M parameters) or paraphrase-multilingual-MiniLM-L12-v2 (Apache-2.0) run through sentence-transformers or FastEmbed (Apache-2.0); MAPIE or crepes (BSD-3) for conformal "≥98% sure" gating; LightGBM/CatBoost (MIT/Apache) with FLAML (MIT) for tuning; Evidently (Apache-2.0) for drift. Avoid jina-embeddings-v3 (CC-BY-NC-4.0) and ParadeDB (AGPL-3.0). EmbeddingGemma uses Gemma's own terms and is gated.

### Cited Findings
Vector search and embeddings:
| Repo | Stars | Last push | Licence | Lang |
|---|---|---|---|---|
| [pgvector/pgvector](https://github.com/pgvector/pgvector) | 24,165 | 2026-12-30 | PostgreSQL licence (shown as "other") | C |
| [timescale/pgvectorscale](https://github.com/timescale/pgvectorscale) | 3,183 | 2026-12-14 | PostgreSQL licence | Rust — DiskANN index, complements pgvector |
| [paradedb/paradedb](https://github.com/paradedb/paradedb) | 9,646 | 2026-12-30 | **AGPL-3.0** | Rust |
| [huggingface/sentence-transformers](https://github.com/huggingface/sentence-transformers) (moved from UKPLab) | 19,450 | 2026-12-31 | Apache-2.0 | Python |
| [qdrant/fastembed](https://github.com/qdrant/fastembed) | 3,408 | 2026-12-30 | Apache-2.0 | Python — ONNX Runtime, CPU-first |
| [huggingface/text-embeddings-inference](https://github.com/huggingface/text-embeddings-inference) | 5,189 | 2026-12-08 | Apache-2.0 | Rust |
| [michaelfeil/infinity](https://github.com/michaelfeil/infinity) | 3,006 | 2026-12-23 | MIT | embedding server |

Embedding model licences (Hugging Face API tags):
- BAAI/bge-m3: MIT, about 22.8M downloads — [HF](https://huggingface.co/BAAI/bge-m3)
- intfloat/multilingual-e5-small: MIT — [HF](https://huggingface.co/intfloat/multilingual-e5-small)
- sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2: Apache-2.0 — [HF](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2)
- Alibaba-NLP/gte-multilingual-base: Apache-2.0 — [HF](https://huggingface.co/Alibaba-NLP/gte-multilingual-base)
- google/embeddinggemma-300m: `license:gemma`, gated (manual approval) — [HF](https://huggingface.co/google/embeddinggemma-300m)
- jinaai/jina-embeddings-v3: **CC-BY-NC-4.0 (non-commercial)** — [HF](https://huggingface.co/jinaai/jina-embeddings-v3)

Hindi quality evidence:
- On MTEB(Indic), bge-m3 (568M) scores 0.686 vs 0.648 for multilingual-e5-small (118M). On Dakshina romanised→native retrieval, R@1 is 0.534 vs 0.396. A distilled indic-e5-small has 47M parameters. This comes from a model card, so treat it as self-reported — [HF indic-e5-small](https://huggingface.co/cidcodes/indic-e5-small)
- On Hindi-BEIR, BGE-M3 averages 47.29 NDCG@10 vs 39.93 for mE5 — [Hindi-BEIR paper](https://arxiv.org/pdf/2408.09437)
- EmbeddingGemma-300M ranks high on MTEB(Multilingual v2) among sub-500M models, but I found no Hindi-specific figures — [arXiv 2509.20354](https://arxiv.org/html/2509.20354v3)

Calibration and conformal prediction:
- [scikit-learn-contrib/MAPIE](https://github.com/scikit-learn-contrib/MAPIE): 1,739 stars, last push 2026-12-30, BSD-3, scikit-learn compatible (classification prediction sets, regression intervals)
- [henrikbostrom/crepes](https://github.com/henrikbostrom/crepes): 589 stars, last push 2026-07-08, BSD-3, conformal classifiers/regressors and Venn-Abers calibration

Drift monitoring:
- [evidentlyai/evidently](https://github.com/evidentlyai/evidently): 8,192 stars, last push 2026-09-29, Apache-2.0 (ML and LLM observability, data drift reports)
- [NannyML/nannyml](https://github.com/NannyML/nannyml): 2,166 stars, **last push 2025-07-12** (looks stalled), Apache-2.0

Light AutoML and GBDTs:
- [lightgbm-org/LightGBM](https://github.com/lightgbm-org/LightGBM) (moved from microsoft/LightGBM): 19,151 stars, last push 2027-01-01, MIT
- [catboost/catboost](https://github.com/catboost/catboost): 9,285 stars, last push 2026-12-31, Apache-2.0
- [dmlc/xgboost](https://github.com/dmlc/xgboost): 29,263 stars, last push 2026-12-31, Apache-2.0
- [microsoft/FLAML](https://github.com/microsoft/FLAML): 4,447 stars, last push 2027-01-01, MIT

### Inferences
- The "≥98% sure" rule fits split conformal classification well. Each night, hold out recent confirmed postings per client, then use MAPIE or crepes (with Mondrian/class-conditional splits per ledger) to calibrate the blend's scores. Auto-fill only when the prediction set is a single ledger at α=0.02. Otherwise show suggestions. Adoption effort is low to medium: a few hundred lines in the nightly job. This needs enough labelled rows per client, so small clients should fall back to "suggest only".
- pgvector in the existing Postgres avoids a new datastore, which keeps data in Mumbai with no new vendor. pgvectorscale is only worth it past millions of vectors per index. Per-client narration vectors are probably far below that (my estimate, not verified).
- Model choice on CPU: multilingual-e5-small (MIT, 118M) through FastEmbed/ONNX is the sensible default. bge-m3 is more accurate for Hindi and romanised Hindi but about 5× larger. It suits the nightly batch embedding, not latency-sensitive paths.
- Prefer Evidently over NannyML for drift, because NannyML appears stalled. Per-client drift of the narration-token distribution and of the acceptance rate of suggestions is the useful signal.
- CatBoost handles categorical features (bank, counterparty, transaction mode) natively, which suits narration-derived features. FLAML can tune LightGBM within a per-client time budget in the nightly run.

### Gaps
- I found no published CPU latency benchmarks for these embedding models on typical Indian cloud VMs.
- pgvector's licence shows as "other" in the metadata, and it is described here from general knowledge as the PostgreSQL licence. I did not open the LICENSE file.
- Model licences for FastEmbed's bundled default models were not individually checked.

## 4. LLM ops: evaluation, tracing, guardrails, structured output (self-hostable)

### Takeaway
For self-hosting in India: Langfuse (MIT core; `/ee` folders need a key) for tracing, prompt management and evals; promptfoo (MIT) for CI regression tests of "Ask FinCom" prompts; Pydantic AI or Instructor (MIT) for structured output. Arize Phoenix is Elastic License 2.0 (source-available; fine to self-host internally, but not to offer as a service). Opik (Apache-2.0) and DeepEval (Apache-2.0) are alternatives. LiteLLM's licence is mixed (MIT plus an enterprise directory).

### Cited Findings
| Repo | Stars | Last push | Licence | Lang |
|---|---|---|---|---|
| [langfuse/langfuse](https://github.com/langfuse/langfuse) | 39,058 | 2026-12-25 | MIT except `/ee` directories | TypeScript |
| [Arize-ai/phoenix](https://github.com/Arize-ai/phoenix) | 12,901 | 2026-12-31 | Elastic License 2.0 | Python |
| [promptfoo/promptfoo](https://github.com/promptfoo/promptfoo) | 28,934 | 2026-12-27 | MIT | TypeScript |
| [comet-ml/opik](https://github.com/comet-ml/opik) | 23,749 | 2026-12-31 | Apache-2.0 | Java/Python |
| [confident-ai/deepeval](https://github.com/confident-ai/deepeval) | 20,567 | 2026-12-29 | Apache-2.0 | Python |
| [vibrantlabsai/ragas](https://github.com/vibrantlabsai/ragas) (formerly explodinggradients/ragas) | 16,737 | 2026-11-14 | Apache-2.0 | Python |
| [guardrails-ai/guardrails](https://github.com/guardrails-ai/guardrails) | 7,724 | 2026-12-22 | Apache-2.0 | Python |
| [NVIDIA-NeMo/Guardrails](https://github.com/NVIDIA-NeMo/Guardrails) | 7,907 | 2026-12-30 | "other" (not checked) | Python |
| [567-labs/instructor](https://github.com/567-labs/instructor) | 14,237 | 2026-12-29 | MIT | Python |
| [dottxt-ai/outlines](https://github.com/dottxt-ai/outlines) | 16,077 | 2026-12-01 | Apache-2.0 | Python |
| [pydantic/pydantic-ai](https://github.com/pydantic/pydantic-ai) | 22,029 | 2026-12-31 | MIT | Python |
| [BoundaryML/baml](https://github.com/BoundaryML/baml) | 9,736 | 2026-12-31 | Apache-2.0 | Rust |
| [BerriAI/litellm](https://github.com/BerriAI/litellm) | 66,477 | 2026-12-31 | "other" (MIT plus enterprise directory) | Python |
| [mozilla-ai/any-llm](https://github.com/mozilla-ai/any-llm) | 2,296 | 2026-12-29 | Apache-2.0 | Python |
| [ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) | 141,432 | 2026-12-31 | MIT | C++ |
| [ollama/ollama](https://github.com/ollama/ollama) | 192,046 | 2026-12-31 | MIT | Go |

- Langfuse: everything outside the `/ee` folders is MIT. EE features (project RBAC, audit logs, data retention, server-side masking) need a licence key, and the core runs without one — [Langfuse open-source page](https://langfuse.com/docs/open-source); [Langfuse handbook](https://langfuse.com/handbook/chapters/open-source.md)
- Phoenix is released under Elastic License 2.0. Self-hosting is free, with no feature gates — [Arize Phoenix licence doc](https://www.arize.com/docs/phoenix/self-hosting/license.md). ELv2 is source-available (not OSI) and blocks offering Phoenix as a managed service — [comparison article](https://www.morphllm.com/comparisons/arize-phoenix-vs-langfuse) (a secondary source)

### Inferences
- Langfuse self-hosted in Mumbai (Postgres plus ClickHouse, Redis and S3-compatible storage per its self-host design) keeps "Ask FinCom" traces in India. Adoption effort is medium: it's a multi-container deployment. Server-side masking is an EE feature, so mask PII (PAN, GSTIN, account numbers) in the app before logging.
- promptfoo adds a golden set of CA questions as a CI check. Effort is low: a YAML config and an npm/npx CLI. It runs locally, so data stays on the machine.
- For structured output from Ask FinCom (e.g. a proposed journal entry as JSON), Pydantic AI or Instructor with Pydantic schemas is the least-effort option. Outlines gives grammar-constrained decoding, but only with self-hosted models.
- Guardrails: use plain Pydantic validation plus an allow-list of tools and read-only SQL instead of adopting NeMo Guardrails (licence listed as "other", unverified).

### Gaps
- I did not verify the NeMo Guardrails licence text or the exact LiteLLM enterprise-directory terms.
- I did not check the Langfuse self-host minimum hardware requirements.

## 5. Speech to text for Hindi/Hinglish, and AI4Bharat repos

### Takeaway
The new Telegram **TinyASR** (Apache-2.0 code and weights since about 29 Dec 2026; Rust, INT4, about 30 MiB Hindi/Urdu/Marathi pack, SIMD CPU kernels) is the most CPU-friendly option, with reported Hindi FLEURS WER 10.4%. **AI4Bharat IndicConformer-600M-multilingual** (MIT, gated on HF) is the accuracy leader on Indian benchmarks in independent papers. **faster-whisper / whisper.cpp** (MIT) are mature fallbacks, but Whisper-large-v3 is clearly worse on Hindi. I found no Hinglish (code-mixed) benchmark numbers for any of them, so run a small in-house test on real CA voice notes before committing.

### Cited Findings
Speech repos (metadata: ecosyste.ms, 2027-01-01):
| Repo | Stars | Last push | Licence | Lang |
|---|---|---|---|---|
| [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) (Telegram TinyASR) | 14,467 | 2026-12-31 | Apache-2.0 | Rust (shown as HTML) |
| [SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper) | 27,990 | 2026-12-21 | MIT | Python (CTranslate2) |
| [ggml-org/whisper.cpp](https://github.com/ggml-org/whisper.cpp) | 56,626 | 2026-12-11 | MIT | C++ |
| [openai/whisper](https://github.com/openai/whisper) | 117,129 | 2026-08-31 | MIT | Python |
| [m-bain/whisperX](https://github.com/m-bain/whisperX) | 27,318 | 2026-12-24 | BSD-2 | Python |
| [moonshine-ai/moonshine](https://github.com/moonshine-ai/moonshine) | 11,788 | 2026-11-10 | "other" (MIT code; some models non-commercial) | C++ |
| [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | 17,062 | 2026-12-31 | Apache-2.0 | C++ |
| [AI4Bharat/IndicConformerASR](https://github.com/AI4Bharat/IndicConformerASR) | 114 | 2025-06-20 | MIT | — |
| [AI4Bharat/vistaar](https://github.com/AI4Bharat/vistaar) | 102 | 2025-06-08 | MIT | Python |
| [AI4Bharat/IndicWav2Vec](https://github.com/AI4Bharat/IndicWav2Vec) | 123 | 2025-08-28 | MIT | Notebook |

TinyASR (primary source: HF model card):
- Licence: "tinyasr, including the quantized models in `models/` and float32 checkpoints in `checkpoints/`, is licensed under the Apache License 2.0". Trained mainly on YODAS v3 (CC BY 3.0). HF licence tag is `apache-2.0` — [HF model card](https://huggingface.co/TelegramMessenger/TinyASR)
- The licence originally was GPL-3.0-or-later. It was reportedly changed to Apache-2.0 in a commit on 29 Dec 2026 that removed LICENSE-EXCEPTION.md — [AIM (GPL, 28 Dec 2026)](https://analyticsindiamag.com/ai-news/telegram-just-open-sourced-a-family-of-tiny-speech-models); [Unite.ai (relicence)](https://www.unite.ai/hi/telegram-relicenses-tinyasr-and-its-models-under-apache-2-0/); [TestingCatalog](https://www.testingcatalog.com/telegrams-tinyasr-is-now-trending-on-hugging-face/)
- Hindi pack (shared with Urdu and Marathi) is 30.4 MiB. Hindi FLEURS WER/CER is 10.4/3.9 vs Google ML Kit 26.5/10.3 and Apple Speech 26.1/10.0. Common Voice 17 Hindi is 10.8/4.1. Marathi FLEURS 18.2, Bengali 14.4, Gujarati 17.6, Urdu 13.1. These are Telegram's own benchmark, with no Whisper comparison — [HF model card](https://huggingface.co/TelegramMessenger/TinyASR)
- Runtime: multi-threaded Rust with SIMD kernels for x86_64 (AVX-512 VNNI, AVX-VNNI, AVX2) and ARM, plus a C API and WASM. Output includes punctuation, capitalisation, word timestamps and built-in Silero VAD. Ships 38 INT4 language packs and a 78-language spoken language-ID model (TinyLID) — [HF model card](https://huggingface.co/TelegramMessenger/TinyASR)
- Independent caveat: secondary coverage notes Telegram's own table shows Apple ahead on English, and that a Microsoft model beats it on most languages — [AlphaSignal](https://alphasignal.ai/model/telegram-s-tinyasr-beats-apple-and-google-at-on-device-speech-in-75-languages) (secondary)

AI4Bharat IndicConformer and Vistaar:
- ai4bharat/indic-conformer-600m-multilingual: HF licence tag MIT, gated "auto", last modified 2026-10-08 — [HF](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual); MIT also listed on [AIKosh](https://aikosh.indiaai.gov.in/home/models/details/aibharat_indicconformer_600m_multi.html)
- On IndicVoices, IndicConformer-600M got the lowest WER and CER on every language tested, beating Whisper-large-v3 (1.55B). The authors note possible training/test overlap for Whisper — [AACL 2026 SRW paper](https://aclanthology.org/2026.aacl-srw.38.pdf)
- On the Vaani Hindi benchmark, Indic-Conformer-600M WER ranges 13.8–21.9 across SNR columns vs Whisper-large-v3 at 23.8–46.7 — [Vaani Benchmark v1.0](https://arxiv.org/pdf/2606.21408)
- Vistaar (2023): IndicWhisper (fine-tuned Whisper-medium) had the lowest Hindi WER on 6 of 7 benchmarks, averaging 13.6% — [Vistaar paper](https://arxiv.org/pdf/2305.15386); [vistaar repo](https://github.com/AI4Bharat/vistaar)
- A third-party Hindi fine-tune on the 600M architecture reports 12.09% average Vistaar WER with a 5-gram KenLM (self-reported) — [HF](https://huggingface.co/Abhay-Verma031/indic-conformer-600m)

Moonshine:
- Code is MIT. STT models are MIT by default, including all streaming models. Only legacy non-streaming non-English models (Arabic, Japanese, Korean, Mandarin, Spanish, Ukrainian, Vietnamese) use the non-commercial Moonshine Community License. Hindi isn't mentioned on the licence page — [Moonshine docs](https://moonshine-voice.readthedocs.io/en/latest/license/)

Other AI4Bharat repos useful for Hindi narrations:
| Repo / model | Stars | Last push | Licence | Use |
|---|---|---|---|---|
| [AI4Bharat/IndicTrans2](https://github.com/AI4Bharat/IndicTrans2) | 511 | 2025-10-03 | MIT (HF `indictrans2-en-indic-1B` also MIT, gated auto) | Translation across 22 scheduled languages |
| [AI4Bharat/IndicXlit](https://github.com/AI4Bharat/IndicXlit) | 150 | 2023-10-13 | MIT | Roman↔native transliteration for 21 languages |
| [AI4Bharat/IndicBERT](https://github.com/AI4Bharat/IndicBERT) | 126 | 2025-04-06 | MIT (HF `IndicBERTv2-MLM-only` MIT) | Indic encoder |
| [AI4Bharat/IndicLID](https://github.com/AI4Bharat/IndicLID) | 40 | 2025-12-02 | none stated in metadata | Language ID incl. romanised |
| [anoopkunchukuttan/indic_nlp_library](https://github.com/anoopkunchukuttan/indic_nlp_library) | 655 | 2024-06-07 | MIT | Normalisation, script conversion |
| [libindic/indic-trans](https://github.com/libindic/indic-trans) | 278 | 2022-10-28 | **AGPL-3.0** | Avoid |
| [AI4Bharat/IndicF5](https://github.com/AI4Bharat/IndicF5) (TTS) | 181 | 2025-09-24 | none stated | Not needed |
(Links: [HF IndicTrans2](https://huggingface.co/ai4bharat/indictrans2-en-indic-1B), [HF IndicBERTv2](https://huggingface.co/ai4bharat/IndicBERTv2-MLM-only))

### Inferences
- For voice notes into Ask FinCom: start with TinyASR on the Mumbai CPU server. It is about 30 MB, Apache-2.0, AVX2/AVX-512 ready, and has punctuation and a VAD built in, so adoption effort is low to medium (a Rust/C API behind a small Python or FFI wrapper). Add IndicConformer-600M (NeMo-based, heavier, MIT) as the higher-accuracy path if in-house tests show TinyASR failing on Hinglish accounting vocabulary ("TDS", "GST", party names).
- The TinyASR licence changed within the last week of December 2026. Pin the exact commit/HF revision that carries the Apache-2.0 LICENSE, and keep a copy in the artefact store.
- IndicConformer's HF repo is gated (auto-approve), which needs an HF login once. Weights are MIT, which is commercial-friendly.
- faster-whisper/whisper.cpp stay the generic fallback (MIT, very mature), but the evidence above shows Whisper-large-v3 roughly 1.5–2× worse WER on Hindi than IndicConformer.
- Moonshine: there is no evidence of a Hindi model, so it is not relevant now.
- For Hindi or romanised narrations (e.g. "kiraya", "bijli bill", Devanagari party names): IndicXlit can transliterate to one script before RapidFuzz/Splink and embedding. bge-m3 already handles romanised Hindi reasonably well (Dakshina R@1 0.534), so translation with IndicTrans2 (1B, heavy on CPU) is probably unnecessary for ledger suggestion.
- IndicXlit's last push was 2023, so treat it as a frozen model: fine to use, don't expect fixes.

### Gaps
- I found no published WER for Hinglish (code-mixed Hindi-English) for TinyASR, IndicConformer or Whisper. This is the biggest open question for FinCom voice.
- I found no CPU real-time-factor numbers for IndicConformer-600M.
- The "TinyASR beats Microsoft/Apple" claims are vendor or secondary. The Hindi WER numbers are Telegram's own, on FLEURS (read speech), not conversational phone audio.
- I did not check whether AI4Bharat publishes a dedicated "IndicWhisper" weights repo today. The Vistaar repo is the reference.

## 6. Licence red flags (consolidated)

### Takeaway
Avoid copying or linking: Zingg (AGPL-3.0), ParadeDB (AGPL-3.0), libindic/indic-trans (AGPL-3.0), ERPNext india-compliance (GPL-3.0). Non-commercial weights: jina-embeddings-v3 (CC-BY-NC-4.0) and Moonshine's legacy non-English non-streaming models. Source-available (not OSI): Arize Phoenix (ELv2). Check terms before use: EmbeddingGemma (Gemma terms, gated), Langfuse `/ee`, LiteLLM enterprise directory, NeMo Guardrails ("other"). TinyASR is now Apache-2.0, but it was GPL-3.0 until about 29 Dec 2026.

### Cited Findings
- AGPL/GPL and licence data as listed in sections 2–5 (ecosyste.ms metadata and HF licence tags)
- Telegram's TinyASR GPL→Apache change — [Unite.ai](https://www.unite.ai/hi/telegram-relicenses-tinyasr-and-its-models-under-apache-2-0/); current card says Apache-2.0 — [HF](https://huggingface.co/TelegramMessenger/TinyASR)
- jina-embeddings-v3 is CC-BY-NC-4.0 — [HF](https://huggingface.co/jinaai/jina-embeddings-v3)
- Phoenix is ELv2 — [Arize](https://www.arize.com/docs/phoenix/self-hosting/license.md)

### Inferences
- Everything on the recommended shortlist is MIT, Apache-2.0, BSD or the PostgreSQL licence. None of these impose any obligation to publish FinCom code: RapidFuzz, Splink, pgvector, sentence-transformers/FastEmbed, multilingual-e5-small/bge-m3, MAPIE/crepes, LightGBM/CatBoost/FLAML, Evidently, Langfuse core, promptfoo, Pydantic AI/Instructor, TinyASR, IndicConformer, faster-whisper.
- Apache-2.0 and MIT still require keeping licence and notice files when redistributing. FinCom's SaaS model mostly avoids distribution, but the Android/desktop apps would count as distribution if they bundle models.

### Gaps
- None of this is legal advice. LICENSE files for pgvector, NeMo Guardrails and LiteLLM were not opened directly.
