# ML tools and services for FinCom learning features (ledger suggestion, GSTR-2B matching, TDS/GST classification, anomaly detection)

Research date: 2026-12-18. Exchange-rate note: USD prices are given as published. Where an INR figure appears in the Inferences, it uses an assumed rate of about Rs 85–90 per USD. That rate is not from a source, so check it before quoting.
Method: about 15 web searches and fetches. Several prices come from third-party aggregators, and these are flagged. Items without a fetched source are in the Gaps sections.

## 1. Open-source options for categorisation and entity matching (scikit-learn, LightGBM/XGBoost, fastText, sentence-transformers, Splink, dedupe, rapidfuzz)

### Takeaway
For a 1–3 person team, a zero-licence-cost stack works well. Use per-client "memory" (exact and fuzzy match on past narration-to-ledger choices) plus embeddings stored in pgvector, with a small gradient-boosted or linear classifier on top. For GSTR-2B to purchase-invoice matching, deterministic rules plus rapidfuzz scoring cover most cases. Splink (Fellegi-Sunter) is the best-documented probabilistic option for the remaining ambiguous matches.

### Cited Findings
- Splink is a Python library for probabilistic deduplication and linkage based on the Fellegi-Sunter model. It runs in Python on DuckDB by default and scales to more than 100 million records on Spark or AWS Athena — [PyPI: splink](https://pypi.org/project/splink); [Splink docs](https://moj-analytical-services.github.io/splink)
- The UK Ministry of Justice built Splink and has used it on linkage problems of up to about 15 million records, with a runtime under one hour — [GOV.UK: Splink, MoJ's open-source library](https://www.gov.uk/government/publications/joined-up-data-in-government-the-future-of-data-linking-methods/splink-mojs-open-source-library-for-probabilistic-record-linkage-at-scale)
- A benchmark found Splink performance is driven mainly by the number of pairwise comparisons, not the number of input rows. Blocking rules are therefore the main cost lever. One author's test found Spark about 60% slower than DuckDB for u-parameter estimation (indicative only) — [Robin Linacre: fast deduplication](https://robinl.github.io/fast_deduplication/)
- From Splink 3.9.11, DuckDB generally parallelises well. Large jobs can spill to disk — [Splink: optimising DuckDB](https://moj-analytical-services.github.io/splink/topic_guides/performance/optimising_duckdb.html)
- A 2026 German census simulation paper chose Splink and notes that Fellegi-Sunter "still generally shows to be the best record linkage method in comparisons" — [arXiv 2611.33949](https://arxiv.org/pdf/2611.33949)
- A 2025 public-health study documents practical record linkage in DuckDB — [PMC12667511](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12667511/)
- Intuit's 2025 research (Rel-Cat, ECML-PKDD) frames transaction categorisation as link prediction on a graph built from the relational database. It combines NLP and graph ML, claims to beat QuickBooks' production model, and claims to handle cold start "with minimal data". The abstract gives no metrics — [arXiv 2506.09234](https://arxiv.org/abs/2506.09234)
- Supabase's gte-small embedding model, which runs inside Supabase Edge Functions, was trained on English text only — [Supabase: AI inference in Edge Functions](https://supabase.com/blog/ai-inference-now-available-in-supabase-edge-functions)

### Inferences
- Bank narrations in India are short, code-heavy strings such as "UPI/DR/4123/RAMESH TRA/HDFC/..." or "NEFT-...". For text like this, character n-gram TF-IDF with logistic regression or LightGBM (scikit-learn), or fastText, usually works as well as semantic embeddings and costs nothing to run. Embeddings add the most value for cold start, such as a new client or a new payee. This is a judgment from experience, not from a published benchmark.
- A sensible build order is (a) per-client exact and normalised-narration memory, which is a SQL lookup, (b) rapidfuzz similarity against the client's history, (c) pgvector nearest neighbours across the firm's anonymised history, and (d) a trained classifier once there are a few thousand labelled corrections. This mirrors how Xero and QuickBooks limit predictions to the client's own chart of accounts (see section 5).
- For GSTR-2B to purchase-invoice matching, the deterministic keys (GSTIN, invoice number normalised for prefixes, slashes and leading zeros, date window, taxable value and tax within a tolerance) settle most rows. Use rapidfuzz on the invoice number and party name for near-misses. Splink is only worth adding for many-to-many or messy cases. The dedupe library (active learning) is a further alternative, but I did not research its current maintenance status.
- For TDS section and GST rate classification, the label space is small and rule-like (194C, 194J, 194H, 194I, 194Q, and the 0/5/12/18/28% rates, subject to 2025 GST rate rationalisation, which is outside this note's scope). Rules plus a classifier, with the rule always winning when it fires, is the safer design.
- For anomaly detection before posting to Tally, an IsolationForest from scikit-learn, or simple per-ledger statistical checks (z-score on amount, a new payee on an old ledger, duplicate amount and date), is enough to start. No paid tool is needed.

### Gaps
- I found no public benchmark comparing fastText, TF-IDF+LR, LightGBM and sentence-transformers on Indian bank-narration categorisation. FinCom should run its own offline evaluation on historical corrections.
- I did not verify the current release or maintenance status of `dedupe` (dedupe.io), rapidfuzz, or fastText (Meta archived some fastText repos; unverified).

## 2. Hosted ML and embedding APIs: India data residency, zero data retention, prices

### Takeaway
India in-region processing exists in 2026 for AWS Bedrock (ap-south-1 Mumbai and ap-south-2 Hyderabad, but partly through cross-region or global inference), Google Vertex AI asia-south1 for some embedding models, Azure regional Standard deployments (where a model is offered in Central India; model availability is patchy), and OpenAI (India regional processing, but only for organisations with Zero Data Retention). Anthropic's first-party API offers only "global" or "us" inference geography. Calling Anthropic directly therefore sends data abroad; Claude reaches India mainly through Bedrock. Embedding prices are very low, around $0.02–$0.12 per million tokens.

### Cited Findings
**OpenAI**
- OpenAI offers API inference residency in India in 2026. Regional processing in India is available only to organisations with active Zero Data Retention (ZDR). The customer creates a new API project, selects India for both storage and processing, and uses the India regional endpoint. Only standard pay-as-you-go is supported there — [CRN Asia 2026](https://www.crnasia.com/india/news/2026/openai-brings-api-inference-residency-to-india-addresses-enterprise-data-localisation-needs); [YourStory](https://yourstory.com/ai-story/openai-brings-ai-processing-closer-to-indian-businesses)
- OpenAI lists India among the countries where eligible API customers can choose data storage residency — [OpenAI: data residency in Asia](https://openai.com/index/introducing-data-residency-in-asia/); [OpenAI: expanding data residency](https://openai.com/hi-IN/index/expanding-data-residency-access-to-business-customers-worldwide/)
- One report says India inference initially supports only one model family (named "GPT-6 Luna"). I could not corroborate this, so treat it as unverified — [BornCity](https://borncity.com/news/openai-in-indien-gpt-6-luna-verarbeitet-api-anfragen-lokal/)

**Anthropic (first-party API)**
- `inference_geo` accepts only `"global"` (the default; any geography) or `"us"`. Workspace geography is set at creation and currently can only be "us". Data residency can be combined with ZDR: under a ZDR arrangement, data is not stored after the response is returned. US-only inference carries a price multiplier on newer models. One version of the docs says 1.1x, but I could not confirm the exact first-party figure — [Claude docs: data residency](https://platform.claude.com/docs/en/build-with-claude/data-residency)

**AWS Bedrock / SageMaker (ap-south-1 Mumbai, ap-south-2 Hyderabad)**
- Bedrock has been available in Mumbai since May 2024 — [AWS What's New 2024](https://aws.amazon.com/about-aws/whats-new/2024/05/amazon-bedrock-asia-pacific-mumbai-region/)
- Claude Opus 5, Sonnet 5 and Haiku 4.5 are available in India through **India cross-Region inference**. AWS states that "customer data is not stored in a destination Region... It remains exclusively within the source Region". Inference compute may still run in another region of the India geography — [AWS ML blog: Claude in India CRIS](https://aws.amazon.com/blogs/machine-learning/amazon-bedrock-expands-claude-model-availability-to-india-cross-region-inference/)
- ap-south-1 and ap-south-2 customers can also reach the latest Claude models through **global** inference profiles. These may process data outside India — [AWS ML blog: global CRIS](https://aws.amazon.com/blogs/machine-learning/access-anthropic-claude-models-in-india-on-amazon-bedrock-with-global-cross-region-inference)
- OpenAI models are on Bedrock with in-country inference in India (August 2026) — [AWS What's New 2026/08](https://aws.amazon.com/about-aws/whats-new/2026/08/amazon-bedrock-openai-india-v1/); [AWS ML blog](https://aws.amazon.com/blogs/machine-learning/introducing-openai-models-on-amazon-bedrock-for-in-country-inferencing-in-india/)
- Cohere Embed v4 on Bedrock costs $0.12 per million input tokens (aggregator figure) — [Bifrost cost calculator](https://www.getmaxim.ai/bifrost/llm-cost-calculator/provider/bedrock/model/cohere.embed-v4-0); [Bedrock model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-cohere-embed-v4.html)

**Google Vertex AI (asia-south1 Mumbai)**
- Data stored at rest stays in the chosen location, and ML processing happens in the region the request was sent to. Snapshots of the residency table list asia-south1 for `text-embedding-005`, `text-embedding-004` and multimodal embeddings. One localised version also lists `gemini-embedding-001`; this is unconfirmed in the English page — [Vertex AI data residency](https://cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency)

**Azure OpenAI / Foundry (Central India)**
- Standard (Regional) deployments are processed in the deployment region. Global deployments "may be processed in any Azure region". The APAC Data Zone processes within Australia, Japan, Korea, Singapore and India, so this is not India-only. Data at rest stays in the resource's geography — [Microsoft Learn: deployment types](https://learn.microsoft.com/azure/foundry/foundry-models/concepts/deployment-types)
- Community Q&A reports that some models are not offered in Central India. This may be dated — [Microsoft Q&A](https://learn.microsoft.com/en-us/answers/questions/2141230/azure-open-ai-services-not-available-in-specific-r)

**Voyage AI (official pricing, 2026)**
- voyage-4-large costs $0.12 per million tokens, voyage-4 $0.06 per million, and voyage-4-lite $0.02 per million, each with 200 million free tokens. voyage-finance-2 costs $0.12 per million with 50 million free. rerank pricing is listed separately — [Voyage pricing](https://docs.voyageai.com/docs/pricing)
- No India region was found. Voyage is a US service (now owned by MongoDB) — [MongoDB Voyage docs](https://mongodb.com/docs/voyageai/models/)

**Cohere**
- Embed v4 costs $0.12 per million input tokens directly (aggregator figure dated 9 Dec 2026, not Cohere's own page) and supports 128k input — [Bifrost: embed-v4.0](https://www.getmaxim.ai/bifrost/llm-cost-calculator/model/embed-v4.0)

### Inferences
- **Flag (data goes abroad):** calling the direct APIs of Anthropic, Voyage or Cohere sends data outside India. OpenAI direct also does so unless the org has ZDR and an India project. Azure Global deployments and the APAC Data Zone may also process outside India.
- The minimum-spend, DPDP-friendly route is to **run embeddings inside Supabase** (gte-small in Edge Functions, no per-token fee; see section 3), with the Supabase project in ap-south-1. Use Bedrock in ap-south-1 or ap-south-2 only if an LLM is needed, for example to explain a suggestion or read a PDF.
- Cost scale: embedding 1 million narrations of about 20 tokens each is about 20 million tokens. That is about $0.40–$2.40, or roughly Rs 35–215, at the prices above, and it fits inside Voyage's free 200 million tokens. API cost is not the constraint; residency and compliance are.
- Mask PII before any external call: strip account numbers, UPI IDs and names where possible.

### Gaps
- I did not fetch current official prices for OpenAI text-embedding-3-small/large, Vertex `gemini-embedding-001`/`text-embedding-005`, Titan Text Embeddings v2 in ap-south-1, Azure embeddings in Central India, or SageMaker ap-south-1 instances. Check the official pricing pages.
- I could not confirm whether Titan Embeddings is available in ap-south-1. The model-by-region table did not render in search results.
- I could not confirm whether OpenAI's India regional processing covers embedding endpoints.

## 3. Supabase pgvector and Supabase AI features

### Takeaway
Yes. Embeddings, storage and similarity search can all run inside FinCom's existing Supabase Postgres. Use the pgvector extension and generate embeddings with the built-in gte-small model in Edge Functions, which needs no external API. Supabase's "automatic embeddings" pattern (pgmq + pg_net + pg_cron + Edge Function) keeps vectors in sync asynchronously, with retries. Supabase offers a Mumbai (ap-south-1) region for projects and Edge Function invocation.

### Cited Findings
- Automatic embeddings combine pgvector, Edge Functions, pgmq (queue), pg_net (HTTP) and pg_cron. Embeddings are generated asynchronously, with retry for failed jobs — [Supabase docs: automatic embeddings](https://supabase.com/docs/guides/ai/automatic-embeddings); [Supabase blog](https://supabase.com/blog/automatic-embeddings)
- Since Edge Runtime v1.36.0, gte-small runs natively in Edge Functions through `new Supabase.ai.Session('gte-small')`, with no external dependencies. Supabase claims this is about 10x cheaper than OpenAI embeddings (vendor claim) — [Supabase: AI inference in Edge Functions](https://supabase.com/blog/ai-inference-now-available-in-supabase-edge-functions)
- Only gte-small is supported for text embeddings in the Edge Runtime. It is English-trained and produces 384-dimension vectors — [Supabase quickstart: generate embeddings](https://supabase.com/docs/guides/ai/quickstarts/generate-text-embeddings); [Hugging Face: Supabase/gte-small](https://huggingface.co/supabase/gte-small)
- Supabase reports that gte-small gave more than a 200% query-throughput gain over all-MiniLM-L6-v2 in pgvector tests, and argues that fewer dimensions perform better — [Supabase blog: pgvector](https://supabase.com/blog/pgvector)
- The semantic-search example shows a database webhook calling an Edge Function to embed rows, plus a Postgres function called over RPC for similarity search — [Supabase: semantic search example](https://supabase.com/docs/guides/functions/examples/semantic-search)
- A user questioned whether `Supabase.ai` gte-small embeddings exactly match the PyTorch version. This matters if vectors are also generated offline — [HF discussion](https://huggingface.co/Supabase/gte-small/discussions/6)
- Supabase regions include South Asia (Mumbai) `ap-south-1`. Edge Functions accept `x-region: ap-south-1` to pin execution — [Supabase regions](https://supabase.com/docs/guides/platform/regions); [Regional invocation](https://supabase.com/docs/guides/functions/regional-invocation)

### Inferences
- Pin Edge Function ML calls to `ap-south-1` with `x-region`. By default, functions run at the region nearest the caller, which could be outside India.
- gte-small's English-only training is acceptable for transliterated or English narrations, but it will be weak on Hindi or other scripts. Character n-gram features (section 1) complement it.
- If FinCom needs a trained classifier such as LightGBM, Deno Edge Functions cannot easily run Python. Options are a weekly offline training job (GitHub Actions or a local Python script) that exports either (a) per-client lookup tables and centroids into Postgres, or (b) an ONNX model run with onnxruntime-web in Deno. The ONNX route is unverified in this research.

### Gaps
- I did not verify current Supabase compute and add-on pricing, or pgvector index (HNSW) memory sizing for FinCom's data volume.
- I did not confirm whether the Supabase project currently used by FinCom is actually in ap-south-1.

## 4. MLOps tools a 1–3 person team can run, with costs

### Takeaway
Start with free tools: a Postgres "feedback" table as the dataset of record, a cron or GitHub Actions retrain, MLflow (open source, self-host or local) or simply versioned model rows in Postgres as the registry, and Evidently (open source) or plain SQL metrics for drift. Paid SaaS (W&B, Arize AX, Evidently Cloud) is optional and mostly sends data to US-hosted services.

### Cited Findings
- **Arize:** AX Free includes 25k trace spans per month, 1 GB ingestion and 15-day retention. AX Pro costs $50 per month. Phoenix (open source) is free to self-host under the Elastic License 2.0. Self-hosting AX requires Enterprise — [Arize pricing](https://arize.com/pricing/)
- **Evidently:** a free Developer tier, Pro at $50 per month, and Expert from $399 per month (third-party listing, not Evidently's own page) — [Toolradar: Evidently pricing](https://toolradar.com/tools/evidently/pricing)
- **Weights & Biases:** sources conflict. One lists Pro at $60 per user per month, another a Team plan at $25 per user per month, plus a free tier — [Costbench: W&B](https://costbench.com/software/ai-observability/wandb-evals/); [Costbench: W&B free plan](https://costbench.com/software/ai-observability/wandb-evals/free-plan/)
- Google's *Rules of ML* advises launching without ML first, keeping the first model simple, getting the infrastructure right, testing models before export, and watching for training-serving skew — [Google: Rules of ML](https://developers.google.com/machine-learning/guides/rules-of-ml) (well-known guide; content summarised from prior knowledge and not re-fetched in this session)
- *Hidden Technical Debt in ML Systems* (Sculley et al., NeurIPS 2015, an older but canonical paper) warns that ML code is a small fraction of the system. Key risks are entanglement ("changing anything changes everything"), feedback loops, undeclared consumers, glue code and data dependencies — [NeurIPS 2015 paper](https://papers.nips.cc/paper_files/paper/2015/hash/86df7dcfd896fcaf2674f757a2463eba-Abstract.html) (not re-fetched in this session)

### Inferences
- Recommended minimum stack, about Rs 0 per month extra:
  - `ml_feedback` table: suggestion, final choice, confidence, model_version, user, timestamp.
  - `ml_model_versions` table as the registry: version, metrics, status shadow/active/retired, created_at.
  - A weekly retrain job.
  - A dashboard of acceptance rate and accuracy by client, ledger and model version.
  - MLflow (Apache-2.0, free) only if experiments multiply. DVC is only needed if training data leaves Postgres as files.
- Hosted observability (Arize, W&B, Evidently Cloud) would send client financial features abroad. Avoid it, or send only aggregated, non-identifying metrics.

### Gaps
- I did not fetch the official pricing pages for Evidently, W&B or MLflow-managed offerings (Databricks), or their data-hosting regions.
- I did not fetch the current DVC or MLflow licence and release pages (known to be Apache-2.0 open source; not re-verified).

## 5. How established players do it, and what is available to integrate

### Takeaway
The leaders combine **user-defined bank rules** (deterministic) with **ML suggestions limited to the client's own chart of accounts and contacts**, learned from past reconciliations, and shown with confidence for human confirmation. None publishes an accuracy figure. Among Indian players, Suvit (now reportedly Vyapar TaxOne) and AI Accountant offer bank-statement-to-Tally ledger mapping as end-user products costing about Rs 10–12k per year. I found no public categorisation **API** for India that FinCom could embed.

### Cited Findings
- **Xero (2021, older):** bank-rec predictions suggest the contact ("who") and the account code ("what"). They are learned from patterns across Xero's customer base but can only choose from the organisation's own chart of accounts and contacts. Xero said that at first it would "positively impact a very small percentage" of transactions and would improve as the algorithms learn — [Xero blog: behind the tech](https://blog.xero.com/2021/11/behind-the-tech-bank-rec-predictions/); [Xero blog: bank rec evolution](https://blog.xero.com/2021/08/bank-reconciliation-evolution-at-xero/)
- **QuickBooks:** auto-categorise applies only to expenses rated high confidence; the rest go to manual review. Bank-feed suggestions use the user's history and the full bank description. No suggestion is shown when information is insufficient. Newer suggestions show confidence badges — [QuickBooks help: AI suggestions](https://quickbooks.intuit.com/learn-support/en-us/help-article/bank-transactions/ai-suggestions-help-match-categorize-bank/L8FHOh4AD_US_en_US); [QuickBooks help: auto-categorise expenses](https://quickbooks.intuit.com/learn-support/en-us/help-article/manage-expenses/automatically-categorize-expenses-quickbooks/L2I4JyDvA_US_en_US)
- **Intuit research:** an earlier production recommender pooled millions of users' data — [AAAI AI Magazine](https://ojs.aaai.org/index.php/aimagazine/article/view/5319/7249). Rel-Cat (2025) is a graph ML successor — [arXiv 2506.09234](https://arxiv.org/abs/2506.09234)
- **Zoho Books:** transaction rules have a *recognise* mode (match, then the user confirms) and an *autocategorise* mode (posts automatically). After a manual categorisation, Zoho prompts the user to create a rule. AI "Field Prediction" suggests values from past behaviour and falls back to bank-statement context when there is no history. A Bank Rules API exists — [Zoho Books help: transaction rules](https://www.zoho.com/books/help/banking/transaction-rules.html); [Zoho blog: banking enhancements](https://www.zoho.com/blog/index.php/books/banking-enhancements.html); [Zoho Books API: bank rules](https://www.zoho.com/books/api/v3/bank-rules/)
- **Tally:** TallyPrime 7.1 adds "AI-powered document automation". The "Docs by Ira" add-on handles PDF bank statements. I found no official Tally release note for a bank-narration ledger-suggestion ML feature — [Tally: What's New in 7.1](https://tallysolutions.com/?p=201730); [Tally: AI in bank reconciliation](https://tallysolutions.com/ai-for-business/ai-in-bank-reconciliation-what-it-can-and-cant-do-today/)
- **Suvit:** uses "AI" to map bank statements to Tally ledgers with manual adjustment. It supports Excel, PDF and scanned PDF from 400+ banks — [Suvit blog](https://www.suvit.io/post/auto-import-bank-statements-to-tally). A competitor says Suvit was acquired by Vyapar and renamed **Vyapar TaxOne** in December 2025, and that it uses rule-based mapping only. Both are competitor claims and unverified — [AI Accountant: Suvit pricing](https://www.aiaccountant.com/blog/suvit-pricing). Pricing is listed from Rs 10,000 (CA plan, Techjockey) to Rs 12,000 per year (Capterra), undated — [Techjockey](https://www.techjockey.com/detail/suvit); [Capterra](https://www.capterra.com/p/10031523/Suvit/)
- **AI Accountant:** claims to learn from user corrections. A September 2026 release predicts voucher type and ledger for credit-card statement lines and syncs to Tally — [AI Accountant release log](https://www.aiaccountant.com/help/release-log.md); [AI Accountant vs Suvit](https://www.aiaccountant.com/gads/ai-accountant-vs-suvit)

### Inferences
- FinCom's competitors (Suvit/Vyapar TaxOne, AI Accountant) are end-user products, not embeddable APIs. Buying them would duplicate FinCom's own offering. **Build** is the realistic path, and with open source plus Supabase the incremental cost is near zero.
- Copy the proven product pattern: rules first ("always map X to ledger Y for this client"), ML suggestion second, always limited to the client's own Tally ledgers, with a confidence badge, and a "create rule from this correction" prompt (as in Zoho).

### Gaps
- I found no published pricing or API for Vyapar, Khatabook or other Indian bank-categorisation APIs, and no Indian account-aggregator-based categorisation API pricing (for example Finvu, Setu, Perfios). These were not researched in this session.
- Vyapar's acquisition of Suvit is confirmed only by a competitor's blog.

## 6. Best-practice accuracy targets, auto-post thresholds, human-in-the-loop, shadow mode, retraining, drift, registry

### Takeaway
No major vendor publishes categorisation accuracy figures. The industry pattern is to **auto-apply only at high confidence and send everything else to human review** (QuickBooks), with deterministic rules separate from ML (Zoho's recognise vs autocategorise). For FinCom, the auto-post threshold should be set from measured precision on its own shadow-mode data, not from a published number.

### Cited Findings
- QuickBooks auto-categorises only "high confidence" items and gives no number. It shows no suggestion when information is insufficient — [QuickBooks help](https://quickbooks.intuit.com/learn-support/en-us/help-article/manage-expenses/automatically-categorize-expenses-quickbooks/L2I4JyDvA_US_en_US)
- Xero made no quantified accuracy claims and expected a "very small percentage" of transactions to be affected at launch (2021) — [Xero blog](https://blog.xero.com/2021/11/behind-the-tech-bank-rec-predictions/)
- Intuit's Rel-Cat abstract gives no accuracy metrics — [arXiv 2506.09234](https://arxiv.org/abs/2506.09234)
- Tally's own content discusses what AI in bank reconciliation "can and can't do today", stressing review — [Tally AI for business](https://tallysolutions.com/ai-for-business/ai-in-bank-reconciliation-what-it-can-and-cant-do-today/)
- Rules of ML: start with heuristics, add ML once there is data, monitor freshness, and test before export — [Google Rules of ML](https://developers.google.com/machine-learning/guides/rules-of-ml) (not re-fetched)
- Feedback loops and entanglement are core ML debt risks: a model trained on its own accepted suggestions can reinforce its own errors — [Sculley et al. 2015](https://papers.nips.cc/paper_files/paper/2015/hash/86df7dcfd896fcaf2674f757a2463eba-Abstract.html) (not re-fetched)

### Inferences (recommended operating policy for FinCom; synthesis, not sourced numbers)
- **Three confidence bands, calibrated per task on held-out data:**
  - **Auto-fill (still reviewed in bulk):** only where measured precision is at least about 98–99% on the last N weeks of that client or ledger.
  - **Suggest:** the middle band.
  - **No suggestion:** below the threshold, as QuickBooks does.
- **Never auto-post to Tally without human approval** initially. Statutory items (TDS section, GST rate, ITC eligibility) should always need explicit confirmation.
- **Shadow mode:** a new model version logs predictions next to the active one for 2–4 weeks. Promote it only if precision at the auto-fill threshold is at least as good, per client segment.
- **Record "accepted without edit" separately from "edited"** to limit feedback-loop bias. Sample about 5% of auto-filled items for blind audit.
- **Retrain weekly** on a cron schedule. Per-client memory and rules update instantly on each correction.
- **Drift and health metrics:** watch acceptance rate per client and model version, the share of "no suggestion" items, and the narration-token distribution of new banks or formats. Alert on a drop of more than X points week on week. SQL plus Evidently open source is enough.
- **Model registry:** a Postgres table (version, data window, metrics, status, approver) gives rollback in one update. Add MLflow only when needed.
- **No ML in the Go Tally bridge** (a FinCom constraint). All inference belongs in Supabase Edge Functions or Postgres. The bridge only posts approved vouchers.

### Gaps
- I found no published industry-standard accuracy or auto-post thresholds for accounting categorisation from Xero, Intuit or Zoho. The thresholds above are recommendations to validate on FinCom data.
- I did not search for Stripe's engineering posts on categorisation or for academic benchmarks of Indian bank-narration classification.
