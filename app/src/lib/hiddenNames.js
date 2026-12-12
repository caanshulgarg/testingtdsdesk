// FinCom Bridge 2.5.27 (next-fix-exact-names; the owner's decision of 12-Dec-2026): a master's name in Tally that carries a
// character nobody sees (a line break pasted from Excel at its end, a tab, two spaces together, a space at either end, a
// no-break space). The bridge posts such a name exactly as Tally holds it (bridge-go/exactnames2527.go); FinCom keeps,
// matches and shows the cleaned name. This says so in plain words, never blocking: the bridge's heartbeat and its local
// status give hiddenNames, [[company, kind, name as shown, name as in Tally]] (at most 100). Tally's own reserved-name
// marker (U+0004 at the start of a reserved name) is not one: a reserved name cannot be retyped.
// Plain JavaScript with no globals (the page and the node test read the same words).

const ALTER = { employee: "Employee", payHead: "Pay Head", ledger: "Ledger", costCategory: "Cost Category", voucherType: "Voucher Type", costCentre: "Cost Centre", group: "Group" };
const SEEN = /[^\s\u0000-\u001f\u007f ]/u;

// what is hidden in a name as Tally holds it, as phrases ("a hidden line break at the end of its name"); [] when nothing
export function hiddenWhat(exact) {
  let s = String(exact == null ? "" : exact);
  if (s.startsWith("\u0004")) s = s.slice(1).replace(/^ /, ""); // Tally's reserved-name marker
  const chars = Array.from(s);
  let first = chars.findIndex((c) => SEEN.test(c)), last = -1;
  for (let i = chars.length - 1; i >= 0; i--) if (SEEN.test(chars[i])) { last = i; break; }
  if (first < 0) return [];
  const lead = chars.slice(0, first).join(""), mid = chars.slice(first, last + 1).join(""), tail = chars.slice(last + 1).join("");
  const out = [];
  const where = (re, what) => {
    if (re.test(tail)) out.push("a hidden " + what + " at the end of its name");
    if (re.test(lead)) out.push("a hidden " + what + " at the start of its name");
    if (re.test(mid)) out.push("a hidden " + what + " inside its name");
  };
  where(/[\r\n]/, "line break");
  where(/\t/, "tab");
  if (/ /.test(tail)) out.push("a space at the end of its name");
  if (/ /.test(lead)) out.push("a space at the start of its name");
  if (/ {2,}/.test(mid)) out.push("two spaces together in its name");
  if (/ /.test(s)) out.push("a no-break space in its name");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s)) out.push("a hidden character in its name");
  return out;
}

const join = (l) => (l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]);

// the warning for one name ("" when nothing is hidden)
export function hiddenNameWords(kind, shown, exact) {
  const what = hiddenWhat(exact);
  if (!what.length) return "";
  const name = String(shown || "").trim() || String(exact).replace(/[\s\u0000-\u001f\u007f ]+/g, " ").trim();
  return "In Tally, “" + name + "” has " + join(what) + ". FinCom posts it exactly as Tally has it; to tidy it, retype the name in Tally (Alter › " + (ALTER[kind] || "Ledger") + ").";
}

// the warnings for one Tally company from the bridge's list (any other company's left out; at most max), each
// {kind, name, exact, words}; kinds limits them (e.g. the Payroll page: employees, pay heads, ledgers, cost categories)
export function hiddenNamesFor(list, company, kinds, max = 20) {
  const co = String(company || "").trim().toLowerCase(), out = [], seen = new Set();
  for (const r of Array.isArray(list) ? list : []) {
    if (!Array.isArray(r) || r.length < 4 || String(r[0] || "").trim().toLowerCase() !== co) continue;
    const [, kind, name, exact] = r.map((x) => String(x == null ? "" : x));
    if (kinds && !kinds.includes(kind)) continue;
    const words = hiddenNameWords(kind, name, exact), k = kind + "\u0000" + exact;
    if (!words || seen.has(k)) continue;
    seen.add(k);
    out.push({ kind, name, exact, words });
    if (out.length >= max) break;
  }
  return out;
}
