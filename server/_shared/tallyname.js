// The one rule for matching a FinCom client to its company in Tally (23-Oct-2026, next-fix-tally-link; the owner:
// "Tally linking is still a very big problem"). Used by tally-ingest (server/tally-cloud/index.ts, the computers'
// "companies" report), by the app (Add client, the client's Tally card, TCloud.auto and linkByGstin in src/js/49, through
// build.py SHARED_JS: put at the head of legacy.js, so these are globals there and in the screens) and by the unit test (tests/run_tally_name_rules.mjs). Plain JavaScript, no imports.
//
// Tally names carry the books' period and other noise the client's name does not:
//   "SALESIFY MARKETING LLP - (from 1-Apr-25)"   "VMS EVENTS PRIVATE LIMITED (2024-25)"
//   "Master Cad Infra Solutions Private Limited (FY:25-26)"   "GARG SHEKHAR & COMPANY"
// tallyNameKey strips a trailing period in brackets (any bracket holding a year or a date), "&" and "and", the forms of
// Private Limited / Limited / LLP / Company, punctuation, "M/s" and case, so the same company compares equal.
//
// The rule (autoLinkFor): FinCom links a company to a client by itself only when it is certain:
//   - the company's GSTIN is exactly one live client's GSTIN, or
//   - none by GSTIN or name: exactly one live, unlinked client has the GSTIN's PAN and a name alike the company's (no other
//     unlinked client's name alike), or
//   - the company's name, normalised, is exactly one live client's NAME, normalised (the client's typed "Tally name" is
//     not enough: on 23-Oct-2026 a Tally name left over from the Add client form linked VMS EVENTS to Salesify);
// and that client is not linked to another company already, and the GSTINs (when both are known) are one PAN's.
// A company a person unlinked is never linked by itself again (tally-ingest checks linked_at). Everything else is a
// suggestion a person confirms (suggestFor).

const TN_PERIOD = /\s*[-–—:,]?\s*[([{][^()[\]{}]*\d{2}[^()[\]{}]*[)\]}]\s*$/;
const TN_TAIL = /\s*[-–—:,]\s*(?:from|fy|f\.y\.?|for|year)\b.*\d{2}\D*$/i;

// the keys kept by name (next-fix-hang, FINCOM-APP-STAGING-M: autoLinkFor works out every other company's and client's key
// for each company, and linkByGstin asks it of each company at every read): a plain function of the name, so the same
// answer; at most 20,000 names kept for each
const TN_KEPT = { name: new Map(), look: new Map() };
function tnKept(m, s, f) {
  const t = String(s == null ? "" : s);
  let k = m.get(t);
  if (k === undefined) { if (m.size >= 20000) m.clear(); k = f(t); m.set(t, k); }
  return k;
}
function tallyNameKey(s) { return tnKept(TN_KEPT.name, s, tnNameKeyNow); }
function tnNameKeyNow(s) {
  let t = String(s == null ? "" : s).normalize("NFKC").trim();
  // the period, at the end, repeated: "X (2024-25)", "X - (from 1-Apr-25)", "X (FY:25-26)", "X - from 1-Apr-2025"
  for (let i = 0; i < 3; i++) { const u = t.replace(TN_PERIOD, "").replace(TN_TAIL, ""); if (u === t) break; t = u; }
  t = t.toLowerCase()
    .replace(/^\s*m\s*\/\s*s\.?\s+/, "")
    .replace(/&/g, " and ")
    .replace(/\bl\.\s*l\.\s*p\.?/g, " llp ")
    .replace(/\bpvt\.?\b|\bprivate\b|\(\s*p\s*\)/g, " pvt ")
    .replace(/\bltd\.?\b|\blimited\b/g, " ltd ")
    .replace(/\bco\.(?=\s|$)|\bcompany\b/g, " co ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\band\b/g, " ")
    .replace(/\s+/g, " ").trim();
  return t;
}
function sameTallyName(a, b) { const x = tallyNameKey(a); return !!x && x === tallyNameKey(b); }
// one business's years (24-Oct-2026, next-tally-one-page; Suvit: "a split copy can replace the original"): the key with a
// bare year at the end taken off too ("Salesify Marketing LLP 2026-27", "X FY 2026-27", "X 2026"), so a new year's company
// is offered for the client of the year before. Used by the app only (its "New year of <client>"); tallyNameKey, and so
// what FinCom links by itself (autoLinkFor), are unchanged.
function tallyYearKey(s) {
  return tallyNameKey(s).replace(/(?:\s+(?:fy|f y|from|for|year))?\s+(?:(?:19|20)\d\d(?:\s+\d{2,4})?|\d\d\s+\d\d)$/, "").trim();
}

const tnGstKey = (g) => String(g || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
const TN_GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
const tnPan = (g) => { const k = tnGstKey(g); return k.length >= 12 ? k.slice(2, 12) : ""; };
const tnLive = (c) => c && !c.deleted;
const TN_PANRE = /^[A-Z]{5}\d{4}[A-Z]$/;
// a client's PAN: its GSTIN's, else the PAN it was given
const tnClientPan = (c) => { const a = tnPan(c && c.gstin); if (TN_PANRE.test(a)) return a; const b = tnGstKey(c && c.pan); return TN_PANRE.test(b) ? b : ""; };
// two names alike: the same look (tallyLookKey: case, punctuation, a bracketed word, a year) or most words shared
const tnAlike = (a, b) => { const x = tallyLookKey(a); return (!!x && x === tallyLookKey(b)) || nameScore(a, b) >= 0.75; };
const tnNameOf = (c) => String((c && c.name) || "");

// next-link-choose (11-Nov-2026; a client linked by itself to an empty copy of its company, a near-identical name, while
// the real one was open too): the key under which Tally companies LOOK ALIKE to a person: tallyYearKey with any bracketed
// word taken off too ("X (Depot)", "X (New)"). Never a link by itself: the lists ask a person when two share it.
function tallyLookKey(s) { return tnKept(TN_KEPT.look, s, (t) => tallyYearKey(t.replace(/\(\s*p\s*\)/gi, " pvt ").replace(/[([{][^()[\]{}]*[)\]}]/g, " "))); }
// two companies that look alike are two candidates unless both GSTINs are known and differ (another business)
const tnOtherGst = (g, og) => !(TN_GST.test(g) && TN_GST.test(og) && g !== og);
const tnOtherName = (o) => String((o && (o.company || o.name)) || "");

// clients: [{id, name, gstin, deleted}]; company: {name, gstin}; linkedClients: the ids already linked to ANOTHER company
// others (optional): the firm's other Tally companies [{company | name, gstin, client}]: one not linked to another client
// that looks alike (tallyLookKey of the company or of the client's name) or has the same GSTIN makes it uncertain: null
// {client, why: "gstin" | "pan" | "name"} or null
function autoLinkFor(company, clients, linkedClients, others) {
  const taken = linkedClients instanceof Set ? linkedClients : new Set(linkedClients || []);
  const all = (clients || []).filter(tnLive), g = tnGstKey(company && company.gstin);
  let hit = null, why = "";
  if (TN_GST.test(g)) {
    const m = all.filter((c) => tnGstKey(c.gstin) === g);
    if (m.length === 1) { hit = m[0]; why = "gstin"; }
    else if (m.length > 1) return null;   // two clients with one GSTIN: a person chooses
  }
  if (!hit) {
    const k = tallyNameKey(company && company.name);
    const m = k ? all.filter((c) => tallyNameKey(tnNameOf(c)) === k) : [];
    if (m.length > 1) return null;
    if (m.length === 1) { hit = m[0]; why = "name"; }
    else {
      // 22-Dec-2026 (the owner's Tally connect design; review of tally-connect-w1): after the name, the PAN of the company's
      // GSTIN (a branch's GSTIN in another state, or a client given its PAN only), and only when exactly one live client not
      // linked elsewhere has that PAN, its name is alike the company's, and no other such client's name is alike. Else a
      // person chooses (a proprietor's PAN on a business of another name never links it to the proprietor by itself)
      if (!TN_GST.test(g)) return null;
      const free = all.filter((c) => !taken.has(String(c.id))), pm = free.filter((c) => tnClientPan(c) === g.slice(2, 12));
      if (pm.length !== 1 || !tnAlike(company && company.name, tnNameOf(pm[0]))) return null;
      if (free.some((c) => c !== pm[0] && tnAlike(company && company.name, tnNameOf(c)))) return null;
      // (review 2) another company has that client's own GSTIN, or the same PAN and no client yet: it may be the client's
      // own books (this one a branch): a person chooses
      const hg = tnGstKey(pm[0].gstin), me = String((company && company.name) || "");
      if ([].concat(others || []).some((o) => { const n = tnOtherName(o), og = tnGstKey(o.gstin);
        return n && n !== me && ((TN_GST.test(hg) && og === hg) || (TN_GST.test(og) && og.slice(2, 12) === g.slice(2, 12) && !o.client)); })) return null;
      hit = pm[0]; why = "pan";
    }
  }
  if (taken.has(String(hit.id))) return null;
  const a = tnPan(hit.gstin), b = tnPan(company && company.gstin);
  if (a && b && a !== b) return null;
  if (others) {
    const me = String((company && company.name) || ""), ks = [tallyLookKey(me), tallyLookKey(tnNameOf(hit))].filter(Boolean);
    const alike = [].concat(others).some((o) => { const n = tnOtherName(o);
      if (!n || n === me || (o.client && String(o.client) !== String(hit.id))) return false;
      const og = tnGstKey(o.gstin);
      return (ks.includes(tallyLookKey(n)) && tnOtherGst(g, og)) || (TN_GST.test(g) && og === g); });
    if (alike) return null;   // two companies could be this client's: a person chooses
  }
  return { client: hit, why };
}

// a companies report linked in an order that never depends on the report's order: the companies matched by GSTIN first,
// then by name, then by PAN, then the rest (each keeps its place among its kind)
function autoLinkOrder(list, clients, linkedClients) {
  const r = { gstin: 0, name: 1, pan: 2 };
  const rank = (c) => { const m = autoLinkFor(c, clients, linkedClients); return m ? r[m.why] : 3; };
  return (list || []).map((c, i) => [rank(c), i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}
// (a word's plural "s" off, as the app's baseKey: "spaces" = "space"; "business", "gas" kept)
const tnWords = (s) => tallyNameKey(s).split(" ").filter((w) => w.length > 1 && !["pvt", "ltd", "llp", "co", "the"].includes(w)).map((w) => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));
// how alike two names are, 0..1: the share of the shorter name's words the other has. Initials shared alone ("IX Space" /
// "IX Designs", staging 31-Dec-2026: another client's company offered level with the client's own) are no likeness: 0
// unless a word of 3 letters or more is shared too, or every word of both names is ("JK & Co" / "JK")
function nameScore(a, b) {
  const x = tnWords(a), y = tnWords(b);
  if (!x.length || !y.length) return 0;
  if (tallyNameKey(a) === tallyNameKey(b)) return 1;
  const [s, l] = x.length <= y.length ? [x, new Set(y)] : [y, new Set(x)];
  const hit = s.filter((w) => l.has(w));
  return hit.some((w) => w.length > 2) || hit.length === Math.max(x.length, y.length) ? hit.length / Math.max(x.length, y.length) : 0;
}

// the companies offered for a client, best first: {company, gstin, ..., score, why: "gstin" | "name" | "like" | ""}
// companies: [{company, gstin, client}] (client: the client it is linked to, "" when none). Those linked to another
// client are left out; the rest are all kept (a person may pick any), the likely ones on top.
function suggestFor(co, companies) {
  const id = String((co && co.id) || ""), g = tnGstKey(co && co.gstin), pan = tnPan(co && co.gstin);
  return (companies || []).filter((c) => c && c.company && (!c.client || String(c.client) === id)).map((c) => {
    let score = 0, why = "";
    const cg = tnGstKey(c.gstin);
    if (g && cg && cg === g) { score = 3; why = "gstin"; }
    else if (sameTallyName(c.company, co && co.name) || (co && co.tallyName && sameTallyName(c.company, co.tallyName))) { score = 2; why = "name"; }
    else { const s = Math.max(nameScore(c.company, co && co.name), co && co.tallyName ? nameScore(c.company, co.tallyName) : 0); if (s >= 0.5) { score = 1 + s / 2; why = "like"; } }
    if (pan && cg && tnPan(cg) !== pan) score = Math.min(score, 0);   // another PAN's company: never on top
    return Object.assign({}, c, { score, why });
  }).sort((a, b) => b.score - a.score || String(b.at || "").localeCompare(String(a.at || "")) || a.company.localeCompare(b.company));
}

// the clients a new name (or GSTIN) would duplicate: the same name normalised, or the same GSTIN, then names much alike
// [{client, why: "same" | "gstin" | "like"}]
function similarClients(name, gstin, clients) {
  const k = tallyNameKey(name), g = tnGstKey(gstin), out = [];
  (clients || []).filter(tnLive).forEach((c) => {
    if (g && tnGstKey(c.gstin) === g) out.push({ client: c, why: "gstin" });
    else if (k && tallyNameKey(tnNameOf(c)) === k) out.push({ client: c, why: "same" });
    else if (k && k.length >= 4 && nameScore(name, tnNameOf(c)) >= 0.75) out.push({ client: c, why: "like" });
  });
  const rank = { gstin: 0, same: 1, like: 2 };
  return out.sort((a, b) => rank[a.why] - rank[b.why]);
}

// a client's name from a Tally company's: the period taken off ("SALESIFY MARKETING LLP - (from 1-Apr-25)" →
// "SALESIFY MARKETING LLP"). 31-Oct-2026 (the owner: "this is different tally and splitted.. I need to connect to April 2018
// tally only.. I should have option to choose"): a split company's bare date or year range too ("<company> 01 Apr 2018",
// "X 2024-25", "X from 1-Apr-2018"), so the client of that name is found and offered. Used
// to compare and to suggest only: the link always names the Tally company in full (each split is its own company), and
// tallyNameKey (what is linked by itself) is unchanged.
const TN_DATE = /\s*[-–—:,]?\s*(?:(?:from|fy|f\.y\.?|w\.?e\.?f\.?)\s*[:.\-]?\s*)?(?:\d{1,2}(?:st|nd|rd|th)?[-\/. ]+(?:\d{1,2}|jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?[-\/. ]+(?:19|20)?\d{2}|(?:19|20)\d{2}\s*[-–\/]\s*(?:19|20)?\d{2})\s*$/i;
function clientNameFromTally(company) {
  let t = String(company || "").trim();
  for (let i = 0; i < 3; i++) { const u = t.replace(TN_PERIOD, "").replace(TN_TAIL, "").replace(TN_DATE, "").trim(); if (u === t) break; t = u; }
  return t || String(company || "").trim();
}
export { tallyNameKey, sameTallyName, tallyYearKey, tallyLookKey, autoLinkFor, autoLinkOrder, nameScore, suggestFor, similarClients, clientNameFromTally };
