// Firm merge (next-fix-firmmerge, 12-Dec-2026): the rule by which the firm record (records, kind "firm") and a client's
// setup (clients) are merged on the server when two people, tabs or computers save them at the same time. Pure functions,
// no page: the same rule as public.record_merge_val in server/security/migration-233-firm-merge.sql (tests/firm_merge_cases.json
// is run against both: tests/run_firm_merge_unit.mjs here, tests/run_migration233.py there).
//
// What a save sends (patchOf): the top-level keys of the record's data changed here since the copy this page last had from
// the server (its base), each with its new value and its value in the base; the keys removed here; the base's version.
// What the server does (mergeRecord), key by key, for the value in the base b, the server's value now c, and this save's n:
//   n is b            not changed here: the server's value stays
//   c is b, or c is n changed here only (or the same change on both): this save's value
//   both objects      changed on both sides: setting by setting inside it, by the same rule (choices, gst, tdsLedgers,
//                     payrollLines, the firm's rules and crossBook: two people each changing a different setting keep both)
//   both lists of     item by item, by the item's id (sheetFormats, payrollFormats, bankAccounts) or, items with no id,
//   objects           by the item itself (the firm's postLog: two computers each adding lines keep both); an item added on
//                     either side is kept, an item removed on one side and unchanged on the other is removed
//   anything else     a true conflict: the same setting changed on both sides to different values. The later save (this
//                     one: the server takes saves one at a time) wins; both values are logged (record_merge_log) and the
//                     person whose value was replaced is told (lib/firmMerge.js)
// Missing (undefined here, SQL NULL there) is not JSON null. Nested at most MAX_DEPTH levels; deeper, the whole value.

export const MAX_DEPTH = 6;
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
// a value written out with its keys in order: two copies with their keys in another order are the same
export function stable(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map((x) => (x === undefined ? "null" : stable(x))).join(",") + "]";
  return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
}
export const same = (a, b) => a === b || (a !== undefined && b !== undefined && stable(a) === stable(b));
const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;
const objList = (a) => Array.isArray(a) && a.every(isObj);
// an item's identity in a list: its id (text or number), else the item itself
const itemKey = (x) => (typeof x.id === "string" || typeof x.id === "number" ? "i:" + x.id : "v:" + stable(x));
const itemPath = (path, k) => path + "[" + (k.startsWith("i:") ? k.slice(2) : "*") + "]";
const conflict = (out, path, theirs, mine, base) => out.push({ path, theirs: theirs === undefined ? null : theirs, mine: mine === undefined ? null : mine, base: base === undefined ? null : base });
function byKey(a) {
  const m = new Map();
  for (const x of a || []) { const k = itemKey(x); if (m.has(k)) return null; m.set(k, x); }
  return m;
}

// one value: b (the base), c (the server's), n (this save's); conflicts are pushed onto out; undefined: removed
export function mergeVal(b, c, n, path, out, depth = 1) {
  if (same(n, b) || (n === undefined && b === undefined)) return c;
  if (same(c, b) || (c === undefined && b === undefined) || same(c, n)) return n;
  if (depth < MAX_DEPTH && isObj(c) && isObj(n) && (b === undefined || isObj(b))) {
    const bb = isObj(b) ? b : {}, r = {};
    const keys = Object.keys(c).concat(Object.keys(n).filter((k) => !has(c, k)));
    for (const k of keys) {
      const v = mergeVal(has(bb, k) ? bb[k] : undefined, has(c, k) ? c[k] : undefined, has(n, k) ? n[k] : undefined, path + "." + k, out, depth + 1);
      if (v !== undefined) r[k] = v;
    }
    return r;
  }
  if (depth < MAX_DEPTH && objList(c) && objList(n) && (b === undefined || objList(b))) {
    const mb = byKey(b || []), mc = byKey(c), mn = byKey(n);
    if (mb && mc && mn) {
      const r = [];
      for (const x of c) {
        const k = itemKey(x);
        if (mn.has(k)) { const v = mergeVal(mb.get(k), x, mn.get(k), itemPath(path, k), out, depth + 1); if (v !== undefined) r.push(v); }
        else if (mb.has(k)) { if (!same(x, mb.get(k))) conflict(out, itemPath(path, k), x, undefined, mb.get(k)); }   // removed here: removed
        else r.push(x);                                                                                                // added there
      }
      for (const x of n) {
        const k = itemKey(x);
        if (mc.has(k)) continue;
        if (mb.has(k)) { if (!same(x, mb.get(k))) { conflict(out, itemPath(path, k), undefined, x, mb.get(k)); r.push(x); } }  // removed there
        else r.push(x);                                                                                                // added here
      }
      return r;
    }
  }
  conflict(out, path, c, n, b);
  return n;
}

// the server's side: cur (the record's data now), set ({key: new value}), del ([keys removed]), base ({key: value in the
// base}, for the keys sent). Returns {data, conflicts: [{key, path, theirs, mine, base}]}
export function mergeRecord(cur, set, del, base) {
  const data = Object.assign({}, isObj(cur) ? cur : {}), conflicts = [];
  set = set || {}; base = base || {};
  const keys = Object.keys(set).concat((del || []).filter((k) => !has(set, k)));
  for (const k of keys) {
    const out = [];
    const v = mergeVal(has(base, k) ? base[k] : undefined, has(data, k) ? data[k] : undefined, has(set, k) ? set[k] : undefined, k, out, 1);
    if (v === undefined) delete data[k]; else data[k] = v;
    out.forEach((x) => conflicts.push(Object.assign({ key: k }, x)));
  }
  return { data, conflicts };
}

// this page's side: what to send, from the base (the server's copy this page last had) and the record here now
export function patchOf(base, mine) {
  base = isObj(base) ? base : {}; mine = isObj(mine) ? mine : {};
  const set = {}, del = [], was = {};
  for (const k of Object.keys(mine)) if (mine[k] !== undefined && !same(mine[k], base[k])) { set[k] = mine[k]; if (has(base, k)) was[k] = base[k]; }
  for (const k of Object.keys(base)) if (has(base, k) && !has(mine, k)) { del.push(k); was[k] = base[k]; }
  return { set, del, base: was, empty: !Object.keys(set).length && !del.length };
}

// the merged copy laid over the record here: each key not changed here since the save was sent takes the server's value;
// a key changed here meanwhile (typed while the save was on its way) keeps this page's value and goes with the next save.
// Returns {next, clean} (clean: the record here is now the server's copy)
export function applyLocal(local, sent, merged) {
  local = isObj(local) ? local : {}; sent = isObj(sent) ? sent : {}; merged = isObj(merged) ? merged : {};
  const next = Object.assign({}, local);
  const keys = new Set(Object.keys(merged).concat(Object.keys(sent), Object.keys(local)));
  for (const k of keys) {
    if (!same(local[k], sent[k]) && !(local[k] === undefined && sent[k] === undefined)) continue;   // changed here meanwhile
    if (has(merged, k)) next[k] = merged[k]; else delete next[k];
  }
  return { next, clean: same(next, merged) };
}

// the words for a setting (a key of the firm record or of a client's setup); else the key itself
const WORDS = {
  firmName: "the firm's name", rules: "the firm's rules", ledTpl: "the ledger templates", sheetFormats: "the learnt sheet layouts",
  payrollFormats: "the learnt payroll layouts", sheetPicks: "the sheet choices", bankRules: "the bank rules", crossBook: "the cross-client bank links",
  postLog: "the posting log", name: "the client's name", gstin: "the GSTIN", pan: "the PAN", tallyName: "the company name in Tally",
  choices: "the confirmed ledgers", gst: "the GST ledgers", tdsLedgers: "the TDS ledgers", expenseLedgers: "the expense ledgers",
  bankAccounts: "the bank accounts", payrollLines: "the payroll matching", payrollLinesInfo: "the payroll matching",
  payrollMethod: "the payroll method", payrollSettings: "the payroll settings", voucherType: "the voucher type",
  createOptional: "Optional vouchers", bankOptional: "Optional bank vouchers", postTo: "the Tally company to post to",
  supInvFrom: "where the supplier invoice number is", roundOff: "the round-off ledger", billwise: "bill-wise details",
};
export function settingWords(c) {
  const k = (c && c.key) || String((c && c.path) || "").split(/[.[]/)[0];
  const sub = String((c && c.path) || "").slice(k.length).replace(/^\./, "");
  return (WORDS[k] || "“" + k + "”") + (sub && !/^\[/.test(sub) ? " (" + sub.split(".").slice(-1)[0] + ")" : "");
}
export function valueWords(v) {
  if (v === null || v === undefined) return "(empty)";
  if (typeof v === "string") return "“" + (v.length > 60 ? v.slice(0, 57) + "…" : v) + "”";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (isObj(v) && v.truncated) return "(a large value)";
  const s = JSON.stringify(v);
  return s.length > 60 ? s.slice(0, 57) + "…" : s;
}
