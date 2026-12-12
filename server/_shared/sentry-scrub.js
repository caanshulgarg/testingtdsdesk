// The one Sentry scrubber: every event and breadcrumb FinCom sends to Sentry goes through it (the app's beforeSend and
// beforeBreadcrumb, app/src/sentry.js; tally-ingest's reports, server/_shared/sentry.ts). The bridge (Go) has the same rules
// in bridge-go/crash.go. Plain JavaScript with no imports, so the app's build, Deno and Node's tests load it unchanged.
//
// The owner's conditions (08-Oct-2026, docs/sentry.md): no business data leaves. An ALLOW-LIST: an event is rebuilt from
// the few fields known to be safe, and every text in it is cut down to words known to be safe:
//   - the error's type (an error class name, else "Error") and its message, scrubbed (scrubText);
//   - the stack trace: each frame's file (no query, hash or user folder), function, line and column;
//   - release, environment (always "staging"), platform, level, time, event id;
//   - tags: the page's NAME (route, never its parameters), a random per-install id, and a few fixed code names;
//   - the browser (User-Agent) or the runtime / OS name and version;
//   - breadcrumbs: navigation between named pages, and console errors (scrubbed) only.
// Everything else (extra, other contexts, request bodies, query strings, cookies, user email / name / IP, fingerprints,
// modules, attachments, replays, feedback, spans) is dropped.

export const SENTRY_ENVIRONMENT = "staging";
// next-fix-block2s (review M1): the marks well-known browser extensions put on a page's <html>/<body> (an attribute or an
// element of their own), lower-case, each a prefix of the name: Grammarly (data-gr-, data-new-gr-, data-gramm, grammarly-),
// LanguageTool (data-lt-), Dark Reader (data-darkreader-), ColorZilla (cz-shortcut-listen), LastPass (data-lastpass-),
// Dashlane (data-dashlane-), 1Password (data-1p-), Bitwarden (data-bitwarden-, bitwarden-), UI.Vision (data-kantu),
// QuillBot (data-qb-), Chrome on iOS (__gcrweb), Microsoft Editor (data-ms-editor), Keeper (data-keeper-), NordPass
// (data-np-), Honey (data-honey-), ad blockers (data-adblock), Loom (loom-). The hang reporter sends only these entries
// (the entry itself, never the name found: a name can carry a computer's or a login's name) and a count of the rest
export const FOREIGN_MARKS = ["data-gr-", "data-new-gr-", "data-gramm", "grammarly-", "data-lt-", "data-darkreader-", "cz-shortcut-listen",
  "data-lastpass-", "data-dashlane-", "data-1p-", "data-bitwarden-", "bitwarden-", "data-kantu", "data-qb-", "__gcrweb", "data-ms-editor",
  "data-keeper-", "data-np-", "data-honey-", "data-adblock", "loom-"];
// next-fix-block2s (review of 07f485ee4, low 1): what started a long script (Long Animation Frames' invoker, tag "invoker"):
// kept only when its first part is one of these browser names (an element's tag in capitals, a timer, a request, a
// window or document), so a page's own element name kept in its case ("AlphaTraders.onclick") can never pass
export const INVOKER_HEADS = ["TimerHandler", "FrameRequestCallback", "IdleRequestCallback", "Window", "Document", "MessagePort", "IDBRequest",
  "IDBOpenDBRequest", "IDBTransaction", "IDBDatabase", "XMLHttpRequest", "FileReader", "WebSocket", "Worker", "BroadcastChannel", "MediaQueryList",
  "Response", "Promise", "ResizeObserver", "MutationObserver", "IntersectionObserver", "PerformanceObserver", "EventSource", "AbortSignal",
  "FontFaceSet", "Notification", "ServiceWorkerContainer", "HTMLElement", "Element", "Image",
  "A", "ABBR", "ARTICLE", "ASIDE", "AUDIO", "B", "BODY", "BUTTON", "CANVAS", "DD", "DETAILS", "DIALOG", "DIV", "DL", "DT", "EM", "FIELDSET", "FOOTER",
  "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HTML", "I", "IFRAME", "IMG", "INPUT", "LABEL", "LI", "LINK", "MAIN", "MENU", "NAV", "OL",
  "OPTION", "P", "PRE", "SCRIPT", "SECTION", "SELECT", "SMALL", "SPAN", "STRONG", "SUMMARY", "SVG", "TABLE", "TBODY", "TD", "TEXTAREA", "TH",
  "THEAD", "TR", "UL", "VIDEO"];
// review of 942e79edb (low 3): and each part after it one of these: "on" and a browser event's type, or a timer's, a
// callback's or a promise's name, so a made-up member ("DIV.onRaviKumar", "TimerHandler:RaviKumar") never passes
export const INVOKER_MEMBERS = new Set(("setTimeout setInterval requestAnimationFrame requestIdleCallback queueMicrotask callback then catch finally " +
  "fetch json text blob arrayBuffer formData clone read decode play close open send postMessage resolve reject observe " +
  ["click dblclick auxclick contextmenu mousedown mouseup mousemove mouseover mouseout mouseenter mouseleave wheel",
   "pointerdown pointerup pointermove pointerover pointerout pointerenter pointerleave pointercancel gotpointercapture lostpointercapture",
   "touchstart touchend touchmove touchcancel keydown keyup keypress input beforeinput change submit reset invalid select selectionchange",
   "focus blur focusin focusout scroll scrollend resize load loadend loadstart error abort timeout progress readystatechange",
   "success complete upgradeneeded blocked versionchange message messageerror open close cancel toggle",
   "visibilitychange beforeunload unload pagehide pageshow popstate hashchange storage online offline",
   "copy cut paste drag dragstart dragend dragover dragenter dragleave drop compositionstart compositionupdate compositionend",
   "animationstart animationend animationiteration transitionstart transitionend transitionrun transitioncancel",
   "play pause ended canplay canplaythrough loadeddata loadedmetadata timeupdate volumechange seeking seeked waiting playing",
   "slotchange loadingdone loadingerror controllerchange updatefound statechange DOMContentLoaded"].join(" ").split(" ").map((x) => "on" + x).join(" ")).split(" "));
export const invokerOk = (v) => typeof v === "string" && /^[A-Z][A-Za-z0-9]*(?:[.:][A-Za-z]+){1,3}$/.test(v) && INVOKER_HEADS.includes(v.split(/[.:]/)[0])
  && v.split(/[.:]/).slice(1).every((m) => INVOKER_MEMBERS.has(m));
// review of 942e79edb (low 4): a long script's function name in a hang report (the browser's sourceFunctionName, tag
// "script" and the stack): a name in an invoker's shape (Name.member) only as an invoker; else each dotted part a code
// name (camelCase), a known word or a short minified name, never a free CamelCase name (a person's or a firm's name,
// "RaviKumar"), which other events' stacks keep as a component's name
export const hangFuncOk = (fn) => {
  if (typeof fn !== "string" || !fn || fn.length > 60) return false;
  if (/^[A-Z][A-Za-z0-9]*[.:]/.test(fn)) return invokerOk(fn);
  return /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(fn) && fn.split(".").every((p) => /^[\w$]{1,3}$/.test(p) || safeWord(p));
};

// ---- the words of an error. Each word is kept only when it is a known word of error messages, a short number, a known
// acronym or product name, an error class name, or a code name (camelCase, snake_case, a.b.c). Anything else - names,
// GSTINs, PANs, amounts, bill numbers, emails, addresses, ids, file names, Tally XML - becomes "…".
const WORDS = new Set((
  "a an the of to in on at by for from with without into onto as is are was were be been being not no nor and or but if " +
  "then else than this that these those it its it's can cannot can't could couldn't would should must may might will won't " +
  "do does did done don't doesn't didn't has have had having get got set unset new old same other another any all each every " +
  "some none only also just still yet again already more less most least too very there here when where which what who why how " +
  "read reading write writing call called calling load loaded loading parse parsing open opened close closed send sent sending " +
  "receive received fetch fetched fetching request requested response responded reply answer answered find found " +
  "undefined null nan true false infinity object objects array arrays string strings number numbers function functions " +
  "property properties method methods value values key keys type types index item items element elements node nodes " +
  "argument arguments parameter parameters variable variables constructor prototype instance class module modules " +
  "token tokens character characters input output end start position line lines column columns field fields " +
  "length size count limit maximum minimum max min range offset depth stack frame frames level levels " +
  "error errors exception exceptions failed failure fail fails failing invalid valid unexpected expected unknown missing " +
  "unable allowed permitted denied refused rejected blocked aborted abort aborts timeout timed out exceeded overflow " +
  "network connection connect connected disconnected reset refused unreachable offline online server client browser " +
  "permission permissions access unauthorized forbidden authentication authenticated session expired " +
  "defined declared initialized initialised assign assigned assignment constant reference iterable callable " +
  "syntax json html xml http https url uri script scripts resource resources chunk chunks dynamically imported import " +
  "export exports default promise promises async await rejection unhandled handled uncaught caught throw thrown " +
  "quota storage database table tables column row rows relation constraint violates violated duplicate unique primary " +
  "schema cache query queries rpc exist exists does doesn't support supported unsupported operation operations " +
  "memory internal external panic runtime nil pointer dereference slice bounds out channel closed goroutine goroutines deadlock " +
  "map maps concurrent iteration conversion interface converted division zero integer divide address addresses capacity " +
  "asleep writes reads signal segmentation violation fault " +
  "page pages screen screens part drawn draw render rendering shown show component components hook hooks " +
  "bill bills ledger ledgers bank statement statements entry entries voucher vouchers posting postings post posted " +
  "company companies party parties upload uploads uploaded file files document documents report reports book books " +
  "sync line queue queued job jobs bridge cloud computer device beat heartbeat recorder lease guard state step " +
  "day days month months year years period list lists name names id ids number amount amounts date dates tax " +
  "please try retry later now again ok yes because while during after before since until via per"
).split(/\s+/));
// written in capitals: acronyms and product names, kept as written
const NAMES = new Set(["JSON", "HTML", "XML", "HTTP", "HTTPS", "URL", "URI", "API", "DOM", "CSS", "SQL", "RPC", "JWT", "UUID", "ID", "OK", "NaN",
  "CORS", "TLS", "SSL", "TCP", "DNS", "GST", "TDS", "PDF", "CSV", "IST", "UTF", "EOF", "IO", "OS", "PGRST", "TypeScript", "JavaScript",
  "FinCom", "Tally", "TallyPrime", "React", "Supabase", "Deno", "Chrome", "Firefox", "Safari", "Edge", "Windows", "Linux", "Go",
  "Sentry", "Postgres", "PostgreSQL", "WebSocket", "Promise", "Object", "Array", "String", "Number", "Function", "Symbol", "Date",
  "Map", "Set", "Response", "Request", "Headers", "Blob", "File", "Storage", "Worker", "Element", "Node", "Document", "Window"]);
const ERROR_CLASS = /^[A-Z][A-Za-z]{0,40}(Error|Exception)$/;
// a code name (release-240 review M3: only code identifiers, never a file or a firm's name written in lower case):
// camelCase (vendorName), a call (render(), x.map()), or a dotted name with a capital after the first part (pkg.Func,
// Books.lines); never snake_case, never all lower-case dotted words (mehta.textiles.pvt), never a file name (acme_corp.pdf);
// at most two digits, never three capitals running
const CODE = /^[a-z$][A-Za-z0-9$]*(\.[A-Za-z$][A-Za-z0-9$]*)*(\(\))?$/;
// a lower-case a.b only when b is a well-known method or property ("x.map is not a function")
const METHODS = new Set("map filter forEach reduce find findIndex some every push pop shift slice splice concat join split trim replace includes indexOf length keys values entries then catch finally json text call apply bind toString toFixed get set has add delete clear close open send read write".split(" "));
const FILE_EXT = new Set("pdf xls xlsx xlsm csv tsv xml json txt doc docx zip rar png jpg jpeg gif webp heic tif tiff bmp htm html eml msg ods odt pptx ppt".split(" "));
const codeName = (w) => {
  if (w.length > 60 || !CODE.test(w) || (w.match(/\d/g) || []).length > 2 || /[A-Z]{3}/.test(w)) return false;
  const call = w.endsWith("()"), parts = (call ? w.slice(0, -2) : w).split(".");
  if (FILE_EXT.has(parts[parts.length - 1].toLowerCase())) return false;
  if (parts.length === 1) return call || /[A-Z]/.test(parts[0]);
  return call || parts.some((p) => /[A-Z]/.test(p)) || (parts.length === 2 && METHODS.has(parts[1]));
};
function safeWord(w) {
  if (/^\d{1,2}$/.test(w)) return true;
  if (WORDS.has(w)) return true;
  if (/^[A-Z][a-z']+$/.test(w) && WORDS.has(w.toLowerCase())) return true;   // the first word of a sentence
  if (NAMES.has(w)) return true;
  if (ERROR_CLASS.test(w)) return true;
  return codeName(w);
}
const LEAD = /^[(\[{'"“‘`<]+/, TRAIL = /[)\]}'"”’`>:;,.!?]+$/;
// the text of an error, scrubbed. Never longer than max characters
export function scrubText(s, max = 300) {
  if (s == null) return "";
  let t;
  try { t = typeof s === "string" ? s : String(s); } catch { return "…"; }
  t = t.slice(0, 4000);
  // Tally's XML, or any markup: never its content
  t = t.replace(/<[^>]{0,400}>/g, " … ");
  const out = t.split(/\s+/).filter(Boolean).map((tok) => {
    const lead = (tok.match(LEAD) || [""])[0];
    const rest = tok.slice(lead.length);
    const trail = (rest.match(TRAIL) || [""])[0];
    const core = rest.slice(0, rest.length - trail.length);
    if (!core) return /^[(\[{)\]}:;,.!?'"“”‘’`-]+$/.test(tok) ? tok : "…";
    // quotes and brackets around a kept word stay; a dropped word drops them too
    return safeWord(core) ? lead + core + trail : "…" + (/^[:;,.]+$/.test(trail) ? trail : "");
  }).join(" ");
  // runs of dropped words become one
  const joined = out.replace(/…[:;,.]?(?:\s+…[:;,.]?)+/g, "…").replace(/\s+/g, " ").trim();
  return joined.length > max ? joined.slice(0, max - 1) + "…" : joined;
}

// an error's type: an error class name, else "Error"
export function scrubType(t) { return typeof t === "string" && ERROR_CLASS.test(t) ? t : (t === "Error" ? "Error" : "Error"); }

// a page's NAME (never its parameters): view/tab, words of code only; anything else "other"
const ROUTE = /^[a-z][A-Za-z0-9]{0,30}(\/[a-z][A-Za-z0-9]{0,30}){0,2}$/;
export function scrubRoute(r) { return typeof r === "string" && ROUTE.test(r) && !/[A-Z]{3}/.test(r) ? r : "other"; }

// an id in a path: long, or mixing letters and digits (a uuid, a client id), or a GSTIN / PAN
const looksId = (seg) => seg.length > 24 || /^[0-9a-f-]{16,}$/i.test(seg) || (/\d/.test(seg) && /[a-z]/i.test(seg) && seg.length >= 8 && !/\.(js|mjs|jsx|ts|tsx|go|css|json|html|map)$/.test(seg)) ||
  /^\d{3,}$/.test(seg) || !/^[A-Za-z0-9._-]+$/.test(seg);
// an address: scheme, host and path; no user, password, query or hash; ids in the path become ":id". Only http(s)
export function scrubUrl(u) {
  if (typeof u !== "string") return "";
  let x;
  try { x = new URL(u); } catch { return ""; }
  if (x.protocol !== "http:" && x.protocol !== "https:") return "";
  const path = x.pathname.split("/").map((seg) => (seg === "" ? "" : looksId(decodeURIComponentSafe(seg)) ? ":id" : seg)).join("/");
  return x.protocol + "//" + x.host + path;
}
function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch { return s; } }

// a stack frame's file: a script's address (scrubUrl), or the last two parts of a code file's path (never the folders,
// which may carry a Windows user's name); anything else "?"
const CODE_FILE = /\.(js|mjs|cjs|jsx|ts|tsx|go)$/;
function scrubFile(f) {
  if (typeof f !== "string" || !f) return "?";
  if (f === "<anonymous>" || f === "native" || f === "[native code]") return f;
  if (/^https?:\/\//.test(f)) { const u = scrubUrl(f); return u && (CODE_FILE.test(u) || u.endsWith("/")) ? u : "?"; }
  const parts = f.replace(/^file:\/\//, "").split(/[\\/]+/).filter(Boolean);
  const last = parts.slice(-2).filter((p) => /^[A-Za-z0-9._-]{1,80}$/.test(p) && !looksId(p) || CODE_FILE.test(p));
  const name = parts[parts.length - 1] || "";
  if (!CODE_FILE.test(name) || !/^[A-Za-z0-9._-]{1,80}$/.test(name)) return "?";
  return (last.length === 2 && !/^(users|home|documents and settings)$/i.test(last[0]) ? last[0] + "/" : "") + name;
}
// a function's name: "async " / "new " and dotted parts, each a code name, a known word or name, a class or component
// name with two capitals or more (PostStep, DocqPanel), or a minified name (at most 3 characters)
const FUNC = /^(?:(?:async|new) )?([A-Za-z_$][\w$]*(?:\.(?:<anonymous>|<computed>|[A-Za-z_$][\w$]*))*)(?: \[as ([A-Za-z_$][\w$]*)\])?$/;
const funcPart = (p) => p === "<anonymous>" || p === "<computed>" || p.length <= 3 || safeWord(p) || (/^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)+$/.test(p) && p.length <= 40);
function scrubFunc(fn) {
  const m = typeof fn === "string" && fn.length <= 80 ? fn.match(FUNC) : null;
  return m && m[1].split(".").every(funcPart) && (!m[2] || funcPart(m[2])) ? fn : "?";
}
export function scrubFrame(f) {
  if (!f || typeof f !== "object") return null;
  const o = { filename: scrubFile(f.filename || f.abs_path), function: scrubFunc(f.function) };
  // a Go package path (fincom/bridge, github.com/getsentry/sentry-go): never a folder on a disk
  if (typeof f.module === "string" && /^[a-z][a-z0-9._-]*(\/[A-Za-z0-9._-]+){0,4}$/.test(f.module) && f.module.length <= 80) o.module = f.module;
  if (Number.isInteger(f.lineno) && f.lineno >= 0) o.lineno = f.lineno;
  if (Number.isInteger(f.colno) && f.colno >= 0) o.colno = f.colno;
  if (typeof f.in_app === "boolean") o.in_app = f.in_app;
  return o;
}

// ---- breadcrumbs: navigation between named pages, and console errors (their words scrubbed, never their arguments)
export function scrubBreadcrumb(b) {
  if (!b || typeof b !== "object") return null;
  const ts = typeof b.timestamp === "number" ? b.timestamp : undefined;
  if (b.category === "navigation") {
    const d = b.data || {}, from = scrubRoute(d.from), to = scrubRoute(d.to);
    if (to === "other") return null;
    return { type: "navigation", category: "navigation", timestamp: ts, data: { from, to } };
  }
  // 18-Oct-2026: Books › From Tally's steps (tallyCrumb, src/js/23): a step's code name and these fields only, each its
  // own shape (sizes in MB, a kind, yes/no, piece numbers, a state, and a scrubbed reason); never a file's name or content
  if (b.category === "fromtally") {
    const step = typeof b.message === "string" && /^[a-z][a-z_]{0,30}$/.test(b.message) ? b.message : null;
    if (!step) return null;
    const d = b.data || {}, data = {};
    const int = (v) => (typeof v === "number" && isFinite(v) && v >= 0 && v < 1e7 ? Math.round(v) : undefined);
    if (int(d.size_mb) !== undefined) data.size_mb = int(d.size_mb);
    if (d.kind === "xml" || d.kind === "other") data.kind = d.kind;
    if (typeof d.ready === "boolean") data.ready = d.ready;
    if (typeof d.pieces === "boolean") data.pieces = d.pieces; else if (int(d.pieces) !== undefined) data.pieces = int(d.pieces);
    if (int(d.piece) !== undefined) data.piece = int(d.piece);
    if (int(d.of) !== undefined) data.of = int(d.of);
    if (["started", "piece", "done", "skipped", "failed"].includes(d.state)) data.state = d.state;
    if (typeof d.reason === "string" && d.reason) data.reason = scrubText(d.reason, 160);
    return { type: "default", category: "fromtally", timestamp: ts, message: step, data };
  }
  // 19-Oct-2026 (round 90): a screen's file that did not come (app/src/staleChunk.js): the step and the file's NAME only
  // (Books-CE9NmnME.js: a build's file, never a client's), nothing else
  if (b.category === "chunk") {
    const step = typeof b.message === "string" && /^[a-z][a-z_]{0,30}$/.test(b.message) ? b.message : null;
    const f = b.data && b.data.file;
    if (!step) return null;
    return { type: "default", category: "chunk", timestamp: ts, message: step, data: { file: CHUNK_FILE(f) || "unknown" } };
  }
  // next-hang-watch (04-Nov-2026): what was clicked, by its code name only (the data-* attribute's name, never its text or
  // value), and the page's NAME, for a page that blocked (app/src/hangWatch.js)
  if (b.category === "ui") {
    const what = typeof b.message === "string" && /^[a-z][a-z0-9-]{0,40}$/.test(b.message) ? b.message : null;
    if (!what) return null;
    return { type: "default", category: "ui", timestamp: ts, message: what, data: { route: scrubRoute((b.data || {}).route) } };
  }
  if (b.category === "console" && b.level === "error") return { type: "default", category: "console", level: "error", timestamp: ts, message: scrubText(b.message, 200) };
  return null;
}

// a file of the app's build by its name only: letters, digits, - _ . and .js/.mjs/.css (app/src/staleChunk.js)
const CHUNK_FILE = (v) => (typeof v === "string" && /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,79}\.(?:m?js|css)$/.test(v) && !/[A-Z]{5}\d{4}[A-Z]/.test(v) ? v : undefined);
// ---- a browser's own message the scrubber cannot keep, by its code name (Sentry FINCOM-APP-STAGING-E: "ResizeObserver loop
// completed with undelivered notifications." came as "… with …"). The WHOLE message must be one of these words (an
// "Uncaught " in front and a full stop after allowed), so nothing else can ride along; the code is fixed text, never data
const KNOWN_MESSAGES = [
  [/^(?:uncaught )?(?:error: )?resizeobserver loop completed with undelivered notifications\.?$/i, "resizeObserverLoop"],
  [/^(?:uncaught )?(?:error: )?resizeobserver loop limit exceeded\.?$/i, "resizeObserverLoop"],
];
const MSG_CODES = new Set(KNOWN_MESSAGES.map((k) => k[1]));
// next-fix-sentry-noise (14-Nov-2026): the browser's own notice that a ResizeObserver's work went to the next frame (Safari's
// words above) is no error of the page and says nothing: such an event is dropped, never sent (scrubEvent returns null)
const DROP_CODES = new Set(["resizeObserverLoop"]);
export function messageCode(m) {
  if (typeof m !== "string" || m.length > 200) return "";
  const t = m.trim();
  for (const [re, code] of KNOWN_MESSAGES) if (re.test(t)) return code;
  return "";
}
// ---- tags: these keys only, each with its own shape
const TAGS = {
  msg_code: (v) => (MSG_CODES.has(v) ? v : undefined),               // FINCOM-APP-STAGING-E: a known browser message's code name
  chunk: (v) => CHUNK_FILE(v) || (v === "unknown" ? v : undefined),           // round 90: a screen's file that did not come
  route: (v) => (scrubRoute(v) === v ? v : undefined),
  install: (v) => (/^[0-9a-f]{32}$/.test(v) ? v : undefined),       // the random per-install id
  firm: (v) => (/^[0-9a-f]{12}$/.test(v) ? v : undefined),          // a hash of the firm's id, never the id
  kind: (v) => (/^[a-z][a-z_]{0,30}$/.test(v) || v === "assistant-mismatch" || v === "user-report" ? v : undefined),     // tally-ingest's request kind (beat, posts_update, ...); FinCom Assistant's two
  // FinCom Assistant's mismatch events (13-Oct-2026): the book tool (a code name) and the firm and client as hashes, never ids
  tool: (v) => (/^[a-z][a-z0-9_]{0,40}$/.test(v) ? v : undefined),
  firm_id: (v) => (/^[0-9a-f]{12}$/.test(v) ? v : undefined),
  client_id: (v) => (/^[0-9a-f]{12}$/.test(v) ? v : undefined),
  // a fixed place in the code: a snake_case name (light_check, tally_ingest: set by the code, never data; release-240 M3
  // keeps snake_case out of free text only), or words the scrubber keeps
  where: (v) => (/^[a-z]+(?:_[a-z]+){0,3}$/.test(v) || (/^[a-z][a-z0-9_ .:-]{0,60}$/.test(v) && scrubText(v) === v) ? v : undefined),
  guard: (v) => (/^[A-Za-z][A-Za-z0-9 ']{0,40}$/.test(v) && (scrubText(v) === v || (/^[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*$/.test(v) && !/[A-Z]{3}/.test(v))) ? v : undefined),   // a part of the page
  mode: (v) => (/^[a-z]{1,12}$/.test(v) ? v : undefined),
  // next-hang-watch (04-Nov-2026): a page that blocked (app/src/hangWatch.js): the build's id and how long, in ms
  build: (v) => (/^[a-z0-9]{6,12}-[0-9a-f]{6}$/.test(v) || v === "dev" ? v : undefined),
  ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  // next-tally-table (04-Nov-2026): what a "Page blocked" ran: whether the page was seen, the last thing clicked (its code
  // name, as the ui breadcrumbs) and the seconds since, the long frames counted, and the longest script as the build's file
  // name and the function's code name (Tally-Ab12.js:clientRow); nothing else
  vis: (v) => (v === "seen" || v === "hidden" ? v : undefined),
  last_ui: (v) => (/^[a-z][a-z0-9-]{0,40}$/.test(v) ? v : undefined),
  ui_s: (v) => (/^[0-9]{1,7}$/.test(v) ? v : undefined),
  // next-fix-freezes-4: the control pressed (app/src/hangWatch.js ctlName): its tag, an input's type, an id of letters only
  // (one with a hyphen or a digit can carry a code: left out), the name of a data-* attribute: "button[data-bank-post]", "input:checkbox#selAll"; never a value or a word
  ui_el: (v) => (/^[a-z][a-z0-9]{0,15}(?::[a-z-]{1,20})?(?:#[A-Za-z]{1,24})?(?:\[data-[a-z][a-z0-9-]{0,40}\])?$/.test(v) ? v : undefined),
  frames: (v) => (/^[0-9]{1,3}$/.test(v) ? v : undefined),
  // hang-tally-sync (FINCOM-APP-STAGING-G): how the blocked frame's time was spent, in ms, and the code name of what started
  // its longest script (TimerHandler:setTimeout, IDBRequest.onsuccess, DIV.onclick)
  render_ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  style_ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  script_ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  other_ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  invoker: (v) => (invokerOk(v) ? v : undefined),   // a browser's code name only (INVOKER_HEADS), never an address or a page's own name
  // next-fix-block2s (FINCOM-APP-STAGING-K): the frame's synchronous waits inside scripts (pauseDuration) and forced layout,
  // in ms; how many scripts it listed; the longest one's own ms and character in its file; the app's own ms in it
  // (FinComNav.go's callback); a verdict, one of four words; the code names of what the app did not put on <html>/<body>
  pause_ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  layout_ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  scripts: (v) => (/^[0-9]{1,3}$/.test(v) ? v : undefined),
  top_ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  pos: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  own_ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  cause: (v) => (/^(pause|unlisted|script|render)$/.test(v) ? v : undefined),
  // (review low 4) the longest script was the Sentry chunk's wrapper round a handler added after it loaded (the time is
  // the handler's, inside the wrapper): one fixed word
  top_in: (v) => (v === "sentry" ? v : undefined),
  // (review M1) entries of FOREIGN_MARKS only, at most 6; the rest only counted
  foreign: (v) => { const l = v.split(","); return l.length <= 6 && l.every((x) => FOREIGN_MARKS.includes(x)) ? v : undefined; },
  foreign_other: (v) => (/^[0-9]{1,3}$/.test(v) ? v : undefined),
  // next-fix-reports-freeze: a page drawn again and again with no one touching it (where loop): its drawings a second, and
  // the ms they took in all
  draws_s: (v) => (/^[0-9]{1,4}$/.test(v) ? v : undefined),
  draw_ms: (v) => (/^[0-9]{1,8}$/.test(v) ? v : undefined),
  // review of 2c14ce5cf (low 1): a part after the file name in an invoker's shape (Name.member) passes only as the invoker tag does
  script: (v) => { const i = typeof v === "string" ? v.indexOf(":") : -1, f = i > 0 ? v.slice(i + 1) : "";
    return i > 0 && CHUNK_FILE(v.slice(0, i)) && (f === "?" || hangFuncOk(f)) ? v : undefined; },
  // FinCom Assistant's failed turn (Sentry FINCOM-CLOUD-STAGING-1): where in the turn, the API's HTTP status and error
  // type, the model asked for, the API's request id (for Anthropic's support), the database's error code (SQLSTATE or
  // PostgREST's). Codes only, each its own shape
  step: (v) => (/^[a-z][a-z_]{0,30}$/.test(v) ? v : undefined),
  status: (v) => (/^[1-5][0-9]{2}$/.test(v) ? v : undefined),
  api_error: (v) => (/^[a-z][a-z_]{0,40}$/.test(v) ? v : undefined),
  model: (v) => (/^claude-[a-z0-9-]{1,40}$/.test(v) ? v : undefined),
  request_id: (v) => (/^req_[A-Za-z0-9]{8,40}$/.test(v) ? v : undefined),
  db_code: (v) => (/^([0-9A-Z]{5}|PGRST[0-9]{3})$/.test(v) ? v : undefined),
  // tally-ingest's failed computer-key lookup (server/tally-cloud/dbgateway.js lookupTags; Sentry FINCOM-CLOUD-STAGING-E,
  // 04-Dec-2026): how many tries, whether this copy had answered a lookup before, how long it had run, its warm-up's state.
  // Exactly these values, nothing else
  tries: (v) => (/^[0-3]$/.test(v) ? v : undefined),
  isolate: (v) => (v === "warm" || v === "fresh" ? v : undefined),
  isolate_age: (v) => (v === "<10s" || v === "<60s" || v === ">=60s" ? v : undefined),
  warm_up: (v) => (v === "done" || v === "pending" ? v : undefined),
};
const CONTEXT_VALUE = /^[A-Za-z0-9 ._()+\/-]{1,80}$/;
const LEVELS = ["fatal", "error", "warning", "info", "debug"], PLATFORMS = ["javascript", "node", "go", "other"];
const RELEASE = /^[a-z][a-z-]{1,30}-[A-Za-z0-9._+-]{1,40}$/;

// the Claude API's own error message, for FinCom Assistant's failed turn only (Sentry FINCOM-CLOUD-STAGING-2): it names the
// parameter the API refused ("tools: 35 strict tools ..."), which a code alone cannot. Kept: the API's words and parameter
// paths. Dropped: anything quoted (a value echoed back), e-mails, numbers of 4 digits or more, PAN/GSTIN-like tokens and
// any word in capitals (a name), so nothing of a client's data can pass even if the API echoes part of the request.
const API_WORDS_KEPT = new Set(["JSON", "API", "HTTP", "HTTPS", "URL", "URI", "ID", "OK", "SDK", "TTL", "MCP"]);
export function scrubApiMessage(m) {
  if (typeof m !== "string" || !m) return "";
  let t = m.slice(0, 600).replace(/(["'`\u201c\u2018])[^"'`\u201d\u2019]{0,400}(["'`\u201d\u2019])/g, "…");
  t = t.split(/\s+/).filter(Boolean).map((w) => {
    if (/@/.test(w) || /\d{4,}/.test(w) || /[A-Z]{5}\d{4}[A-Z]/.test(w) || /\d{2}[A-Z]{5}\d{4}/.test(w)) return "…";
    const core = w.replace(/[^A-Za-z]/g, "");
    if (/[A-Z]{3,}/.test(w) && !API_WORDS_KEPT.has(core)) return "…";
    return /^[A-Za-z0-9_.,:;()\[\]{}<>=\/+\-|…]+$/.test(w) ? w : "…";
  }).join(" ").replace(/…(?:\s*…)+/g, "…");
  return t.length > 300 ? t.slice(0, 299) + "…" : t;
}

// an event, rebuilt from the allowed fields only; null when it is not an error event (a replay, feedback, transaction...)
export function scrubEvent(e) {
  if (!e || typeof e !== "object" || Array.isArray(e)) return null;
  if (e.type && e.type !== "event" && e.type !== "error") return null;
  const o = {};
  if (typeof e.event_id === "string" && /^[0-9a-f]{32}$/.test(e.event_id)) o.event_id = e.event_id;
  if (typeof e.timestamp === "number") o.timestamp = e.timestamp;
  o.platform = PLATFORMS.includes(e.platform) ? e.platform : "other";
  o.level = LEVELS.includes(e.level) ? e.level : "error";
  if (typeof e.release === "string" && RELEASE.test(e.release)) o.release = e.release;
  o.environment = SENTRY_ENVIRONMENT;
  const hang = !!(e.tags && e.tags.kind === "hang");
  const vals = (e.exception && Array.isArray(e.exception.values) ? e.exception.values : []).slice(-5).map((v) => {
    const x = { type: scrubType(v && v.type), value: scrubText(v && v.value) };
    if (v && v.mechanism && typeof v.mechanism === "object") x.mechanism = { type: /^[a-z][a-zA-Z0-9_.]{0,40}$/.test(v.mechanism.type) ? v.mechanism.type : "generic", handled: v.mechanism.handled !== false };
    // review of 942e79edb (low 4): a hang report's stack is its long scripts: their function names checked as the tag "script"'s
    const fr = v && v.stacktrace && Array.isArray(v.stacktrace.frames) ? v.stacktrace.frames.slice(-50).map((f) => { const o = scrubFrame(f);
      if (o && hang) o.function = f && hangFuncOk(f.function) ? f.function : "?"; return o; }).filter(Boolean) : [];
    if (fr.length) x.stacktrace = { frames: fr };
    return x;
  });
  if (vals.length) o.exception = { values: vals };
  const msg = typeof e.message === "string" ? e.message : e.message && typeof e.message === "object" ? e.message.formatted || e.message.message : e.logentry && (e.logentry.formatted || e.logentry.message);
  if (msg) o.message = scrubText(msg);
  const crumbs = (Array.isArray(e.breadcrumbs) ? e.breadcrumbs : e.breadcrumbs && Array.isArray(e.breadcrumbs.values) ? e.breadcrumbs.values : []).map(scrubBreadcrumb).filter(Boolean).slice(-30);
  if (crumbs.length) o.breadcrumbs = crumbs;
  const tags = {};
  // the code name of a known browser message (messageCode), from the words before they are scrubbed
  const code = [msg].concat((e.exception && Array.isArray(e.exception.values) ? e.exception.values : []).map((v) => v && v.value)).map(messageCode).find(Boolean);
  if (code) tags.msg_code = code;
  for (const [k, ok] of Object.entries(TAGS)) { const v = e.tags && e.tags[k]; if (typeof v === "string") { const s = ok(v); if (s !== undefined) tags[k] = s; } }
  // dropped by the primary error's own words only (the last exception value, or the message when there is none): a
  // ResizeObserver notice chained behind another error does not drop that error
  const ex = e.exception && Array.isArray(e.exception.values) ? e.exception.values : [];
  if (DROP_CODES.has(messageCode(ex.length ? ex[ex.length - 1] && ex[ex.length - 1].value : msg))) return null;
  if (Object.keys(tags).length) o.tags = tags;
  if (e.user && typeof e.user.id === "string" && /^[0-9a-f]{32}$/.test(e.user.id)) o.user = { id: e.user.id };
  if (e.request && typeof e.request === "object") {
    const r = {}, url = scrubUrl(e.request.url), ua = e.request.headers && e.request.headers["User-Agent"];
    if (url) r.url = url;
    if (typeof ua === "string" && /^[A-Za-z0-9 ._()\/;:,+-]{1,300}$/.test(ua)) r.headers = { "User-Agent": ua };
    if (Object.keys(r).length) o.request = r;
  }
  const ctx = {};
  for (const k of ["os", "runtime", "browser"]) {
    const c = e.contexts && e.contexts[k];
    if (!c || typeof c !== "object") continue;
    const x = {};
    for (const f of ["name", "version"]) if (typeof c[f] === "string" && CONTEXT_VALUE.test(c[f])) x[f] = c[f];
    if (Object.keys(x).length) ctx[k] = x;
  }
  if (Object.keys(ctx).length) o.contexts = ctx;
  // FinCom Assistant's mismatch events only: their grouping (kind, the figure's key, the tool: code names) and, in extra,
  // the mismatch row's id (a uuid) and the entries' ids (Tally GUIDs); nothing else of extra, ever
  const ak = tags.kind === "assistant-mismatch" || tags.kind === "user-report";
  if (ak && Array.isArray(e.fingerprint) && e.fingerprint.length === 3 && e.fingerprint.every((f) => typeof f === "string" && /^[a-z][a-z0-9_.\[\]-]{0,60}$/.test(f))) o.fingerprint = e.fingerprint.slice();
  // next-fix-loopwatch: a page drawn again and again by itself (app/src/hangWatch.js, where loop) is grouped by its page:
  // exactly ["hang", "loop", <the route tag as kept>], nothing else
  const fp = e.fingerprint;
  if (tags.kind === "hang" && tags.where === "loop" && tags.route && Array.isArray(fp) && fp.length === 3 && fp[0] === "hang" && fp[1] === "loop" && fp[2] === tags.route) o.fingerprint = fp.slice();
  if (ak && e.extra && typeof e.extra === "object") {
    const x = {};
    if (typeof e.extra.mismatch_id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(e.extra.mismatch_id)) x.mismatch_id = e.extra.mismatch_id;
    const ids = Array.isArray(e.extra.entry_ids) ? e.extra.entry_ids.filter((g) => typeof g === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-[0-9a-f]{8})?$/i.test(g)).slice(0, 50) : [];
    if (ids.length) x.entry_ids = ids;
    if (Object.keys(x).length) o.extra = x;
  }
  // FinCom Assistant's failed turn: the API's own message, scrubbed (scrubApiMessage), and nothing else of extra
  if (!ak && tags.where === "assistant_turn" && e.extra && typeof e.extra.api_message === "string") {
    const m = scrubApiMessage(e.extra.api_message);
    if (m) o.extra = { api_message: m };
  }
  if (ak && typeof o.message === "string") {
    const mm = typeof e.message === "string" ? e.message.match(/^(Assistant mismatch|Assistant answer reported wrong): ([a-z][a-z0-9_.\[\]]{0,60})$/) : null;
    if (mm) o.message = mm[1] + ": " + mm[2];
  }
  const sdk = e.sdk || {};
  o.sdk = { name: typeof sdk.name === "string" && /^sentry\.[a-z.]{1,40}$/.test(sdk.name) ? sdk.name : "sentry.javascript.fincom",
    version: typeof sdk.version === "string" && /^[0-9][0-9A-Za-z.+-]{0,30}$/.test(sdk.version) ? sdk.version : "0", settings: { infer_ip: "never" } };
  return o;
}
