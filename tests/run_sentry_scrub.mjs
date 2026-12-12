// node run_sentry_scrub.mjs - the one Sentry scrubber (server/_shared/sentry-scrub.js), shared by the app and tally-ingest:
// the owner's conditions of 08-Oct-2026 (docs/sentry.md). Realistic events, breadcrumbs and stack frames carrying made-up
// GSTINs, PANs, amounts, names, narrations, bill numbers, Tally XML, emails, file names and ids in URLs
// (tests/fixtures/sentry-sensitive.json) go in; none may come out, and an event may carry only the allowed fields.
// A failure here fails CI (tests/ci/tests.txt).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "..");
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "fixtures", "sentry-sensitive.json"), "utf8"));
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const leaks = (x) => { const s = typeof x === "string" ? x : JSON.stringify(x); return [...FX.strings, ...FX.tokens].filter((t) => s.includes(t)); };

// the fields an event may carry (docs/sentry.md, "What is sent"); anything else is a failure
const ALLOWED = {
  top: ["event_id", "timestamp", "platform", "level", "release", "environment", "exception", "message", "breadcrumbs", "tags", "user", "request", "contexts", "sdk", "fingerprint", "extra"],
  exception: ["type", "value", "mechanism", "stacktrace"], mechanism: ["type", "handled"], frame: ["filename", "function", "module", "lineno", "colno", "in_app"],
  breadcrumb: ["type", "category", "level", "timestamp", "message", "data"], crumbData: ["from", "to", "size_mb", "kind", "ready", "pieces", "piece", "of", "state", "reason", "file"],
  tags: ["route", "install", "where", "kind", "guard", "firm", "mode", "tool", "firm_id", "client_id", "step", "status", "api_error", "model", "request_id", "db_code", "chunk", "msg_code", "tries", "isolate", "isolate_age", "warm_up"], user: ["id"], request: ["url", "headers"], headers: ["User-Agent"],
  contexts: ["os", "runtime", "browser"], context: ["name", "version"], sdk: ["name", "version", "settings"], settings: ["infer_ip"],
};
function shape(e) {
  const bad = [];
  const only = (o, keys, where) => { if (o && typeof o === "object") for (const k of Object.keys(o)) if (!keys.includes(k)) bad.push(where + "." + k); };
  only(e, ALLOWED.top, "event");
  for (const v of e.exception?.values || []) {
    only(v, ALLOWED.exception, "exception"); only(v.mechanism, ALLOWED.mechanism, "mechanism");
    only(v.stacktrace, ["frames"], "stacktrace");
    for (const f of v.stacktrace?.frames || []) only(f, ALLOWED.frame, "frame");
  }
  if (e.exception) only(e.exception, ["values"], "exception");
  for (const b of e.breadcrumbs || []) { only(b, ALLOWED.breadcrumb, "breadcrumb"); only(b.data, ALLOWED.crumbData, "breadcrumb.data"); }
  only(e.tags, ALLOWED.tags, "tags"); only(e.user, ALLOWED.user, "user");
  only(e.request, ALLOWED.request, "request"); only(e.request?.headers, ALLOWED.headers, "request.headers");
  only(e.contexts, ALLOWED.contexts, "contexts"); for (const c of Object.values(e.contexts || {})) only(c, ALLOWED.context, "context");
  only(e.sdk, ALLOWED.sdk, "sdk"); only(e.sdk?.settings, ALLOWED.settings, "sdk.settings");
  return bad;
}

const S = await import(path.join(ROOT, "server", "_shared", "sentry-scrub.js"));

// ---- 1. the words of an error: every made-up text, none of its business data left
for (const t of FX.texts) {
  const out = S.scrubText(t);
  ok(!leaks(out).length && out.length <= 300, "scrubText leaves no business data: " + JSON.stringify(out) + (leaks(out).length ? " LEAKS " + leaks(out) : ""));
}
// what is useful stays: the engine's own words and code names
ok(S.scrubText("Cannot read properties of undefined (reading 'vendorName')") === "Cannot read properties of undefined (reading 'vendorName')", "a JavaScript engine message is kept whole");
ok(S.scrubText("x.map is not a function") === "x.map is not a function", "'x.map is not a function' kept");
ok(S.scrubText("Failed to fetch") === "Failed to fetch", "'Failed to fetch' kept");
ok(/^Ledger … does not exist/.test(S.scrubText("Ledger 'Zeta Supplies Ltd' does not exist")), "a name in a message becomes …: " + S.scrubText("Ledger 'Zeta Supplies Ltd' does not exist"));
ok(S.scrubText("a".repeat(5000)).length <= 300 && S.scrubText(null) === "" && S.scrubText({ toString() { return "ALPHA TRADERS"; } }) === "…", "long text cut; null empty; an object's own text scrubbed");
ok(S.scrubType("TypeError") === "TypeError" && S.scrubType("ALPHA TRADERS") === "Error" && S.scrubType("Zeta Supplies Ltd") === "Error", "an error's type: an error class name, else 'Error'");
ok(S.scrubRoute("client/invoices") === "client/invoices" && S.scrubRoute("home/tally") === "home/tally" && S.scrubRoute("https://staging.fincom.live/review/?client=cmufksrrqjub2g") === "other" && S.scrubRoute("client/ALPHA TRADERS") === "other",
  "a route is a page's name or 'other'");
ok(S.scrubUrl("https://staging.fincom.live/review/?client=cmufksrrqjub2g#gstin=09AANFG3202D1ZR") === "https://staging.fincom.live/review/", "a page's address without its query and hash");
ok(S.scrubUrl("https://qbocskaiewaxqcvaunzc.supabase.co/rest/v1/tally_post_jobs/00000004-1111-4111-8111-000000000000/cmufksrrqjub2g") === "https://qbocskaiewaxqcvaunzc.supabase.co/rest/v1/tally_post_jobs/:id/:id", "ids in an address's path become :id");
ok(S.scrubUrl("mailto:priya.sharma@alphatraders.in") === "" && S.scrubUrl("https://priya:secret@x.example/a") === "https://x.example/a", "no email or user in an address");

// ---- 2. breadcrumbs: navigation (page names) and console errors (scrubbed) only
const T = 1760000000;
const crumbs = [
  { type: "http", category: "xhr", timestamp: T, data: { method: "GET", url: "https://qbocskaiewaxqcvaunzc.supabase.co/rest/v1/bills?id=eq.cmufksrrqjub2g", status_code: 200 } },
  { type: "http", category: "fetch", timestamp: T, data: { method: "POST", url: "https://x.supabase.co/functions/v1/tally-ingest?client=cmufksrrqjub2g", request_body_size: 10 } },
  { category: "ui.click", timestamp: T, message: "button.btn > span 'Post ALPHA TRADERS ₹1,25,000.00'" },
  { category: "ui.input", timestamp: T, message: "input[name=vendorPan] AAAPA1234A" },
  { category: "navigation", timestamp: T, data: { from: "/review/?client=cmufksrrqjub2g", to: "/review/#bill=AB/101" } },
  { category: "navigation", timestamp: T, data: { from: "home/clients", to: "client/invoices" } },
  { category: "console", level: "log", timestamp: T, message: "loaded ALPHA TRADERS", data: { arguments: ["loaded", { party: "ALPHA TRADERS" }] } },
  { category: "console", level: "warning", timestamp: T, message: "slow Zeta Supplies Ltd" },
  { category: "console", level: "error", timestamp: T, message: "[FinCom] the page could not be drawn: Error: Party ALPHA TRADERS owes ₹1,25,000.00", data: { arguments: ["[FinCom]", { gstin: "09AANFG3202D1ZR" }], logger: "console" } },
  { category: "sentry.event", timestamp: T, message: "ALPHA TRADERS", event_id: "x" },
  { type: "default", category: "custom", timestamp: T, message: "Priya Sharma opened Kappa Labs", data: { pan: "ABCPK7777Q" } },
];
const kept = crumbs.map((b) => S.scrubBreadcrumb(JSON.parse(JSON.stringify(b)))).filter(Boolean);
ok(kept.length === 2 && kept[0].category === "navigation" && kept[0].data.from === "home/clients" && kept[0].data.to === "client/invoices" && kept[1].category === "console" && kept[1].level === "error",
  "only a navigation between named pages and a console error are kept (" + JSON.stringify(kept) + ")");
ok(!leaks(kept).length, "no business data in the kept breadcrumbs" + (leaks(kept).length ? ": " + leaks(kept) : ""));
ok(kept[1].message.startsWith("[FinCom] the page could not be drawn:") && !("data" in kept[1]), "the console error's words, scrubbed, never its arguments: " + kept[1].message);

// 18-Oct-2026: Books › From Tally's steps (tallyCrumb, src/js/23): the step's code name and its numbers, kinds and states
// kept; a file name, a client or anything else in its data dropped; the reason scrubbed
{
  const ft = [
    { category: "fromtally", timestamp: T, message: "file_chosen", data: { size_mb: 170, kind: "xml", name: "ALPHA TRADERS DayBook.xml", client: "Kappa Labs" } },
    { category: "fromtally", timestamp: T, message: "books_ready", data: { ready: false, reason: "Party ALPHA TRADERS 09AANFG3202D1ZR could not be opened" } },
    { category: "fromtally", timestamp: T, message: "cloud_send", data: { state: "piece", piece: 2, of: 4 } },
    { category: "fromtally", timestamp: T, message: "cloud_send", data: { state: "failed", reason: "Storage refused the file (413)" } },
    { category: "fromtally", timestamp: T, message: "ALPHA TRADERS opened", data: { size_mb: 1 } },
  ].map((b) => S.scrubBreadcrumb(JSON.parse(JSON.stringify(b)))).filter(Boolean);
  ok(ft.length === 4 && ft[0].message === "file_chosen" && ft[0].data.size_mb === 170 && ft[0].data.kind === "xml" && !("name" in ft[0].data) && !("client" in ft[0].data),
    "From Tally's file chosen: size and kind kept, the file's name and the client dropped (" + JSON.stringify(ft[0]) + ")");
  ok(ft[2].data.piece === 2 && ft[2].data.of === 4 && ft[2].data.state === "piece" && ft[1].data.ready === false, "From Tally's piece n of m and books ready kept");
  ok(!leaks(ft).length && !/ALPHA|09AANFG/.test(JSON.stringify(ft)), "no business data in From Tally's breadcrumbs" + (leaks(ft).length ? ": " + leaks(ft) : ""));
  ok(ft.every((b) => Object.keys(b.data).every((k) => ALLOWED.crumbData.includes(k))), "From Tally's breadcrumbs carry the allowed fields only");
}

// 19-Oct-2026 (round 90): a screen's file that did not come (app/src/staleChunk.js): the step and the build file's name
// kept; anything else in its data, or a "file" that is not a build file's name, dropped
{
  const ch = [
    { category: "chunk", timestamp: T, message: "retry", data: { file: "Books-CE9NmnME.js", url: "https://fincom.live/review/assets/Books-CE9NmnME.js?x=ALPHA" } },
    { category: "chunk", timestamp: T, message: "refresh", data: { file: "ALPHA TRADERS 09AANFG3202D1ZR.xml" } },
    { category: "chunk", timestamp: T, message: "Kappa Labs", data: { file: "Books-CE9NmnME.js" } },
  ].map((b) => S.scrubBreadcrumb(JSON.parse(JSON.stringify(b)))).filter(Boolean);
  ok(ch.length === 2 && ch[0].message === "retry" && ch[0].data.file === "Books-CE9NmnME.js" && !("url" in ch[0].data) && ch[1].data.file === "unknown",
    "a screen's file breadcrumb: the step and the build file's name only (" + JSON.stringify(ch) + ")");
  const ev = S.scrubEvent({ type: "error", level: "error", tags: { chunk: "Books-CE9NmnME.js" } }), ev2 = S.scrubEvent({ type: "error", level: "error", tags: { chunk: "ALPHA TRADERS.js" } });
  ok(ev.tags && ev.tags.chunk === "Books-CE9NmnME.js" && !(ev2.tags && ev2.tags.chunk), "the tag chunk: a build file's name kept, anything else dropped");
}

// ---- 3. a whole event as the browser SDK makes it, with everything the SDK or a scope could add
const frames = [
  { filename: "https://staging.fincom.live/review/legacy.js?v=0123456789ab", abs_path: "https://staging.fincom.live/review/legacy.js?v=0123456789ab#client=cmufksrrqjub2g", function: "postOne", lineno: 1201, colno: 17, in_app: true,
    pre_context: ["const party = 'ALPHA TRADERS';"], context_line: "throw new Error(party + ' 09AANFG3202D1ZR')", post_context: ["// 1,25,000.00"], vars: { party: "ALPHA TRADERS", amount: 125000, gstin: "09AANFG3202D1ZR" } },
  { filename: "C:\\Users\\priya\\Downloads\\Alpha_Traders_Invoice_AB-101.pdf", function: "ALPHA TRADERS", lineno: 1, colno: 1 },
  { filename: "file:///home/priya/fincom/app/src/screens/Bill.jsx", function: "Bill", lineno: 40, colno: 3, module: "/home/priya/fincom" },
];
const ev = {
  event_id: "0123456789abcdef0123456789abcdef", timestamp: T, platform: "javascript", level: "error", logger: "console",
  release: "fincom-app-abc1234", environment: "production", dist: "x", server_name: "PRIYA-LAPTOP", transaction: "/review/?client=cmufksrrqjub2g",
  message: "Party ALPHA TRADERS owes ₹1,25,000.00", logentry: { message: "Party %s", params: ["ALPHA TRADERS"], formatted: "Party ALPHA TRADERS" },
  exception: { values: [
    { type: "TypeError", value: FX.texts[0], mechanism: { type: "onerror", handled: false, data: { party: "ALPHA TRADERS" } }, stacktrace: { frames } },
    { type: "ALPHA TRADERS", value: FX.texts[3], module: "Kappa Labs", thread_id: 1, stacktrace: { frames: frames.slice(0, 1) } },
  ] },
  breadcrumbs: crumbs,
  tags: { route: "client/invoices", install: "0123456789abcdef0123456789abcdef", client: "ALPHA TRADERS", gstin: "09AANFG3202D1ZR", guard: "this screen", where: "Party ALPHA TRADERS", firm: "cmufksrrqjub2g" },
  extra: { party: "ALPHA TRADERS", narration: "being rent paid for september to landlord", xml: FX.texts[3] },
  user: { id: "0123456789abcdef0123456789abcdef", email: "priya.sharma@alphatraders.in", username: "Priya Sharma", ip_address: "{{auto}}", name: "Priya Sharma" },
  request: { url: "https://staging.fincom.live/review/?client=cmufksrrqjub2g#gstin=09AANFG3202D1ZR", query_string: "client=cmufksrrqjub2g", cookies: "sb=cmufksrrqjub2g", data: { pan: "AAAPA1234A" },
    headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", Referer: "https://staging.fincom.live/review/?client=cmufksrrqjub2g", Cookie: "sb=x" } },
  contexts: { os: { name: "Windows", version: "10" }, browser: { name: "Chrome", version: "140.0.0.0" }, state: { state: { value: { S: { party: "ALPHA TRADERS" } } } }, react: { componentStack: "at Bill (ALPHA TRADERS)" },
    trace: { trace_id: "x" }, culture: { locale: "en-IN", timezone: "Asia/Kolkata" } },
  fingerprint: ["ALPHA TRADERS"], modules: { "alpha-traders": "1.0" }, debug_meta: { images: [{ code_file: "C:\\Users\\priya\\x.js" }] },
  sdk: { name: "sentry.javascript.browser", version: "10.75.1", integrations: ["GlobalHandlers"], packages: [{ name: "npm:@sentry/browser", version: "10.75.1" }], settings: { infer_ip: "auto" } },
  spans: [{ description: "GET /bills?id=eq.cmufksrrqjub2g" }], measurements: { x: { value: 1 } }, threads: { values: [{ name: "Priya" }] },
  attachments: [{ filename: "Alpha_Traders_Invoice_AB-101.pdf" }],
};
const out = S.scrubEvent(JSON.parse(JSON.stringify(ev)));
ok(out && typeof out === "object", "an event comes out");
ok(!leaks(out).length, "no business data anywhere in the event" + (leaks(out).length ? ": " + leaks(out).join(", ") + " in " + JSON.stringify(out).slice(0, 1500) : ""));
const bad = shape(out);
ok(!bad.length, "only the allowed fields (" + (bad.join(", ") || "none other") + ")");
ok(out.environment === "staging", "environment is always 'staging' (" + out.environment + ")");
ok(out.tags.route === "client/invoices" && out.tags.install === "0123456789abcdef0123456789abcdef" && out.tags.guard === "this screen" && !("where" in out.tags) && !("firm" in out.tags) && !("client" in out.tags),
  "tags: the page's name, the install id and the guard kept; a tag with data in it dropped (" + JSON.stringify(out.tags) + ")");
ok(out.user && Object.keys(out.user).join() === "id" && out.user.id === "0123456789abcdef0123456789abcdef", "user: the random install id only");
ok(out.request.url === "https://staging.fincom.live/review/" && Object.keys(out.request.headers).join() === "User-Agent", "request: the page's address without query or hash, and the browser's User-Agent only");
ok(out.sdk.settings.infer_ip === "never", "the SDK tells Sentry never to infer the IP address");
const f0 = out.exception.values[0].stacktrace.frames;
ok(f0.length === 3 && f0[0].filename === "https://staging.fincom.live/review/legacy.js" && f0[0].function === "postOne" && f0[0].lineno === 1201 && f0[1].filename === "?" && f0[1].function === "?" && f0[2].filename === "screens/Bill.jsx" && !("module" in f0[2]),
  "stack frames: file (no query, no user's folders), function, line and column (" + JSON.stringify(f0.map((f) => [f.filename, f.function])) + ")");
ok(out.exception.values[1].type === "Error", "an exception type carrying data becomes 'Error'");
ok(out.breadcrumbs.length === 2, "breadcrumbs filtered inside the event too");
ok(S.scrubEvent({ ...ev, environment: "staging", release: "ALPHA TRADERS" }).release === undefined, "a release that is not a version is dropped");
ok(S.scrubEvent(null) === null && S.scrubEvent("x") === null, "nothing that is not an event goes out");
// replay, feedback, attachments: never an event of their own
ok(S.scrubEvent({ ...ev, type: "replay_event" }) === null && S.scrubEvent({ ...ev, type: "feedback" }) === null && S.scrubEvent({ ...ev, type: "transaction" }) === null, "a replay, feedback or transaction event is dropped");

// ---- 4. the same scrubber everywhere ("one module shared by everything")
const appSrc = fs.readFileSync(path.join(ROOT, "app", "src", "sentry.js"), "utf8");
const cloudSrc = fs.readFileSync(path.join(ROOT, "server", "_shared", "sentry.ts"), "utf8");
ok(/from "\.\.\/\.\.\/server\/_shared\/sentry-scrub\.js"/.test(appSrc) && /beforeSend: *\(?e/.test(appSrc) && /beforeBreadcrumb:/.test(appSrc), "the app's Sentry takes beforeSend and beforeBreadcrumb from the shared scrubber");
ok(/from "\.\/sentry-scrub\.js"/.test(cloudSrc) && /scrubEvent\(/.test(cloudSrc), "tally-ingest's reports go through the shared scrubber");
ok(/sendDefaultPii: false/.test(appSrc) && !/replayIntegration|feedbackIntegration|Replay|Feedback|captureFeedback|httpClientIntegration|browserTracingIntegration|contextLinesIntegration|extraErrorDataIntegration|captureConsoleIntegration/.test(appSrc) && /defaultIntegrations: false/.test(appSrc),
  "app: sendDefaultPii false; no replay, feedback, tracing, HTTP-client or extra-data integration; no default integrations");
ok(/xhr: false/.test(appSrc) && /fetch: false/.test(appSrc) && /dom: false/.test(appSrc) && /history: false/.test(appSrc), "app: no XHR/fetch/click/history breadcrumbs");

// FinCom Assistant's mismatch events (13-Oct-2026): only their grouping (code names), the row's id and the entries' ids
{
  const base = { event_id: "0123456789abcdef0123456789abcdef", timestamp: 1, platform: "javascript", level: "error", release: "fincom-assistant-1.0.0",
    message: "Assistant mismatch: rcm.summary.tax", fingerprint: ["assistant-mismatch", "rcm.summary.tax", "rcm"],
    tags: { kind: "assistant-mismatch", tool: "rcm", firm_id: "0a1b2c3d4e5f", client_id: "a1b2c3d4e5f6", where: "assistant" },
    extra: { mismatch_id: "6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab", entry_ids: ["5f1c0d2a-7b3e-4c9a-9e21-3d8f6a0b4c71-00000060"], ai_value: 4000, fincom_value: 3600, figure: "rent paid to ALPHA TRADERS", question: "what did we pay Alpha" } };
  const o = S.scrubEvent(JSON.parse(JSON.stringify(base)));
  ok(o.message === "Assistant mismatch: rcm.summary.tax" && JSON.stringify(o.fingerprint) === JSON.stringify(base.fingerprint), "assistant mismatch: its title and grouping kept");
  ok(o.tags.kind === "assistant-mismatch" && o.tags.tool === "rcm" && o.tags.firm_id === "0a1b2c3d4e5f" && o.tags.client_id === "a1b2c3d4e5f6", "assistant mismatch: kind, tool and the hashes kept");
  ok(JSON.stringify(Object.keys(o.extra).sort()) === '["entry_ids","mismatch_id"]', "assistant mismatch: extra keeps the row's id and the entries' ids only");
  ok(!/4000|3600|ALPHA|Alpha|rent/.test(JSON.stringify(o)), "assistant mismatch: no amount, name or words survive");
  const bad = S.scrubEvent({ ...JSON.parse(JSON.stringify(base)), message: "Assistant mismatch: rent paid to ALPHA TRADERS 4000", fingerprint: ["assistant-mismatch", "ALPHA TRADERS", "rcm"],
    tags: { kind: "assistant-mismatch", tool: "ALPHA TRADERS", firm_id: "6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab", client_id: "alpha-traders" }, extra: { mismatch_id: "ALPHA", entry_ids: ["09AANFG3202D1ZR", "ALPHA TRADERS"] } });
  ok(!bad.fingerprint && !bad.extra && !bad.tags.tool && !bad.tags.firm_id && !bad.tags.client_id && !/ALPHA|4000/.test(JSON.stringify(bad)), "assistant mismatch with data in it: those fields are dropped");
  const other = S.scrubEvent({ ...JSON.parse(JSON.stringify(base)), tags: { kind: "beat" } });
  ok(!other.fingerprint && !other.extra, "any other event: still no fingerprint and no extra");
  ok(S.scrubEvent({ ...JSON.parse(JSON.stringify(base)), tags: { kind: "user-report", tool: "entries_filter" }, message: "Assistant answer reported wrong: user_report", fingerprint: ["user-report", "user_report", "entries_filter"] }).message === "Assistant answer reported wrong: user_report", "a user's report: its title kept");
}

// FinCom Assistant's failed turn (Sentry FINCOM-CLOUD-STAGING-1): the codes of what failed are kept, anything else in them dropped
{
  const good = S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", level: "error", exception: { values: [{ type: "BadRequestError", value: "answer failed" }] },
    tags: { where: "assistant_turn", kind: "billing", step: "routing_call", status: "400", api_error: "invalid_request_error", model: "claude-haiku-5-5", request_id: "req_011CTestAbcdef0123456789", tool: "tds_missed", db_code: "42501" } });
  const sorted = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
  ok(sorted(good.tags) === sorted({ where: "assistant_turn", kind: "billing", tool: "tds_missed", step: "routing_call", status: "400", api_error: "invalid_request_error", model: "claude-haiku-5-5", request_id: "req_011CTestAbcdef0123456789", db_code: "42501" }) && good.exception.values[0].type === "BadRequestError",
    "a failed turn: step, status, API error type, model, request id, tool and database code kept (" + JSON.stringify(good.tags) + ")");
  const bad = S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { step: "Which suppliers", status: "40000", api_error: "ALPHA TRADERS", model: "gpt 4 ALPHA", request_id: "09AANFG3202D1ZR", db_code: "permission denied for tally_pick" } });
  ok(!bad.tags, "a failed turn's tags with data in them are dropped (" + JSON.stringify(bad.tags) + ")");
  const am = (m, tags = { where: "assistant_turn", kind: "ai_request" }) => (S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags, extra: { api_message: m, question: "air ess exim" } }).extra || {});
  ok(JSON.stringify(am("tools: 35 strict tools; at most 20")) === '{"api_message":"tools: 35 strict tools; at most 20"}', "the API's message is kept, and nothing else of extra");
  const leak = am("messages.0.content: invalid value 'Ashvattha Transport 40,000' for ALPHA TRADERS 09AANFG3202D1ZR AGWPA1185G a@b.in 123456").api_message;
  ok(!/Ashvattha|40,000|ALPHA|TRADERS|09AANFG|AGWPA|a@b|123456/.test(leak) && /messages\.0\.content/.test(leak), "the API's message: quoted values, names in capitals, ids, e-mails and numbers dropped (" + leak + ")");
  ok(!("extra" in S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { where: "light_check" }, extra: { api_message: "x" } })), "api_message only on the assistant's failed turn");
}

// Sentry FINCOM-APP-STAGING-E (02/03-Nov-2026): a browser's own message whose words the scrubber cannot keep ("ResizeObserver
// loop completed with undelivered notifications." became "… with …") carries its code name as the tag msg_code, from a fixed
// list of the browsers' words only; the message itself is scrubbed as before; a message with anything else in it has no code
{
  const ro = (m, where = "value") => S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", level: "error",
    ...(where === "value" ? { exception: { values: [{ type: "Error", value: m, mechanism: { type: "auto.browser.global_handlers.onerror", handled: false } }] } } : { message: m }) });
  // next-fix-sentry-noise (14-Nov-2026): such an event is dropped (null: never sent); its code name is still known
  ok(S.messageCode("ResizeObserver loop completed with undelivered notifications.") === "resizeObserverLoop", "the ResizeObserver loop: its code name resizeObserverLoop");
  ok(ro("ResizeObserver loop completed with undelivered notifications.") === null, "the ResizeObserver loop (Safari's words): the event dropped");
  ok(ro("ResizeObserver loop limit exceeded") === null, "the older words of the same (ResizeObserver loop limit exceeded): dropped");
  ok(ro("Uncaught ResizeObserver loop completed with undelivered notifications.", "message") === null, "in the event's message too: dropped");
  // dropped by the primary error's words only (the last exception value): a notice chained behind a real error keeps it
  const two = (first, last) => S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", level: "error", exception: { values: [{ type: "Error", value: first }, { type: "TypeError", value: last }] } });
  const RO = "ResizeObserver loop completed with undelivered notifications.";
  ok(two(RO, "Cannot read properties of undefined") !== null, "a ResizeObserver notice chained behind a real error (not the primary value): the error is sent");
  ok(two("Cannot read properties of undefined", RO) === null, "the ResizeObserver notice as the primary value: dropped");
  ok(S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { msg_code: "resizeObserverLoop" } }) !== null, "a msg_code tag set by hand, with no such words: not dropped");
  ok(!(ro("ResizeObserver loop completed with ALPHA TRADERS 09AANFG3202D1ZR").tags || {}).msg_code, "the same words with anything else in them: no code");
  ok(!(ro("Ledger ALPHA TRADERS clashes with BETA").tags || {}).msg_code, "any other message: no code");
  ok(!(S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { msg_code: "ALPHA TRADERS" } }).tags || {}).msg_code &&
    !(S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { msg_code: "someOtherName" } }).tags || {}).msg_code, "a msg_code tag set by hand: only a code of the fixed list");
}

// next-hang-watch (04-Nov-2026): a page that blocked: the build's id and ms as tags (their shapes only); what was clicked
// as a "ui" breadcrumb of a code name (never words), with the page's name
{
  const h = S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", level: "warning", message: "Page blocked",
    tags: { kind: "hang", where: "frame", route: "home/tally", build: "mw1p21k5-21fb8f", ms: "2513" },
    breadcrumbs: [{ category: "ui", message: "tsm-strip-choose", data: { route: "home/tally" } }, { category: "ui", message: "ALPHA TRADERS", data: { route: "home/tally" } }, { category: "ui", message: "data-x", data: { route: "c/ALPHA TRADERS" } }] });
  ok(h.level === "warning" && h.message === "Page blocked" && h.tags.kind === "hang" && h.tags.where === "frame" && h.tags.build === "mw1p21k5-21fb8f" && h.tags.ms === "2513", "a hang: kind, where, build and ms kept (" + JSON.stringify(h.tags) + ")");
  ok(h.breadcrumbs.length === 2 && h.breadcrumbs[0].message === "tsm-strip-choose" && h.breadcrumbs[0].data.route === "home/tally" && h.breadcrumbs[1].data.route === "other", "ui breadcrumbs: code names only, a page name scrubbed (" + JSON.stringify(h.breadcrumbs) + ")");
  const bad = S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { build: "ALPHA TRADERS", ms: "12a" } }).tags || {};
  ok(!bad.build && !bad.ms, "build and ms of another shape: dropped");
}
// next-fix-reports-freeze / next-fix-loopwatch: a page drawn again and again by itself (where loop): the drawings a second
// and their ms in all, digits only; grouped by its page (fingerprint hang, loop, route), and no other fingerprint for a hang
{
  const t = (tags, fingerprint) => S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", level: "warning", message: "Page blocked", tags, ...(fingerprint ? { fingerprint } : {}) });
  const good = t({ kind: "hang", where: "loop", route: "client/books", draws_s: "37", draw_ms: "1389" }, ["hang", "loop", "client/books"]);
  ok(good.tags.draws_s === "37" && good.tags.draw_ms === "1389", "a loop's draws_s and draw_ms kept (" + JSON.stringify(good.tags) + ")");
  ok(JSON.stringify(good.fingerprint) === JSON.stringify(["hang", "loop", "client/books"]), "a loop grouped by its page (" + JSON.stringify(good.fingerprint) + ")");
  const bad = ["12345", "1.5", "ALPHA"].map((v) => t({ draws_s: v, draw_ms: v === "12345" ? "123456789" : v }).tags || {});
  ok(bad.every((x) => x.draws_s === undefined && x.draw_ms === undefined), "draws_s 12345, 1.5, ALPHA (and draw_ms 123456789, 1.5, ALPHA): dropped (" + JSON.stringify(bad) + ")");
  const fps = [t({ kind: "hang", where: "loop", route: "client/books" }, ["hang", "loop", "ALPHA TRADERS"]), t({ kind: "hang", where: "loop", route: "client/books" }, ["hang", "loop", "client/books", "x"]),
    t({ kind: "hang", where: "frame", route: "client/books" }, ["hang", "loop", "client/books"]), t({ kind: "hang", where: "loop", route: "c/ALPHA TRADERS" }, ["hang", "loop", "c/ALPHA TRADERS"])];
  ok(fps.every((x) => !("fingerprint" in x)), "another fingerprint (a name, a fourth part, a frame's, a page name scrubbed): dropped (" + JSON.stringify(fps.map((x) => x.fingerprint || null)) + ")");
}
// next-tally-table (04-Nov-2026): what a "Page blocked" ran: seen or hidden, the last click's code name and the seconds since,
// the long frames counted, the longest script as file:function; any other shape (a client's name, an address) dropped
{
  const h = S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", level: "warning", message: "Page blocked",
    tags: { kind: "hang", where: "heartbeat", vis: "seen", last_ui: "tsm-check", ui_s: "31", frames: "4", script: "Tally-CGBcdhGo.js:clientRow" } }).tags;
  ok(h.vis === "seen" && h.last_ui === "tsm-check" && h.ui_s === "31" && h.frames === "4" && h.script === "Tally-CGBcdhGo.js:clientRow", "a hang's attribution kept (" + JSON.stringify(h) + ")");
  const bad = S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { vis: "ALPHA", last_ui: "ALPHA TRADERS", ui_s: "1e3", frames: "a", script: "https://x.example/ALPHA TRADERS.js:f" } }).tags || {};
  ok(!bad.vis && !bad.last_ui && !bad.ui_s && !bad.frames && !bad.script, "attribution of another shape: dropped (" + JSON.stringify(bad) + ")");
  // next-fix-freezes-4: the control pressed (hangWatch ctlName): tag, input type, an id of letters, a data-* name; nothing else
  const els = ["button[data-bank-post]", "input:checkbox#selAll", "li", "button#fileIn[data-accept]", "div[data-rail]"].map((v) => S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { ui_el: v } }).tags.ui_el);
  ok(els.join("|") === "button[data-bank-post]|input:checkbox#selAll|li|button#fileIn[data-accept]|div[data-rail]", "the control pressed kept (" + els.join(", ") + ")");
  const badEls = ["button#ALPHA TRADERS", "li#r123", "input:text#abc-defg-hij[data-x]", "input#a-b", "input:text[value=ALPHA]", "button[data-accept=r12]", "a href", "button[aria-label]"].map((v) => (S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { ui_el: v } }).tags || {}).ui_el);
  ok(badEls.every((x) => x === undefined), "a control of another shape (a name, an id with digits, a value): dropped (" + JSON.stringify(badEls) + ")");
  const bad2 = S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { script: "legacy.js:ALPHA TRADERS", vis: "visible" } }).tags || {};
  ok(!bad2.script && !bad2.vis, "a script tag whose function is words, or vis of another word: dropped");
  // hang-tally-sync (review): how the frame's time was spent, and the code name of what started its longest script; an
  // invoker that carries an address or anything else than a code name is dropped
  const t = (tags) => S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags }).tags || {};
  const fine = t({ render_ms: "1238", style_ms: "0", script_ms: "12", other_ms: "11149", invoker: "TimerHandler:setTimeout" });
  ok(fine.render_ms === "1238" && fine.style_ms === "0" && fine.script_ms === "12" && fine.other_ms === "11149" && fine.invoker === "TimerHandler:setTimeout", "the frame's figures and a code-name invoker kept (" + JSON.stringify(fine) + ")");
  ["DIV.onclick", "IDBRequest.onsuccess", "Response.json.then"].forEach((v) => ok(t({ invoker: v }).invoker === v, "invoker " + v + " kept"));
  ["IFRAME[src=/review/client/c000115838/books].onload", "IFRAMEsrcreviewclientc000115838books.onload", "https://staging.fincom.live/review/legacy.js", "DIV#zz-ALPHA.onclick",
   "ALPHA TRADERS", "a.b", "TimerHandler:setTimeout:x:y:z", "Bill.c000115838", "AlphaTraders.onclick", "ZzBillRow.onclick"].forEach((v) => ok(!t({ invoker: v }).invoker, "invoker " + v.slice(0, 50) + ": dropped (" + JSON.stringify(t({ invoker: v }).invoker) + ")"));
  ok(!t({ render_ms: "12 ms", other_ms: "-1", script_ms: "1e3" }).render_ms && !t({ other_ms: "-1" }).other_ms && !t({ script_ms: "1e3" }).script_ms, "figures of another shape: dropped");
  // next-fix-block2s: the synchronous waits, forced layout, the scripts listed, the longest's time and place, the app's own
  // time, the verdict and the code names of what the app did not put on the page; anything of another shape dropped
  ok(t({ top_in: "sentry" }).top_in === "sentry" && !t({ top_in: "index-DZTJppTC.js" }).top_in && !t({ top_in: "AlphaTraders" }).top_in, "top_in: the one word sentry only (review low 4)");
  const nb = t({ pause_ms: "2006", layout_ms: "3", scripts: "1", top_ms: "2047", pos: "243597", own_ms: "41", cause: "pause", foreign: "data-lt-,grammarly-", foreign_other: "2" });
  ok(nb.pause_ms === "2006" && nb.layout_ms === "3" && nb.scripts === "1" && nb.top_ms === "2047" && nb.pos === "243597" && nb.own_ms === "41" && nb.cause === "pause" && nb.foreign === "data-lt-,grammarly-" && nb.foreign_other === "2", "the new frame figures kept (" + JSON.stringify(nb) + ")");
  const nbad = t({ pause_ms: "2 s", scripts: "1000", cause: "ALPHA", foreign: "data-x=ALPHA TRADERS", own_ms: "-4", pos: "1e5" });
  ok(Object.keys(nbad).length === 0, "the new figures of another shape: dropped (" + JSON.stringify(nbad) + ")");
  ok(!t({ foreign: "a,b,c,d,e,f,g" }).foreign && !t({ foreign: "Data-X" }).foreign && !t({ foreign: "x".repeat(121) }).foreign, "foreign: more than 6 names, capitals, too long: dropped");
  // review M1: a name that is not one of the fixed marks never passes (it could be a computer's or a login's name)
  ok(["data-srv-tds01", "data-user-rakesh", "data-lt-installed", "data-lt-,data-user-x", "srv-tds01-integration", "data-lt-,data-lt-,data-lt-,data-lt-,data-lt-,data-lt-,data-lt-"].every((v) => !t({ foreign: v }).foreign), "foreign: only entries of the fixed list of marks, at most 6: a computer's or a login's name dropped");
  // review of 2c14ce5cf (low 1): the script tag's part after the file name in the shape Name.member is an invoker, kept
  // only as the invoker tag is (a browser's name first): a page's own element name kept in its case never passes
  ok(!t({ script: "index-DZTJppTC.js:AlphaTraders.onclick" }).script && !t({ script: "legacy.js:ZzBillRow:onclick" }).script, "script: a page's own element name as Name.member dropped (" + JSON.stringify(t({ script: "index-DZTJppTC.js:AlphaTraders.onclick" })) + ")");
  ok(t({ script: "index-DZTJppTC.js:DIV.onclick" }).script === "index-DZTJppTC.js:DIV.onclick" && t({ script: "Tally-CGBcdhGo.js:clientRow" }).script === "Tally-CGBcdhGo.js:clientRow", "script: a browser's name or a function's name kept");
  // review of 942e79edb (lows 3 and 4): the invoker's member from a fixed list of events and callbacks; in a hang event
  // the script tag's and the stack's function name never a free CamelCase name (a person's or a firm's name)
  ["DIV.onRaviKumar", "TimerHandler:RaviKumar", "IDBRequest.onZzAlpha", "Window.fetch.RaviKumar"].forEach((v) => ok(!t({ invoker: v }).invoker, "invoker " + v + ": dropped (member not a known event)"));
  ["MessagePort.onmessage", "IDBOpenDBRequest.onupgradeneeded", "TimerHandler:setInterval", "Window.requestAnimationFrame"].forEach((v) => ok(t({ invoker: v }).invoker === v, "invoker " + v + " kept"));
  ok(!t({ script: "index-DZTJppTC.js:DIV.onRaviKumar" }).script && !t({ script: "index-DZTJppTC.js:TimerHandler:RaviKumar" }).script && !t({ script: "index-DZTJppTC.js:RaviKumar" }).script && !t({ script: "legacy.js:AlphaTraders" }).script, "script: a made-up member or a free CamelCase name dropped (" + JSON.stringify(t({ script: "index-DZTJppTC.js:RaviKumar" })) + ")");
  ok(t({ script: "index-DZTJppTC.js:clientRow" }).script === "index-DZTJppTC.js:clientRow" && t({ script: "index-DZTJppTC.js:r" }).script === "index-DZTJppTC.js:r" && t({ script: "index-DZTJppTC.js:?" }).script === "index-DZTJppTC.js:?", "script: code names, minified names and ? kept");
  const hf = (fn, kind) => { const ev = S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: kind ? { kind } : {}, exception: { values: [{ type: "Error", value: "Page blocked", stacktrace: { frames: [{ filename: "https://staging.fincom.live/review/assets/index-DZTJppTC.js", function: fn, lineno: 1, colno: 5 }] } }] } });
    return ev.exception.values[0].stacktrace.frames[0].function; };
  ok(["RaviKumar", "DIV.onRaviKumar", "AlphaTraders.onclick", "Ravi.Kumar"].every((fn) => hf(fn, "hang") === "?"), "a hang event's stack: a free CamelCase name or a made-up member becomes ? (" + ["RaviKumar", "DIV.onRaviKumar"].map((fn) => hf(fn, "hang")).join(",") + ")");
  ok(hf("clientRow", "hang") === "clientRow" && hf("DIV.onclick", "hang") === "DIV.onclick" && hf("r", "hang") === "r", "a hang event's stack: code names and browser invokers kept (" + [hf("clientRow", "hang"), hf("DIV.onclick", "hang")].join(",") + ")");
  ok(hf("PostStep") === "PostStep", "other events' stacks keep component names as before (" + hf("PostStep") + ")");
  ok(t({ foreign_other: "12" }).foreign_other === "12" && !t({ foreign_other: "1000" }).foreign_other && !t({ foreign_other: "tds01" }).foreign_other, "foreign_other: a count only");
}

// ---- tally-ingest's failed computer-key lookup (Sentry FINCOM-CLOUD-STAGING-E, 04-Dec-2026: a "Signal timed out." that
// could not be told apart because the lookup's tags were dropped): the real lookupTags() result passes through scrubEvent
// with all four tags kept, each only in its own exact shape (no free text, no other value)
{
  const G = await import(path.join(ROOT, "server", "tally-cloud", "dbgateway.js"));
  const lt = (tags) => S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", level: "error", release: "tally-ingest-2.4.0",
    exception: { values: [{ type: "TimeoutError", value: "Signal timed out." }] }, tags: { where: "device_lookup", ...tags } }).tags || {};
  const cases = [
    { tries: 2, served: 1, ageMs: 21000, warmDone: true },
    { tries: 1, served: 0, ageMs: 4000, warmDone: false },
    { tries: 0, served: 3, ageMs: 600000, warmDone: true },
    { tries: 3, served: 0, ageMs: 59999, warmDone: false },
  ];
  for (const c of cases) {
    const real = G.lookupTags(c), out = lt(real);
    ok(["tries", "isolate", "isolate_age", "warm_up"].every((k) => out[k] === real[k]) && out.where === "device_lookup",
      "a failed lookup's tags kept (" + JSON.stringify(real) + " -> " + JSON.stringify(out) + ")");
  }
  const bad = [
    { tries: "4" }, { tries: "10" }, { tries: "02" }, { tries: "1 " }, { tries: "ALPHA" }, { tries: "-1" },
    { isolate: "hot" }, { isolate: "Warm" }, { isolate: "warm fresh" }, { isolate: "Mehta Traders" },
    { isolate_age: "<5s" }, { isolate_age: "12s" }, { isolate_age: ">=60s " }, { isolate_age: "60000" },
    { warm_up: "yes" }, { warm_up: "Done" }, { warm_up: "pending: 27AAAPZ9999Z1Z5" }, { warm_up: "" },
  ].filter((b) => Object.keys(lt(b)).some((k) => k !== "where"));
  ok(bad.length === 0, "a lookup tag of any other value dropped" + (bad.length ? " (kept: " + JSON.stringify(bad) + ")" : ""));
  const full = S.scrubEvent({ event_id: "0123456789abcdef0123456789abcdef", tags: { where: "device_lookup", ...G.lookupTags({ tries: 2, served: 1, ageMs: 21000, warmDone: true }) } });
  ok(shape(full).length === 0, "a failed lookup's event carries only allowed fields (" + JSON.stringify(shape(full)) + ")");
}

console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
