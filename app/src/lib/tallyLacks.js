// UX wave 2 (the first-time audit: about 100 postings refused by Tally for a ledger, cost centre or employee it lacked,
// some "created 0 of N" with no reason): before a posting, the ledgers an entry needs that FinCom's copy of the client's
// Tally masters lacks, said as "Tally doesn't have: X, Y" with ONE button, "Create them in Tally and post".
// Only the request kinds FinCom already sends (the owner's approval): a ledger by the Import of a LEDGER master
// (ledgerMasterXml, src/js/22, as Bank's new ledgers send it), sent with the vouchers in the same posting (masters first,
// Bridge.post), and a payroll employee by its own master request (lib/payrollPost.js createEmployees, on Payroll). A
// ledger whose group FinCom cannot tell is listed and nothing is sent: the person creates it in Tally. The masters copy
// empty or unknown: nothing is held back (Tally decides, as before).
/* global askConfirm, esc, ledgerMasterXml, PostGate */
// the group a new ledger goes under, from its name alone; "" when FinCom cannot tell
export function groupGuess(name) {
  const n = " " + String(name || "").toLowerCase().replace(/[^a-z0-9&%]+/g, " ") + " ";
  // (review) money owed TO the client, or paid ahead: never guessed ("Rent Receivable", "Salary Advance", "TDS Receivable",
  // "Prepaid Insurance", "Interest on TDS"): listed, the person creates it
  if (/ (bank|cash|loan|capital|drawings?|suspense|receivables?|received|advances?|prepaid|deposits?|claims?|refund|interest on|income) /.test(n)) return "";
  if (/ (pf|epf|esi|esic|provident|state insurance|salary|salaries|wages|bonus|rent|audit fees?|professional fees?) (payable|outstanding|due) /.test(n)) return "Current Liabilities";
  if (/ (tds|tcs|gst|cgst|sgst|igst|utgst|cess|professional tax|pt) /.test(n)) return "Duties & Taxes";
  if (/ (payable|outstanding|provision) /.test(n)) return "Current Liabilities";
  if (/ (salary|salaries|wages|bonus|gratuity|staff welfare|rent|electricity|telephone|internet|repairs?|maintenance|conveyance|travel(l?ing)?|printing|stationery|postage|insurance|depreciation|bank charges|interest paid|audit fees|professional fees|legal|office expenses?|misc(ellaneous)? expenses?|employer|contribution) /.test(n)) return "Indirect Expenses";
  return "";
}
// the ledgers of the vouchers not in the copy (list: [{name}] | null). {known: false} when the copy is empty or unknown
export function ledgersLacking(vouchers, list, key) {
  const k = key || ((s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase());
  if (!Array.isArray(list) || !list.length) return { known: false, missing: [] };
  const have = new Set(list.map((l) => k(l && l.name)).filter(Boolean)), seen = new Set(), missing = [];
  [].concat(vouchers || []).forEach((v) => (v.lines || []).forEach((l) => { const n = String(l.ledger || "").trim(), x = k(n); if (n && !have.has(x) && !seen.has(x)) { seen.add(x); missing.push(n); } }));
  return { known: true, missing };
}
const words = (ns) => ns.slice(0, 8).join(", ") + (ns.length > 8 ? " and " + (ns.length - 8) + " more" : "");
export const lacksWords = (ns) => "Tally doesn't have: " + words(ns);
// asked once: {go: true, masters: [{id, xml}]} to create and post; {go: false, why} when not (Cancel, or a group not known)
export async function lacksAsk(names, company) {
  const e = typeof esc === "function" ? esc : (t) => String(t);
  const g = names.map((n) => ({ name: n, group: groupGuess(n) })), unknown = g.filter((x) => !x.group);
  if (unknown.length || typeof ledgerMasterXml !== "function") {
    const why = lacksWords(names) + ". FinCom cannot tell which group " + (unknown.length === 1 ? "“" + unknown[0].name + "” goes" : words(unknown.map((x) => x.name)) + " go") + " under: create " + (names.length === 1 ? "it" : "them") + " in Tally, then approve again.";
    return { go: false, why };
  }
  const ok = typeof askConfirm === "function" ? await askConfirm({ title: lacksWords(names), ok: "Create them in Tally and post", wide: true,
    body: '<div data-tally-lacks="' + names.length + '">' + g.map((x) => '<p style="margin:0 0 6px">Ledger <b>' + e(x.name) + "</b> under <b>" + e(x.group) + "</b>" + (company ? " in <b>" + e(company) + "</b>" : "") + "</p>").join("") +
      '<p class="note" style="margin:10px 0 0">FinCom creates them in Tally, then posts the entry, in one go. Nothing is sent until you press the button.</p></div>' }) : false;
  if (!ok) return { go: false, why: "Not posted: " + lacksWords(names) + "." };
  try { if (typeof PostGate === "object" && PostGate.approve) PostGate.approve(names, company); } catch (x) { /* the posting asks again */ }
  return { go: true, masters: g.map((x) => ({ id: "led:" + x.name, xml: ledgerMasterXml({ name: x.name, group: x.group }) })) };
}
