/* ================================================================== */
/* Help: a searchable guide, and tickets that firms raise to FinCom  */
/* support, with the screen's details attached and a desk for support  */
/* (platform admins) with SLA, pipeline and ageing                     */
/* ================================================================== */
// Tickets live in the firm account (Supabase: support_* functions, bucket support-files). A firm sees only its own
// tickets and never support's internal notes; the functions check that, not this screen.
const SUP = {
  // what the screen was doing: errors and messages shown lately, kept only in this tab
  recent: [],
  note(kind, msg){ this.recent.push({kind, msg: String(msg || "").slice(0, 300), at: new Date().toISOString()}); if (this.recent.length > 8) this.recent.shift(); },
  st(){ S.sup = S.sup || {tab: "guide", list: null, filter: "open", q: "", gq: "", art: "", files: [], rfiles: [], dq: "", dpri: "", dfirm: "", dstat: "active"}; return S.sup; },
  admin(){ return !!(S.account && S.account.superadmin); },
  on(){ return typeof Cloud === "object" && Cloud.on() && !!S.account; },
  active(t){ return ["new", "open", "waiting"].includes(t.status); },
  // the screen, the client and what went wrong lately, taken when Help is opened from somewhere
  context(){
    const co = typeof CO === "function" && S.view === "company" ? CO() : null;
    const where = S.view === "company" ? [S.tab === "books" ? "books → " + (typeof booksTab === "function" ? booksTab() : "") + (typeof booksTab === "function" && booksTab() === "gst" ? " → " + (S.gstPart || "") : typeof booksTab === "function" && booksTab() === "tds" ? " → " + (S.tdsView || "") : "") : S.tab].filter(Boolean).join("") : "home → " + (S.homeTab || "clients");
    return {screen: where, view: S.view || "", tab: S.tab || "", client: co ? co.name : "", gstin: co ? (co.gstin || "") : "", build: APP_VERSION,
      browser: (typeof navigator !== "undefined" ? navigator.userAgent : "").replace(/\s*\(KHTML.*$/, "").slice(0, 160), at: new Date().toISOString(), recent: this.recent.slice(-6)};
  },
  // SLA: late past the resolve-by time; at risk in the last quarter of the window, or when the first answer is overdue
  sla(t, now){
    now = now || Date.now();
    const made = Date.parse(t.created_at), due = Date.parse(t.resolve_by), rsp = Date.parse(t.respond_by);
    if (!this.active(t)) return t.resolved_at && Date.parse(t.resolved_at) <= due ? "met" : t.resolved_at ? "late" : "met";
    if (now > due) return "late";
    if (now > due - (due - made) / 4 || (!t.first_response_at && now > rsp)) return "risk";
    return "track";
  },
  async load(quiet){
    const s = this.st();
    if (!this.on()) return;
    // ux wave 1: an answer that is not a list (an error object, an older server) is no tickets, never a crash of Help
    try { const l = await Cloud.rpc("support_list"); s.list = Array.isArray(l) ? l : []; s.err = ""; s.loadedAt = Date.now(); }
    catch (e){ s.err = e.message; if (!quiet) toast("Tickets: " + e.message); }
    // next-speed-redraw: the quiet re-read (the Help count, a timer) with the background's drawing (soonRender, src/js/01)
    if (quiet) soonRender(); else render();
  },
  counts(){
    const l = Array.isArray(this.st().list) ? this.st().list : [];
    return this.admin() ? l.filter(t => t.status === "new" || (t.status === "open" && t.last_by === "firm")).length : l.filter(t => t.status === "waiting").length;
  }
};

/* ---------- the guide: every "How this tab works" plus the rest of FinCom ---------- */
const GUIDE = {
  // next-size-room: the articles' words are in src/js/34-help-texts.js (with the tabs' guides, Help.T), put here when that
  // file comes; their keys stay here (Help.topic asks for "page:<key>" before the words are in)
  A: {},
  KEYS: "start bills bank sales inbox tally gstapi gstset account bankrules tds27q tcs reports mis audit lookup letters tickets".split(" "),
  // the sections in the order of the menu on the left; Help last (review item 37)
  AREAS: ["Getting started", "Documents", "TDS", "GST", "Reports", "MIS", "Audit", "Look up", "Letters", "Tally", "Firm account", "Help"],
  // the guide's articles and every tab guide, in one list
  all(){
    const out = Object.entries(this.A).map(([k, x]) => Object.assign({k, area: x.area}, x));
    if (typeof Help === "object") Object.entries(Help.T).forEach(([k, x]) => out.push(Object.assign({k: "tab:" + k, area: k.startsWith("gst") ? "GST" : "TDS"}, x)));
    const at = a => { const i = this.AREAS.indexOf(a); return i < 0 ? this.AREAS.length - 1 : i; };
    return out.map((x, i) => [x, i]).sort((a, b) => at(a[0].area) - at(b[0].area) || a[1] - b[1]).map(r => r[0]);
  },
  text(x){ return [x.t, x.what, (x.steps || []).join(" "), x.from || "", (x.watch || []).join(" ")].join(" ").toLowerCase(); },
  search(q){
    const words = String(q || "").toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 1);
    if (!words.length) return [];
    // a word is matched where a word starts ("port" finds "port 9000", not "Reports")
    const at = w => new RegExp("(^|[^a-z0-9])" + w.replace(/[^a-z0-9]/g, ""), "g");
    return this.all().map(x => { const t = x.t.toLowerCase(), all = this.text(x); let s = 0;
      words.forEach(w => { const re = at(w); if (re.test(t)) s += 5; const m = (all.match(at(w)) || []).length; s += Math.min(m, 4); }); return {x, s}; })
      .filter(r => r.s > 0).sort((a, b) => b.s - a.s).map(r => r.x);
  }

};

if (typeof document !== "undefined"){
  // what went wrong lately goes with a ticket: errors, and the messages shown at the foot of the screen
  if (typeof toast === "function"){ const shown = toast; toast = function(m){ try { SUP.note("msg", m); } catch (e){} return shown.apply(this, arguments); }; }
  window.addEventListener("error", e => SUP.note("error", (e && e.message) || "error"));
  window.addEventListener("unhandledrejection", e => SUP.note("error", (e && e.reason && (e.reason.message || e.reason)) || "rejected"));
}
