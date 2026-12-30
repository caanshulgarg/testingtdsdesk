// bridgeup (the owner, 30-Dec-2026: "download bridge should be upfront and if someone is using older version then we should
// tell this"): one place for "is this FinCom Bridge up to date", the office's count and its list by login. No imports, so
// node tests read it as it is (tests/run_bridge_ver.mjs).
// An old bridge never stops posting: amber "old". Red "too old to work" only below TOO_OLD, the existing rule
// (lib/ownBridge.js NEED_V: before 2.5.3 a bridge cannot tell whose Tally it reads). A feature's own minimum (2.5.34 for
// some postings: NotThrough install_bridge, lib/zeroExc.js) stays said where that posting is.
export const TOO_OLD = "2.5.3";
// "2.5.9" < "2.5.46", by number (never as text)
export const vcmp = (a, b) => {
  const x = String(a || "").split("."), y = String(b || "").split(".");
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (Number(x[i]) || 0) - (Number(y[i]) || 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
};
const isV = (v) => /^\d+(\.\d+)+$/.test(String(v || "").trim());
// "ok" | "old" | "tooold" | "" (no version known, or no latest known: nothing said)
export function verState(v, latest) {
  if (!isV(v)) return "";
  if (vcmp(v, TOO_OLD) < 0) return "tooold";
  if (!isV(latest)) return "";
  return vcmp(v, latest) < 0 ? "old" : "ok";
}
const DAYS30 = 30 * 864e5;
// the office's bridges, one row a login: bridges = lib/ownBridge.js bridgesOf() ({dev, id, user, at, version}); label(b) =
// its login's label (PcName.login: "your login", the owner's name for it, else "Windows login 4QX7N"); a login seen on
// several bridges (an old bridge id kept, a re-pair) is its newest one. Heard in the last 30 days only. keyOf(b): the login's
// own key (PcName.lcode), so two logins the owner gave the same name stay two rows (else the label)
export function officeRows(bridges, latest, label, now = Date.now(), keyOf = null) {
  const by = new Map();
  [].concat(bridges || []).forEach((b) => {
    const t = Date.parse(b && b.at); if (!t || now - t > DAYS30) return;
    const l = String(label(b) || ""); if (!l) return;
    const k = String((keyOf && keyOf(b)) || l);
    const r = { key: k, label: l, version: String(b.version || ""), at: b.at, state: verState(b.version, latest), b };
    const had = by.get(k); if (!had || String(had.at) < String(r.at)) by.set(k, r);
  });
  const rank = { tooold: 0, old: 1, "": 2, ok: 3 };
  return [...by.values()].sort((a, b) => (b.label === "your login") - (a.label === "your login") || rank[a.state] - rank[b.state] || a.label.localeCompare(b.label));
}
export const officeCount = (rows) => {
  const n = { ok: 0, old: 0, tooold: 0 };
  rows.forEach((r) => { if (r.state in n) n[r.state]++; });
  return n;
};
export const STATE_WORDS = { ok: "Up to date", old: "Old – update", tooold: "Too old to work – update", "": "—" };
// a name an owner gives a login: trimmed, spaces joined, at most 30 characters, plain words (the server checks the same,
// migration 303): null when it is not allowed ("" removes the name)
export const cleanName = (s) => { const n = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return n.length <= 30 && !/[<>&"'`\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(n) ? n : null; };
