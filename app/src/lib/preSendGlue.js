// The check before anything goes to Tally, wired to the page (next-no-exceptions): Bridge.post (src/js/24) asks
// globalThis.FCPreSend, which loads this file on the first posting (its own chunk: nothing added to the first file but
// the stub in bridgeOff.js). FinCom's copy of the client's Tally ledgers (Ledgers, src/js/58), read again from FinCom's
// cloud only when something is missing and the cloud's list changed (Ledgers.load cloudOnly: never a read of Tally),
// Tally's payroll employees when the books hold them, and the LEDGER master FinCom already sends (ledgerMasterXml).
/* global Ledgers, ledgerMasterXml, S */
import { preSend, createdWords, toxml } from "./preSend.js";
import { groupGuess } from "./tallyLacks.js";
export { postReason } from "./postReasons.js";
export let last = null;
/* global PostGate, toast, askConfirm, esc, ledCmp */
const low = (x) => String(x == null ? "" : x).normalize("NFC").toLowerCase().trim();
const STD_GROUPS = ["Sundry Debtors", "Sundry Creditors", "Indirect Expenses", "Direct Expenses", "Indirect Incomes", "Direct Incomes", "Current Liabilities", "Current Assets",
  "Duties & Taxes", "Bank Accounts", "Cash-in-Hand", "Loans & Advances (Asset)", "Loans (Liability)", "Deposits (Asset)", "Suspense A/c", "Sales Accounts", "Purchase Accounts", "Capital Account"];
// the base kind of the client's own voucher types FinCom posts with (sales, notes, purchase), by FinCom's settings
function baseOfCo(co) {
  const m = new Map(), add = (t, b) => [].concat(t || []).forEach((x) => { if (x) m.set(low(x), b); });
  try {
    const sc = (S.sales && S.sales.cid === co.id && S.sales.cfg) || {};
    add(sc.voucherType, "sale"); add(sc.creditNoteType || co.creditNoteType, "sale"); add(sc.debitNoteType || co.debitNoteType, "purchase");
    if (/purchase/i.test(String(co.voucherType || ""))) add(co.voucherType, "purchase");
  } catch (e) { /* the standard names only */ }
  return (t) => m.get(low(t)) || "";
}
const groupsOf = (cid) => { try { const h = Ledgers.cur(cid) || {}; return Array.from(new Set(STD_GROUPS.concat(Object.keys(h.parents || {})))).sort(); } catch (e) { return STD_GROUPS.slice(); } };
// the one question at the press for the ledgers whose group FinCom is not sure of: each with FinCom's suggestion
// preselected. -> [groups] (OK) | null (Cancel)
async function askGroups(ask, company, cid) {
  if (typeof askConfirm !== "function") return null;
  const e = typeof esc === "function" ? esc : (t) => String(t), gs = groupsOf(cid);
  // (the re-review) a look-alike Tally has: offered first (preselected), a new ledger only when chosen
  const opt = (v, t, on) => '<option value="' + e(v) + '"' + (on ? " selected" : "") + ">" + e(t) + "</option>";
  // (the third review) "Use" preselected only for a look-alike whose group FinCom does not know (it may be the one); a
  // look-alike of a group that does not fit the line (a bank ledger as a receipt's party, a creditor for a sale): "Create new"
  const sel = (a, i) => '<select data-ask-group="' + i + '">' + (a.alike || []).map((n) => opt("use:" + n, "Use “" + n + "” (in Tally)", !!a.useFirst && n === a.useFirst)).join("") +
    Array.from(new Set([a.group].concat(gs))).map((g) => opt(g, (a.alike && a.alike.length ? "Create new under " : "") + g, !a.useFirst && g === a.group)).join("") + "</select>";
  const r = await askConfirm({ title: "Tally doesn't have " + (ask.length === 1 ? "this ledger" : "these " + ask.length + " ledgers") + " by this name", ok: "Post", wide: true,
    body: '<div data-ask-ledgers="' + ask.length + '">' + ask.map((a, i) => '<p style="margin:0 0 8px">Ledger <b>' + e(a.name) + "</b> under " + sel(a, i) + (company ? " in <b>" + e(company) + "</b>" : "") + ' <span class="note">(' + e(a.why) + ")</span></p>").join("") +
      '<p class="note" style="margin:10px 0 0">Use the ledger Tally has, or create a new one under the group chosen (FinCom suggests one). Nothing is sent to Tally until you press the button.</p></div>',
    read: () => ask.map((a, i) => { const el = document.querySelector('#confirmBox [data-ask-group="' + i + '"]'); return (el && el.value) || a.group; }) });
  return r && r.ok ? (r.data || ask.map((a) => (a.useFirst ? "use:" + a.useFirst : a.group))) : null;
}
const employeesOf = (cid) => { try { const b = S.books, p = b && b.cid === cid && b.payroll; return p && Array.isArray(p.employees) ? p.employees.filter((e) => e && e.name && !e.group && !e.gone) : null; } catch (e) { return null; } };
export async function run(payload, co, refused) {
  if (!co || typeof Ledgers !== "object") return payload;
  const cid = co.id, emp = /<EMPLOYEENAME>/.test(JSON.stringify(payload.vouchers || [])) ? employeesOf(cid) : null;
  // (the re-review) a bill's or invoice's party: its GSTIN (and state) from FinCom's own entry data, for a ledger made new
  const ents = (((S.data || {})[cid] || {}).entries) || {}, partyOf = (id) => { const x = (ents[id] || {}).x; return x ? { gstin: x.vendorGstin || x.customerGstin || x.partyGstin || "" } : null; };
  const r = await preSend(payload, { ledgers: Ledgers.list(cid), employees: emp, baseOf: baseOfCo(co), partyOf,
    refresh: async () => { await Ledgers.load(cid, { cloudOnly: true }); return Ledgers.list(cid); },
    masterXml: typeof ledgerMasterXml === "function" ? ledgerMasterXml : null, groupGuess });
  last = r;
  if (Array.isArray(refused)) refused.push(...r.results);
  let out = r.payload;
  // a ledger whose group FinCom is not sure of: asked once, FinCom's group preselected; Cancel holds its entries
  if (r.ask.length) {
    const groups = await askGroups(r.ask, payload.company, cid);
    if (groups) {
      r.ask.forEach((a, i) => {
        const g = groups[i] || a.group;
        if (/^use:/.test(g)) {      // the ledger Tally has: the entries naming this one are sent with it
          const to = g.slice(4), re = new RegExp("<(LEDGERNAME|PARTYLEDGERNAME)>\\s*" + toxml(a.name.trim()).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*</\\1>", "g"), ids = new Set(a.ids);
          out = Object.assign({}, out, { vouchers: out.vouchers.map((v) => (ids.has(v.id) ? Object.assign({}, v, { xml: String(v.xml).replace(re, (m, t) => "<" + t + ">" + toxml(to) + "</" + t + ">") }) : v)) });
          r.mapped.push({ from: a.name, to, how: "chosen" });
          return;
        }
        out.masters.push({ id: "led:" + a.name, xml: a.xml(g), auto: true }); r.created.push({ name: a.name, group: g, asked: true });
      });
    } else {
      const ids = new Set(), by = new Map();
      r.ask.forEach((a) => a.ids.forEach((id) => { ids.add(id); (by.get(id) || by.set(id, []).get(id)).push(a.name); }));
      by.forEach((ns, id) => (refused || []).push({ id, ok: false, held: true, sub: "ledger_not_created", message: "Not sent: Tally doesn't have ledger " + ns.map((n) => "“" + n + "”").join(", ") + ", and it was not created (the question was cancelled). Choose the ledger in FinCom, or create it, then send again." }));
      out = Object.assign({}, out, { vouchers: out.vouchers.filter((v) => !ids.has(v.id)) });
    }
  }
  r.note = createdWords(r.created);
  // (the owner, 18-Dec-2026: "we can create ledgers also") the ledgers this check creates are not asked about again by
  // PostGate: told they are approved, with any it already holds for THIS company only; a master the page adds is asked
  if (r.created.length && typeof PostGate === "object" && PostGate.approve) {
    const cmp = (x) => (typeof ledCmp === "function" ? ledCmp(x) : low(x)), a = PostGate.ok;
    const held = a && Date.now() < a.until && (!a.company || a.company === cmp(payload.company)) ? Array.from(a.names) : [];
    PostGate.approve(held.concat(r.created.map((c) => c.name)), payload.company);
  }
  // a ledger made under Indirect Expenses (its name says an expense): said on the page; its entries carry the note
  r.notes = r.created.filter((c) => c.note).map((c) => c.note);
  if (r.notes.length && typeof toast === "function") toast(r.notes.join(" "));
  return out;
}
