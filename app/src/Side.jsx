// The sidebar: the open client and its areas, then all clients and help. Was renderSide() in src/js/02-the-layout.js.
// S, CO, docType, ... are the business logic's globals (legacy.js); goClient/navHome/toggleSetup are its navigation.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { subscribeChip, chipSnapshot } from "./store.js";
import { createPortal } from "react-dom";
import { FinComNav, afterPaint } from "./nav.js";
import { useDismiss } from "./parts/dismiss.js";
import { newLook, nlTree } from "./newlook/flag.js";
import { isNative } from "./native.jsx";
// Arc UI (arc-ui, 09-Oct-2026): the sidebar in Arc's look (styles/arc-shell.css): a light surface, Lucide icons as
// Arc's components use, quiet section labels, the open client as a card, and on a computer a button that folds the
// sidebar to its icons (remembered on this computer).
//
// Clean-up batch 1, "Find your way" (11-Oct-2026, the owner: "clean… anyone would love to work in FinCom"): one tree,
// in the order a CA works (bring in → work → returns → books), each item named as its page's title:
//   FIRM    Today · Compliance · Clients · Tally · Settings (People and Plan are Settings' sections) · Help
//   CLIENT  Overview / BRING IN Inbox · From Tally / WORK Purchase · Bank · Sales · Transactions / RETURNS TDS · GST /
//           BOOKS Reports · MIS · Statements (the Financial statements page) · Audit · Look up · Letters / then Client setup · All clients · Help
// On a phone the bar along the bottom keeps five: Overview · Purchase · Bank · Sales · More (Today · Compliance ·
// Clients · Tally · More on the firm's pages); More opens a sheet with everything else.
import { ArrowLeftRight, BookOpen, Building2, Cable, Calculator, ChartPie, FileSpreadsheet, LayoutTemplate, Scale, CalendarCheck, ChartColumn, CircleHelp, CloudDownload, Ellipsis, FileSearch, FileText, Inbox,
  Landmark, LayoutDashboard, Sparkles, ListChecks, Mail, PanelLeftClose, PanelLeftOpen, Percent, Plug, ReceiptText, Search, Settings, SlidersHorizontal, Sun,
  TrendingUp, Users, Video, Wallet, X } from "lucide-react";

// SHELL-10 (audit 26-Dec-2026): no two entries of one menu share an icon (Payroll, MIS, My MIS, Statements, ITR, Tally have their own)
const ICONS = { ask: Sparkles, upload: ReceiptText, today: Sun, dash: LayoutDashboard, bills: ReceiptText, bank: Landmark, sales: TrendingUp, inbox: Inbox, fromtally: CloudDownload,
  setup: SlidersHorizontal, settings: Settings, txn: ArrowLeftRight, books: BookOpen, tds: Percent, gst: FileText, reports: ChartColumn, lookup: Search,
  audit: FileSearch, letters: Mail, mymis: LayoutTemplate, mis: ChartPie, fs: FileSpreadsheet, itr: Calculator, tally: Cable, help: CircleHelp, clients: Users, compliance: CalendarCheck, more: Ellipsis, integrations: Plug, recon: Scale, meetings: Video, corp: Building2, daily: ListChecks, payroll: Wallet, taxlaw: Scale };
// each area its own colour (the owner, 09-Oct-2026: "some bright colours"), the accents of styles/arc-tokens.css
const TONES = { ask: "violet", upload: "amber", today: "amber", dash: "indigo", bills: "amber", bank: "sky", sales: "emerald", inbox: "violet", fromtally: "teal", setup: "slate",
  settings: "slate", txn: "teal", books: "violet", tds: "rose", gst: "indigo", reports: "teal", mymis: "indigo", mis: "teal", fs: "violet", itr: "rose", tally: "teal", lookup: "sky", audit: "rose", letters: "amber",
  help: "sky", clients: "indigo", compliance: "rose", more: "slate", integrations: "teal", recon: "emerald", meetings: "emerald", corp: "slate", daily: "violet", payroll: "amber", taxlaw: "violet" };

const RAIL = { Transactions: "Trans\u00ADactions", Reconciliations: "Reconcil\u00ADiations", Integrations: "Integra\u00ADtions", Compliance: "Compli\u00ADance" };
function Item({ icon, label, on, count, onClick, title, bar }) {
  const Icon = ICONS[icon] || LayoutDashboard;
  return (
    // a name a screen reader reads out (review item 34): the label, what it is for, and the count beside it
    <button className="side-link" aria-current={on ? "page" : undefined} onClick={onClick} title={title || label} data-bar={bar ? "" : undefined}
      data-side={label} aria-label={label + (title ? ": " + title : "") + (count ? ", " + count + " waiting" : "")}>
      <i className="side-chip" data-tone={TONES[icon] || "indigo"} aria-hidden="true"><Icon className="side-ic" width={16} height={16} strokeWidth={1.75} /></i>
      <span className="side-word">{label}</span>
      {/* the folded rail's words under the icon: a long word may break at its soft hyphen (t70) */}
      <span className="side-rail-word" aria-hidden="true">{RAIL[label] || label}</span>
      {count ? <span className="side-count">{count}</span> : null}
    </button>
  );
}

// next-tax-page: Tax law's badge, the changes waiting for a person (tax_changes in needs_review, migration 271): one count, asked once
// signed in; the page itself sets it again each time it loads (screens/taxlaw)
let taxAsked = false;
export function taxLawItem(on) {
  try {
    if (!(typeof Cloud === "object" && Cloud.on())) return null;
    if (!taxAsked) { taxAsked = true; Cloud.api("tax_changes?select=id&status=eq.needs_review&limit=1", { headers: { Prefer: "count=exact" }, count: true }).then((r) => { const n = typeof r === "number" ? r : (r || []).length; if (S.taxReview !== n) { S.taxReview = n; render(); } }, () => { taxAsked = false; }); }
  } catch (e) { return null; }
  return { icon: "taxlaw", label: "Tax law", on, count: S.taxReview || 0, go: () => navHome("tax-law"), title: "New tax notifications and circulars, and the rates in force" };
}

const FOLD = "fincom:sideFolded";
const meetOn = () => { try { return typeof Cloud === "object" && Cloud.on() && ["owner", "staff"].includes(String((Cloud.st && Cloud.st.role) || "")); } catch (e) { return false; } };
// the person's choice, kept in this browser (t70: never folded on its own: "only icons make the system unreadable"; folded
// is a rail with each item's words under its icon, styles/arc-shell.css)
// (the new look: folded to icons on a screen under 1400 px until the person chooses; worked out on every drawing, so it
// follows the look when the look changes (the review of 03-Dec-2026, F1: decided once, a classic look after the first
// frames kept the new look's folded menu)
const readFold = () => { try { return localStorage.getItem(FOLD); } catch (e) { return null; } };
const initials = (name) => String(name || "").replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

// the menu's items, in order: [group label or null, items]. Each item: icon, label, on, go, and optionally count, title,
// bar (one of the phone bar's four)
function tree() {
  const co = CO(), inCo = S.view === "company" && !!co, open = co || (S.coId && S.companies[S.coId]);
  const home = S.view === "home";
  const help = { icon: "help", label: "Help", on: home && S.homeTab === "help", count: typeof SUP === "object" ? SUP.counts() : 0, go: () => navHome("help") };
  if (home || !open) {
    const t = S.homeTab;
    return [[null, [
      // the firm's home page (homeTab "today"); the Inbox for all clients is opened from it ("To read"), so it lights Today too
      { icon: "today", label: "Today", on: t === "today" || t === "inbox", go: () => navHome("today"), bar: true, title: "What needs doing, every client" },
      // next-assistant (phase 1 design): what last night's checks left: questions for clients, choices, entries
      { icon: "daily", label: "Daily Check", on: t === "daily", go: () => navHome("daily"), title: "What last night's checks found" },
      { icon: "compliance", label: "Compliance", on: t === "compliance", go: () => navHome("compliance"), bar: true, title: "Returns and payments due, every client" },
      { icon: "clients", label: "Clients", on: t === "clients", go: () => navHome("clients"), bar: true },
      // next-calls-meet (23-Oct-2026; the owner: "a proper system like Meet/Zoom"): video calls and meetings, for the
      // firm's owner and staff signed in (a look-only member joins by link or code, from Today or the bell)
      ...(meetOn() ? [{ icon: "meetings", label: "Meetings", on: t === "meetings", go: () => navHome("meetings"), title: "Video calls: start one, share a link or a code, join with a code" }] : []),
      { icon: "tally", label: "Tally", on: t === "tally", go: () => { S.tallyFocus = ""; navHome("tally"); }, bar: true },
      // zoho-books (13-Oct-2026): Tally, Zoho Books and what comes next, one page (src/js/74, screens/Integrations.jsx)
      ...(Cloud.on() ? [{ icon: "integrations", label: "Integrations", on: t === "integrations", go: () => goIntegrations(""), title: "Tally, Zoho Books and other books" }] : []),
      ...[taxLawItem(t === "tax-law")].filter(Boolean),
      // People and Plan and credit are sections of Settings (and the firm menu's own items)
      { icon: "settings", label: "Settings", on: t === "rules", go: () => goSettings(null), title: "The firm's settings, people, plan and credit" },
    ]], ["sep", [help]]];
  }
  const st = open.stats || {}, mod = inCo ? docType() : "", setup = inCo && isSetupTab(S.tab), bt = inCo && S.tab === "books" ? booksTab() : "";
  const work = inCo && !setup && !["dash", "health", "clientInbox", "txn", "books"].includes(S.tab);
  // ui-tidy (13-Oct-2026; the owner: "still it is very confusing where is the client"): Clients first, in the sidebar and
  // the phone's bar, from inside a client too (was "All clients" at the foot)
  return [
    [null, [{ icon: "clients", label: "Clients", on: false, go: () => navHome("clients"), bar: true, title: "Every client: find one, open it" },
      { icon: "dash", label: "Overview", on: inCo && S.tab === "dash", go: () => goClient("dash"), bar: true, title: "Where this client stands" }]],
    // t70 (16-Oct-2026; the owner): no "Bring in": the Inbox is the top bar's tray (TopBar.jsx InboxBtn), From Tally
    // (books:import, its address kept) is reached from the Tally panel's Upload and Connect Tally's step 6
    ["Work", [
      { icon: "bills", label: "Purchase", count: st.drafts || 0, go: () => { S.cardTab = false; goClient("bills"); }, bar: true, on: (work && (mod === "bills" || (mod === "bank" && !!S.cardTab))) || /^purch-/.test(bt) },
      { icon: "bank", label: "Bank", on: work && mod === "bank" && !S.cardTab, go: () => { S.cardTab = false; goClient("bank"); }, bar: true,
        count: S.bank && S.bank.cid === open.id && !S.cardTab ? tabCounts(S.bank.rows).review : 0 },
      { icon: "sales", label: "Sales", on: work && mod === "sales", go: () => goClient("sales") },
      { icon: "txn", label: "Transactions", on: inCo && S.tab === "txn", go: () => goClient("txn"), title: "One register: purchase, sales and bank" },
      { icon: "payroll", label: "Payroll", on: bt === "payroll", go: () => goClient("books:payroll"), title: "Salary: any sheet, or typed in" },
    ]],
    ["Returns", [
      { icon: "tds", label: "TDS", on: bt === "tds", go: () => goClient("books:tds"), title: "TDS returns and the challan register" },
      { icon: "gst", label: "GST", on: bt === "gst", go: () => goClient("books:gst"), title: "GST returns" },
      // tds-layout (14-Oct-2026): TDS receivable vs 26AS, out of TDS
      { icon: "recon", label: "Reconciliations", on: bt === "recon", go: () => goClient("books:recon"), title: "TDS receivable vs 26AS" },
    ]],
    ["Books", [
      // 29-Oct-2026 (the owner: "From Tally is not visible anywhere"): the Tally page's redesign dropped Connect Tally's
      // step 6, the last way in, so From Tally (Day Book, ledger masters, trial balance) is in the sidebar again
      { icon: "fromtally", label: "From Tally", on: bt === "import", go: () => goClient("books:import"), title: "Bring in a Day Book, the ledger masters or a trial balance exported from Tally" },
      // FinCom Books (next-books-p1): one set of books for every client, read from fb_* (screens/fbooks)
      { icon: "books", label: "FinCom Books", on: bt === "fb", go: () => goClient("books:fb"), title: "Trial balance, ledgers and day book from FinCom Books" },
      { icon: "reports", label: "Reports", on: bt === "reports", go: () => goClient("books:reports") },
      { icon: "mis", label: "MIS", on: bt === "mis", go: () => goClient("books:mis"), title: "Management reports from the books" },
      // ROUND 105: the person's own MIS (templates, charts, describe in words, save and share, Excel and PDF)
      { icon: "mymis", label: "My MIS", on: bt === "mymis", go: () => goClient("books:mymis"), title: "Build your own MIS: choose the figures, add charts, save and share" },
      { icon: "fs", label: "Statements", on: bt === "fs", go: () => { S.fsTab = ""; goClient("books:fs"); }, title: "Financial statements: balance sheet, P&L, cash flow, notes and computation, linked to the trial balance" },
      // corporate (07-Nov-2026): a company's profile, e-Forms, resolutions and minutes (screens/corp, its own file)
      // Income Tax Return (next-itr): AY 2026-27, ITR-3/4/5/6 (screens/itr, its own file)
      { icon: "itr", label: "Income tax return", on: /^itr/.test(bt), go: () => goClient("books:itr"), title: "AY 2026-27: computation from the books, the CA checks, the official ITR JSON" },
      ...(FS.entityOf(open).code === "C" ? [{ icon: "corp", label: "Corporate", on: /^corp/.test(bt), go: () => goClient("books:corp") }] : []),
      // the tie-out with Tally is a tab of Audit
      { icon: "audit", label: "Audit", on: bt === "audit" || bt === "tieout", go: () => goClient("books:audit"), title: "Checks over the books, and the tie-out with Tally" },
      { icon: "lookup", label: "Look up", on: bt === "lookup", go: () => goClient("books:lookup"), title: "Any ledger, any dates (press /)" },
      { icon: "letters", label: "Letters", on: bt === "letters", go: () => goClient("books:letters"), title: "Balance confirmations and dues reminders" },
    ]],
    ["sep", [
      // S.setupList (when): opened from here, a phone shows Client setup's list first (screens/Settings.jsx); a link to Company does not
      { icon: "setup", label: "Client setup", on: setup, go: () => { if (!setup) { S.setupList = Date.now(); toggleSetup(); } }, title: "This client's company, suppliers, Tally and ledgers" },
      help,
    ]],
  ];
}

// the open client as a card: in a client, a click changes the client (F3); on a firm page it goes back to the client's
// page last shown (backToClient, src/js/52), the one way back (the Tally page's own "← Back to" link is gone)
// next-fix-back-to-client (FINCOM-APP-STAGING-K, staging 14-Nov-2026: 2,060 ms in React's click handler, last_ui
// side-client, route client/dash): the click opened the client and drew its whole page in its own task (openCompany:
// the bills' counts worked out again, refreshStats, and the page drawn twice). Now the click only says it is taken (the
// card "Opening…", the thin bar) and returns; the client is opened and drawn on the next frame (FinComNav.go, as the
// sidebar's own links). tests/run_hang_back_to_client.py
// "Opening…" stays until the client is open and drawn (Route.apply settled, its bills loaded first when they were not);
// a second click meanwhile is let go (it added a second step to the browser's history)
function ClientCard({ open, home, after }) {
  const [opening, setOpening] = useState(false), busy = useRef(false);
  const back = () => {
    if (busy.current) return;
    busy.current = true; S.firmMenu = false; S.tallyPanel = false; setOpening(true);
    const end = () => { busy.current = false; setOpening(false); };
    FinComNav.go(() => {
      let p;
      try { p = typeof backToClient === "function" ? backToClient() : openCompany(open.id).then(() => { render(); window.scrollTo(0, 0); }); }
      finally { Promise.resolve(p).then(end, end); }
    });
  };
  const go = () => { if (after) after(); if (home) back(); else openSwitcher(); };
  const label = home ? "Back to " + open.name : "Client: " + open.name + ". Change client (F3)";
  return <div className="side-client">
    <span className="side-label">Client</span>
    {/* t70: the name on one line with ▾ (change the client; its full name in the title), the GSTIN under it */}
    <button className="side-co" onClick={go} title={(home ? "Back to " : "") + open.name + (home ? "" : " · change client (F3)")} aria-label={label} aria-busy={opening || undefined} data-side-client={home ? "back" : "change"} data-opening={opening ? "" : undefined}>
      <span className="side-av" aria-hidden="true">{initials(open.name)}</span>
      <span className="side-co-words"><span className="side-co-name"><b>{open.name}</b><span className="side-co-caret" aria-hidden="true">{home ? "↩" : "▾"}</span></span><small>{opening ? "Opening…" : open.gstin || "No GSTIN"}</small></span>
    </button>
  </div>;
}

// The phone app's bar (next-mobile; the owner, 21-Dec-2026: "also include reports and ask fincom"): Today · Upload ·
// Reports · Ask FinCom · More, in the app only (the website's bar is as above). Upload and Reports open the client that is
// open (or was last); with none yet, Clients, to choose one. Ask FinCom only where the firm has switched the assistant
// on (ASST.on(): the owner's rule, it is opt-in); every other page stays in More.
function withClient(go) {
  return () => {
    if (!(S.coId && S.companies[S.coId])) { toast("Choose a client first."); navHome("clients"); return; }
    S.view = "company"; go();
  };
}
function appBar(groups, home) {
  const inCo = S.view === "company" && !home, bt = inCo && S.tab === "books" ? booksTab() : "";
  const lead = [{ icon: "today", label: "Today", on: S.view === "home" && (S.homeTab === "today" || S.homeTab === "inbox"), go: () => navHome("today") },
    { icon: "upload", label: "Upload", on: inCo && S.step === "collect", go: withClient(() => { S.tab = "invoices"; goStep("collect", "bills"); }), title: "Take a photo of a bill, or choose files" },
    { icon: "reports", label: "Reports", on: ["reports", "mis", "mymis", "fs"].includes(bt), go: withClient(() => goClient("books:reports")), title: "The client's reports" }];
  const ask = typeof ASST === "object" && ASST.on() ? [{ icon: "ask", label: "Ask FinCom", on: false, go: () => ASST.open(), title: "Ask FinCom Assistant" }] : [];
  const drop = new Set(["Today", "Reports"]);
  return [[null, lead.map((x) => ({ ...x, bar: true }))],
    ...groups.map(([g, items]) => [g, items.filter((x) => !drop.has(x.label)).map((x) => ({ ...x, bar: false }))]),
    ...(ask.length ? [[null, ask.map((x) => ({ ...x, bar: true }))]] : [])];
}

function Groups({ groups, after, phone }) {
  return groups.map(([g, items], i) => <div className="side-grp" key={i} data-group={g || undefined}>
    {g === "sep" ? <div className="side-sep" /> : g ? <div className="side-label side-group">{g}</div> : null}
    {/* stability batch 3: the click is seen to be taken (the thin bar under the top bar if the page takes over 300 ms) */}
    {items.map((x) => <Item key={x.label} {...x} bar={phone ? false : x.bar} onClick={() => { if (after) after(); FinComNav.go(x.go); }} />)}
  </div>);
}

// the phone's More: everything not in the bar, as a sheet over the page (styles/arc-shell.css; shown on a phone only)
function MoreSheet({ groups, open, home, close }) {
  // a tap on the dimmed area, Esc and Back close it (parts/dismiss.js); Esc goes no further (it left the client before)
  const sheet = useRef(null);
  useDismiss(true, sheet, close);
  return createPortal(<div className="side-sheet-wrap" data-side-sheet="">
    <button className="side-sheet-back" aria-label="Close the menu" onClick={close} />
    <div ref={sheet} className="side-sheet" role="dialog" aria-label="More">
      <div className="side-sheet-head"><b>More</b><button className="side-fold" onClick={close} aria-label="Close"><X width={16} height={16} aria-hidden="true" /></button></div>
      {open && <ClientCard open={open} home={home} after={close} />}
      {/* the rest: what the bar does not show */}
      <Groups groups={groups.map(([g, items]) => [g, items.filter((x) => !x.bar)]).filter(([, items]) => items.length)} after={close} phone />
    </div>
  </div>, document.body);
}

// "Your data" (stability batch 5, trust signals): its words in parts/yourData.js, fetched when it is clicked
const yourData = () => import("./parts/yourData.js").then((m) => m.default(), () => toast("Reload FinCom to open this."));

// the quiet line: where the work is kept and when it was last synced (a background event of the last ten minutes is in the
// bell since t70, parts/Bell.jsx)
export function FootLine() {
  // (drawn with the top bar's save chip, by itself: "Synced 10:42" follows each save; FinComReact.chip, store.js)
  useSyncExternalStore(subscribeChip, chipSnapshot);
  let t = "Saved on this computer";
  if (typeof Cloud === "object" && Cloud.on()) {
    const st = Cloud.st || {}, sv = (typeof Live === "object" && Live.sv) || {};
    t = sv.state === "offline" || (typeof navigator === "object" && navigator.onLine === false) ? "No internet · work kept on this computer"
      : st.lastSync ? "Synced " + fmtTime(st.lastSync) + " · saved on this computer" : "Saved on this computer · syncing";
  } else {
    // not signed in: the work stays here; one line under it says so and leads to signing in (it was a floating box,
    // "Working on this computer only…", over the sidebar; the coordinator's screenshot review, 14-Oct-2026)
    t += " only" + (typeof navigator === "object" && navigator.onLine === false ? " · no internet" : "");
    const signIn = () => { S.view = "home"; S.homeTab = "rules"; S.settingsTab = "account"; render(); };
    return <><span className="side-quiet side-one" data-trust-line="" title={t}>{t}</span>
      <span className="side-quiet side-one" data-local-only="" title="Working on this computer only. Sign in from Settings to share with the firm.">Not shared · <button type="button" className="linkbtn side-data" aria-label="Sign in: share the work with the firm" onClick={signIn}>Sign in</button></span></>;
  }
  return <span className="side-quiet" data-trust-line="" title={t}>{t}</span>;
}

// the testing site's words (vite.config.js, meta fincom-site; "" on the live site): no bar at the foot since 23-Nov-2026,
// so support finds them on the "Synced" line's tooltip, under its ⓘ and in Settings' About line
export const siteWords = () => { try { const m = document.querySelector('meta[name="fincom-site"]'), w = m ? m.content : "";
  return w && document.documentElement.hasAttribute("data-trial") ? "TRIAL · a new build on trial · " + w : w; } catch (e) { return ""; } };

// the foot in one line: "Saved here · Sign in" (or "Synced 10:42"), ⓘ opens the full words, today's date and Your data
function Foot() {
  useSyncExternalStore(subscribeChip, chipSnapshot);
  const signed = typeof Cloud === "object" && Cloud.on();
  const st = signed ? Cloud.st || {} : {}, sv = (typeof Live === "object" && Live.sv) || {};
  const off = (typeof navigator === "object" && navigator.onLine === false) || sv.state === "offline";
  const short = signed ? (off ? "Offline · kept here" : st.lastSync ? "Synced " + fmtTime(st.lastSync) : "Syncing…") : off ? "Saved here · offline" : "Saved here";
  const signIn = () => { S.view = "home"; S.homeTab = "rules"; S.settingsTab = "account"; render(); };
  return <div className="side-foot" data-side-foot="">
    <span className="side-foot-line"><span data-trust-short="" title={siteWords() || undefined}>{short}</span>{!signed && <> · <button type="button" className="linkbtn side-data" aria-label="Sign in: share the work with the firm" onClick={signIn}>Sign in</button></>}</span>
    <details className="side-foot-more">
      <summary aria-label="Where your work is kept, and today's date" title="Where your work is kept, and today's date">ⓘ</summary>
      <div className="side-foot-pop" data-side-foot-more=""><FootLine /><span>Today {fmtDate(new Date())} · <button type="button" className="linkbtn side-data" data-your-data="" aria-label="Your data: where your work is kept and who can see it" onClick={yourData}>Your data</button></span>{siteWords() && <span data-site-words="">{siteWords()}</span>}</div>
    </details>
  </div>;
}

export default function Side() {
  const hide = signInNeeded();
  const [chosen, setChosen] = useState(readFold);
  const folded = chosen === null ? newLook() && innerWidth < 1400 : chosen === "1";
  const [more, setMore] = useState(false);
  useLayoutEffect(() => { const el = document.getElementById("side"); el.classList.toggle("hidden", hide); el.classList.toggle("side-folded", folded); });
  // the menu swapped under a keyboard user (firm ↔ client): the focus goes to the item of the same name, or the first item
  // (ux wave 1: the Tally page opened from a client's menu keeps the client's menu, newlook/Shell.jsx tallyInCo)
  const tin = !!nlTree() && !!window.__nlTallyInCo && window.__nlTallyInCo();
  const mode = (S.view === "home" && !tin) || !(CO() || (S.coId && S.companies[S.coId])) ? "firm" : "client";
  const focusName = useRef(null);
  focusName.current = (() => { const a = document.activeElement; return a && a.closest && a.closest("#side") ? (a.dataset.side || "") : null; })();
  // next-fix-freezes-7 (FINCOM-APP-STAGING-1C: opening a client from the sidebar's card, 2,046 ms of forced layout in the
  // page change's task): the card pressed is gone with the firm's menu, and focus() laid out the client's whole page just
  // drawn, there and then. The focus moves once the browser has laid the page out and painted it itself
  useLayoutEffect(() => {
    const was = focusName.current;
    if (was == null || (document.activeElement && document.activeElement !== document.body)) return undefined;
    return afterPaint(() => {
      if (document.activeElement && document.activeElement !== document.body) return;   // focused elsewhere meanwhile
      const side = document.getElementById("side");
      const el = side && ((was && side.querySelector('.side-link[data-side="' + CSS.escape(was) + '"]')) || side.querySelector(".side-link"));
      if (el) el.focus();
    });
  }, [mode]);
  // the sheet closes when the page changes (a link, Back, a key)
  const where = S.view + ":" + S.homeTab + ":" + S.tab + ":" + S.booksTab + ":" + S.coId;
  useEffect(() => { setMore(false); }, [where]);
  const fold = () => { const f = !folded; setChosen(f ? "1" : "0"); try { localStorage.setItem(FOLD, f ? "1" : "0"); } catch (e) { /* kept for this visit only */ } };
  if (hide) return null;

  const co = CO(), open = co || (S.coId && S.companies[S.coId]);
  const home = (S.view === "home" && !tin) || !open;
  const groups = isNative() ? appBar(nlTree() || tree(), home) : nlTree() || tree();
  const all = groups.flatMap(([, items]) => items), barOn = all.some((x) => x.bar && x.on);
  // stability batch 1: the firm's menu and a client's are two different trees; each is drawn whole (keyed by which one),
  // so going from one to the other replaces the menu in one go instead of sliding the shared items (Help, the separator)
  // up or down. The date line is fixed at the sidebar's foot (steady.css)
  return (
    <div key={home ? "firm" : "client"} className="side-tree" style={{ display: "contents" }}>
      {/* the brand and the client card stay at the top while the menu scrolls under them (src/css/app.css, .side-top) */}
      <div className="side-top"><div className="side-brand"><span className="side-mark" aria-hidden="true">F</span><span className="side-name">FinCom</span>
        <button type="button" className="side-fold" onClick={fold} aria-label={folded ? "Show the menu's words" : "Fold the menu to its icons"} title={folded ? "Show the menu's words" : "Fold the menu to its icons"}>
          {folded ? <PanelLeftOpen width={16} height={16} strokeWidth={1.75} aria-hidden="true" /> : <PanelLeftClose width={16} height={16} strokeWidth={1.75} aria-hidden="true" />}</button></div>
      {open && <ClientCard open={open} home={home} />}</div>
      {home && <div className="side-firm-label">Firm</div>}
      <Groups groups={groups} />
      {/* the phone bar's fifth: More (hidden on a computer, where every item shows) */}
      <button className="side-link side-more" data-bar="" aria-expanded={more} aria-current={!barOn && !more ? "page" : undefined} aria-label="More: every other page"
        onClick={() => setMore(!more)}>
        <i className="side-chip" data-tone="slate" aria-hidden="true"><Ellipsis className="side-ic" width={15} height={15} strokeWidth={2} /></i><span>More</span></button>
      {more && <MoreSheet groups={groups} open={open} home={home} close={() => setMore(false)} />}
      <div className="side-grow" />
      {/* review of 01-Oct-2026: the date here was the build's, read as today's; now each says what it is */}
      {/* the build stamp moved to the About line in Settings (owner's spec K1, 04-Oct-2026) */}
      {/* stability batch 3: the foot of the sidebar, two lines in the same place on every page: where the work is kept
          and when it was last synced, or something that happened by itself (a colleague's change, the server not
          answering: toast(…, {background: true})), then today's date */}
      {/* t70: one small line (where the work is kept, Sign in), the rest under ⓘ */}
      <div className="side-ver" data-side-date=""><Foot /></div>
    </div>
  );
}
