// Firm merge (next-fix-firmmerge, 12-Dec-2026): a save of the firm record or of a client's setup goes as a patch, merged
// on the server setting by setting (public.record_merge, server/security/migration-233-firm-merge.sql; the rule:
// lib/recordMerge.js). Loaded at start by main.jsx; it wraps three functions of src/js/27-firm-account.js:
//   cloudPush        the firm record (records, kind "firm") is taken out of the push and sent as a patch: the keys changed
//                    here since this tab's base (CloudBase, the copy it last had from the server), with their base values.
//                    Before, it went whole (an upsert) and put back every setting another person had changed meanwhile.
//   cloudPushClient  a client's setup the same way, against this tab's own base (below). Before, it was read, merged
//                    here and written if unchanged (merge3): a setting changed on both sides was taken from the later save
//                    without a word.
//   cloudApply       a firm record or client coming in after a save of this tab's: was a value of this tab's replaced by a
//                    later save of the same setting? (record_merge_log, its own rows by this page's origin) Said so.
// The answer (the merged record) is laid over the record here: a key typed here meanwhile keeps its value and goes with
// the next save (recordMerge.applyLocal). A setting this save replaced is said too ("your value is kept").
// FALLBACK to the old save, as it was, ONLY when record_merge is not on the database (PGRST202, HTTP 404, "Could not find
// the function": not asked again for 10 minutes), when it answers that the row is missing or deleted (a new client, one
// removed elsewhere: the old code's own handling), or when this tab has no base for the record (the old code's own rule:
// the server's values stand). Never after the server may have merged: an error record_merge raised itself (22023 too
// large, 57014 took too long, 55P03 a lock it waited for) or an answer it cannot use is tried once more; an answer it
// cannot use is first checked by reading the row back (its version and this save's keys there: merged, done). Still
// failing: the change stays on this computer and goes at the next sync (thrown, as the old save's failures are), the
// person is told so once, and the error goes to Sentry (window.__fincomReport). A network failure or a refusal (42501)
// is thrown at once, as before.
// Who is named: always a person from members (lost_by / won_by: auth.uid() on the server), never the page id, which is
// the caller's own label and is used only to find this page's rows (with lost_by = this person).
// Per-tab base for clients: ClientBase (BankDB "cbase:<id>") is shared by the tabs of a browser, so a tab whose copy is
// older than another tab's base would send the other tab's change back as "changed here". Each tab keeps the copies it
// took or sent itself (FM.base, filled through ClientBase.set and .seed); the patch is made against that.
import { patchOf, applyLocal, same, settingWords, valueWords } from "./recordMerge.js";

const W = typeof window === "object" ? window : globalThis;
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export const FM = {
  on: false,
  origin: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10),
  offUntil: 0,               // record_merge not there (or not usable): the old save until then
  base: new Map(),           // client id -> this tab's base copy
  ver: new Map(),            // record key -> the version the server last gave this tab
  watchUntil: 0,             // this tab saved by merge lately: look for a value of its replaced
  told: new Set(),           // record_merge_log ids said already
  stats: { merged: 0, fallback: 0, conflicts: 0, lost: 0 },
  ready() { return this.on && Date.now() >= this.offUntil && typeof Cloud === "object" && !!Cloud.st.firm; },
  // the words of a failure: the old save instead (true), or thrown (false)
  missing(e) {
    const m = String((e && e.message) || e || "");
    if (/PGRST202|Could not find the function|^Cloud error 404$/i.test(m)) { this.offUntil = Date.now() + 600000; return true; }
    return false;
  },
  passOn(e) { const m = String((e && e.message) || e || ""); return !!(e && e.timedOut) || /Failed to fetch|NetworkError|Load failed|offline|not allowed|42501|owner or staff|Signed out|JWT/i.test(m); },
  // the row as the server has it now (after an answer that could not be used): {data, version} or null
  async readBack(kind, id) {
    try {
      const q = kind === "firm" ? "records?firm_id=eq." + Cloud.st.firm + "&kind=eq.firm&id=eq.firm&select=data,version,deleted"
        : "clients?firm_id=eq." + Cloud.st.firm + "&id=eq." + encodeURIComponent(id) + "&select=data,version,deleted";
      const row = ((await Cloud.api(q)) || [])[0];
      return row && !row.deleted && row.data && typeof row.version === "number" ? row : null;
    } catch (e) { return null; }
  },
  // a save by merge: {res} (merged; res.data the record), {old: true} (the old save is right for it), or thrown (kept here)
  async merge(kind, id, p) {
    let last = null;
    for (let tries = 0; tries < 2; tries++) {
      let res;
      try { res = await this.call(kind, id, p); }
      catch (e) {
        if (this.missing(e)) { this.stats.fallback++; return { old: true }; }
        if (this.passOn(e)) throw e;
        last = e; continue;                                       // raised by record_merge itself: once more
      }
      if (res && res.ok === false && (res.missing || res.deleted)) { this.stats.fallback++; return { old: true }; }
      if (res && res.ok === true && res.data && typeof res.data === "object") return { res };
      // an answer that cannot be used: the server may have merged. Read the row back before anything is sent again
      const row = await this.readBack(kind, id), known = this.ver.get(kind + "|" + id);
      if (row && (known == null || row.version > known) && Object.keys(p.set).every((k) => same(row.data[k], p.set[k])) && p.del.every((k) => !(k in row.data)))
        return { res: { ok: true, data: row.data, version: row.version, conflicts: [] } };
      last = new Error("record_merge answered " + JSON.stringify(res).slice(0, 200));
    }
    this.stats.failed = (this.stats.failed || 0) + 1;
    try { if (W.__fincomReport) W.__fincomReport(last, "firm-merge"); } catch (x) { /* never in the way */ }
    if (!this.toldFail || Date.now() - this.toldFail > 600000) {
      this.toldFail = Date.now();
      toast("Your change is kept on this computer; FinCom will send it again. (The server could not save " + (kind === "firm" ? "the firm's settings" : "a client's setup") + " just now.)", { sticky: false });
    }
    const e = new Error("Your change is kept on this computer; FinCom will send it again.");
    e.firmMerge = true; e.cause = last;
    throw e;
  },
  async call(kind, id, p) {
    return Cloud.api("rpc/record_merge", { method: "POST", body: { p_kind: kind, p_id: String(id), p_base_version: this.ver.has(kind + "|" + id) ? this.ver.get(kind + "|" + id) : null,
      p_set: p.set, p_del: p.del, p_base: p.base, p_origin: this.origin } });
  },
  who(uid) { try { return uid && Cloud.sess && (Cloud.sess() || {}).user_id === uid ? "" : (typeof Live === "object" && Live.who ? Live.who(uid) : "a colleague"); } catch (e) { return "a colleague"; } },
  // this save replaced someone's value (the later save wins): said, plainly
  sayWon(conflicts, what) {
    if (!conflicts || !conflicts.length) return;
    this.stats.conflicts += conflicts.length;
    const c = conflicts[0], who = this.who(c.lost_by), more = conflicts.length > 1 ? " (and " + (conflicts.length - 1) + " more)" : "";
    toast("Saved. " + (who || "You, in another tab or on another computer,") + (who ? " had" : "") + " changed " + settingWords(c) + more + " in " + what +
      " at the same time; your value " + valueWords(c.mine) + " is kept (theirs was " + valueWords(c.theirs) + ").");
  },
  // a value of this tab's replaced by a later save: read from record_merge_log (this page's rows), said once each
  async checkLost() {
    if (Date.now() > this.watchUntil || this.checking) return;
    this.checking = true;
    try {
      const me = (Cloud.sess && (Cloud.sess() || {}).user_id) || "";
      const rows = await Cloud.api("record_merge_log?select=id,tbl,row_id,key,path,theirs,mine,won_by,won_origin,at&lost_origin=eq." + encodeURIComponent(this.origin) + "&lost_by=eq." + encodeURIComponent(me) + "&id=gt." + (this.lastId || 0) + "&order=id.asc&limit=50");
      for (const r of rows || []) {
        this.lastId = Math.max(this.lastId || 0, Number(r.id) || 0);
        if (this.told.has(r.id) || r.won_origin === this.origin || r.key === "*") continue;
        this.told.add(r.id); this.stats.lost++;
        const what = r.tbl === "firm" ? "the firm's settings" : "the client setup of " + (((S.companies || {})[r.row_id] || {}).name || "a client");
        const who = this.who(r.won_by), at = typeof Live === "object" && Live.when ? Live.when(r.at) : "";
        toast("Your change to " + settingWords(r) + " in " + what + " was replaced: " + (who || "you, in another tab or on another computer,") + " saved the same setting at " + at +
          ", and the later save is kept. Yours was " + valueWords(r.theirs) + "; it is now " + valueWords(r.mine) + ".", { sticky: true });
      }
    } catch (e) { /* the log not there or not readable: nothing to say */ }
    this.checking = false;
  },
  // the record's view as the push sends it (src/js/27 cloudSnapshot: a draft's unsaved edits left out)
  view(kind, id, data) { return typeof Drafts === "object" ? Drafts.view(kind, id, data, kind === "client" ? id : "") : data; },
  // lay the merged copy over the record here (in place), without it being sent back; the mark for the sync
  layHere(kind, id, sent, merged, ver) {
    const live = typeof Live === "object" ? Live : null, was = live ? live.applying : false, q = Cloud.quiet;
    if (live) live.applying = true; Cloud.quiet = true;
    let rec;
    try {
      if (kind === "firm") {
        rec = S.firm;
        const { next } = applyLocal(rec, sent, merged);
        if (!same(next, rec)) { Object.keys(rec).forEach((k) => { if (!(k in next)) delete rec[k]; }); Object.assign(rec, next); Store.saveFirm(); }
      } else {
        const here0 = S.companies[id];
        if (!here0) return "merge:" + ver;            // removed here meanwhile: never brought back by its own save's answer
        const view0 = typeof cloudClientView === "function" ? cloudClientView(here0) : here0;
        const { next } = applyLocal(view0, sent, merged);
        if (!same(next, view0)) {
          const n = clone(next), st0 = here0 && here0.stats, keep = typeof STATS_HERE === "object" ? STATS_HERE : [];
          if (st0 && n.stats && typeof n.stats === "object") keep.forEach((x) => { if (x in st0) n.stats[x] = st0[x]; });
          S.companies[id] = typeof fixCompany === "function" ? fixCompany(n) : n;
          Store.saveCompany(S.companies[id]);
        }
        rec = typeof cloudClientView === "function" ? cloudClientView(S.companies[id]) : S.companies[id];
      }
    } finally { if (live) live.applying = was; Cloud.quiet = q; }
    const v = this.view(kind, id, rec);
    // in step with the server: the mark of the copy here (as cloudChanges will work it out); else a mark that sends it again
    return same(v, merged) ? fpHash(JSON.stringify(v)) : "merge:" + ver;
  },
  async pushFirm(r) {
    const k = cloudKey(r), bj = CloudBase.get(k);
    if (bj === undefined) return false;
    const p = patchOf(JSON.parse(bj), r.data);
    const marks0 = Cloud.marks();
    if (p.empty) { marks0[k] = r.hash; Cloud.setMarks(marks0); return true; }
    const got = await this.merge("firm", "firm", p);
    if (got.old) return false;
    const res = got.res;
    this.stats.merged++; this.watchUntil = Date.now() + 900000;
    this.ver.set("firm|firm", res.version);
    cloudBaseSet(k, JSON.stringify(res.data));
    const mark = this.layHere("firm", "firm", r.data, res.data, res.version);
    const marks = Cloud.marks(); marks[k] = mark; Cloud.setMarks(marks);
    this.sayWon(res.conflicts, "the firm's settings");
    try { if (mark.startsWith("merge:") || !same(res.data, r.data)) quietRender(); } catch (e) { /* drawn later */ }
    return true;
  },
};

export function install() {
  if (FM.on || typeof Cloud !== "object" || typeof W.cloudPush !== "function" || typeof W.cloudPushClient !== "function") return FM;
  // this tab's own base of each client (ClientBase is shared by the browser's tabs)
  const CB = typeof ClientBase === "object" ? ClientBase : null;
  if (CB && !CB.__fm) {
    const set0 = CB.set.bind(CB), seed0 = CB.seed.bind(CB);
    CB.set = function (id, data) { FM.base.set(String(id), clone(data)); return set0(id, data); };
    CB.seed = function (id, data) { if (!FM.base.has(String(id))) FM.base.set(String(id), clone(data)); return seed0(id, data); };
    CB.__fm = 1;
  }
  const push0 = W.cloudPush, client0 = W.cloudPushClient, apply0 = W.cloudApply;
  W.cloudPush = async function cloudPush(pre) {
    if (!FM.ready() || (typeof LocalOwner === "object" && !LocalOwner.mayPush(Cloud.st.firm))) return push0(pre);
    const all = pre || cloudChanges(), i = all.changes.findIndex((r) => r.kind === "firm" && !r.deleted);
    if (i < 0) return push0(all);
    let done, failed = null;
    try { done = await FM.pushFirm(all.changes[i]); } catch (e) { failed = e; }
    if (!failed && !done) return push0(all);
    const rest = all.changes.filter((_, j) => j !== i);
    const n = rest.length ? await push0(Object.assign({}, all, { changes: rest })) : 0;
    if (failed) throw failed;                // the firm record stays to be sent (its mark unchanged): the next sync
    return 1 + n;
  };
  W.cloudPushClient = async function cloudPushClient(r, sendBatch) {
    const base = FM.ready() ? FM.base.get(String(r.id)) : undefined;
    if (!base) return client0(r, sendBatch);
    const p = patchOf(base, r.data);
    if (p.empty) return r.hash;
    const got = await FM.merge("client", r.id, p);
    if (got.old) return client0(r, sendBatch);
    const res = got.res;
    FM.stats.merged++; FM.watchUntil = Date.now() + 900000;
    FM.ver.set("client|" + r.id, res.version);
    await ClientBase.set(r.id, res.data);
    const mark = FM.layHere("client", r.id, r.data, res.data, res.version);
    FM.sayWon(res.conflicts, "the client setup of " + ((res.data && res.data.name) || (r.data && r.data.name) || "a client"));
    try { if (mark.startsWith("merge:") || !same(res.data, r.data)) quietRender(); } catch (e) { /* drawn later */ }
    return mark;
  };
  if (typeof apply0 === "function") {
    W.cloudApply = function cloudApply(rows) {
      const out = apply0(rows);
      if (Date.now() < FM.watchUntil && [].concat(rows || []).some((r) => r && (r.kind === "firm" || r.kind === "client")))
        Promise.resolve(out).then(() => { clearTimeout(FM.lookT); FM.lookT = setTimeout(() => FM.checkLost(), 250); }, () => {});
      return out;
    };
  }
  FM.on = true;
  W.FirmMerge = FM;
  return FM;
}
