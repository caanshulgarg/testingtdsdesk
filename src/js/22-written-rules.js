/* ================================================================== */
/* Written rules: say it once, and every statement follows it          */
/* ================================================================== */
const RULE_MODES = ["UPI", "NEFT", "RTGS", "IMPS", "CHQ", "ACH", "CASH", "CARD"];
const RULE_KINDS = [                       // firm-wide rules point at a kind, resolved per client
  ["charges", "Bank charges ledger"], ["interest", "Interest received ledger"], ["salary", "Salaries ledger"],
  ["tds", "TDS payable ledger"], ["gstCash", "GST cash ledger"], ["advanceTax", "Advance tax ledger"],
  ["pf", "PF payable ledger"], ["esi", "ESI payable ledger"], ["cash", "Cash ledger"], ["roundOff", "Round off ledger"]
];
function firmRules(){ S.firm.bankRules = S.firm.bankRules || []; return S.firm.bankRules; }
function clientRules(){ const b = B(); if (!b) return []; b.wrules = b.wrules || []; return b.wrules; }
function allRules(){ return clientRules().concat(firmRules()); }   // client rules win
function newRule(p){
  return Object.assign({
    id: uid("rl"), name: "", scope: "client", off: false,
    when: {text: [], dir: "any", amtMin: "", amtMax: "", modes: [], acNo: "", account: "any", from: "", to: ""},
    then: {action: "set", ledger: "", kind: "", vtype: "", tdsNature: "", tdsAtPay: false, splits: [], narr: "", ready: true},
    stats: {used: 0, over: 0, lastAt: ""}
  }, p || {});
}
function saveRules(scope){
  if (scope === "firm") Store.saveFirm();
  else saveBank({wrules: true});
}
/* ---------- does this rule fit this line? ---------- */
function ruleHits(rule, row, acc){
  if (!rule || rule.off) return false;
  const w = rule.when || {}, hay = (row.narr + " " + (row.ref || "")).toLowerCase();
  for (const c of (w.text || [])){
    const v = String(c.v || "").toLowerCase().trim();
    if (!v) continue;
    const has = hay.includes(v);
    if (c.op === "has" && !has) return false;
    if (c.op === "not" && has) return false;
    if (c.op === "starts" && !hay.trim().startsWith(v)) return false;
    if (c.op === "is" && normName(row.dec.name || "") !== normName(v) && hay.trim() !== v) return false;
  }
  if (w.dir === "out" && !row.debit) return false;
  if (w.dir === "in" && !row.credit) return false;
  const amt = row.debit || row.credit;
  if (w.amtMin !== "" && w.amtMin != null && amt < num(w.amtMin)) return false;
  if (w.amtMax !== "" && w.amtMax != null && amt > num(w.amtMax)) return false;
  if ((w.modes || []).length && !w.modes.includes(row.dec.mode || "")) return false;
  if (w.acNo){
    const want = String(w.acNo).replace(/\D/g, "");
    const got = (row.narr.match(/\d{6,18}/g) || []).map(x => x.replace(/^0+/, ""));
    if (want && !got.some(g => g.endsWith(want.replace(/^0+/, "")) || want.endsWith(g))) return false;
  }
  if (w.account && w.account !== "any" && acc && acc.id !== w.account) return false;
  if (w.from && row.date < w.from) return false;
  if (w.to && row.date > w.to) return false;
  return (w.text || []).some(c => String(c.v || "").trim() && c.op !== "not") || w.acNo || (w.modes || []).length ||
         w.amtMin !== "" || w.amtMax !== "";   // a rule with no positive condition never fires
}
// the ledger a rule asks for, in this client's Tally
function ruleLedger(rule, co){
  if (rule.then.kind) return stdLedger(co, rule.then.kind) || "";
  return rule.then.ledger || "";
}
function ruleLabel(rule){ return rule.name || (rule.when.text || []).map(c => c.v).filter(Boolean).join(" + ") || "rule"; }
// fill {month}, {year}, {party}, {amount} in a narration
function ruleNarr(tpl, row){
  if (!tpl) return "";
  const d = row.date ? new Date(row.date) : null;
  return tpl.replace(/\{month\}/gi, d ? d.toLocaleString("en-IN", {month: "long"}) : "")
            .replace(/\{year\}/gi, d ? String(d.getFullYear()) : "")
            .replace(/\{party\}/gi, row.dec.name || "")
            .replace(/\{amount\}/gi, INR.format(row.debit || row.credit))
            .replace(/\{date\}/gi, row.date ? fmtDate(row.date) : "");
}
/* ---------- put a rule on a line ---------- */
function applyRule(rule, row, co, acc){
  const led = ruleLedger(rule, co);
  // the rule decides the line: a bill, an invoice or TDS an earlier suggestion put on it goes (audit of 22-Nov-2026: a split
  // kept the old bill's TDS at payment, and the voucher did not balance)
  bankUnlink(row);
  if (rule.then.action === "ignore"){
    row.ledger = ""; row.state = "ignored"; row.ruleId = rule.id; row.srcLabel = "rule: " + ruleLabel(rule);
    row.why = ["Set aside by your rule \u201c" + ruleLabel(rule) + "\u201d."];
    return true;
  }
  if (!led || !exactLedger(led)){
    row.ruleId = rule.id; row.ruleWant = led;
    row.state = "attention"; row.ledger = "";
    row.why = ["Your rule \u201c" + ruleLabel(rule) + "\u201d asks for " + (led ? "\u201c" + led + "\u201d" : "a ledger") + ", which is not in Tally. Choose one, or create it."];
    row.source = "rule"; row.level = "none"; row.srcLabel = "rule needs a ledger";
    return true;
  }
  row.ledger = exactLedger(led);
  row.ruleId = rule.id;
  row.source = "rule";
  row.srcLabel = "rule: " + ruleLabel(rule);
  row.level = rule.then.ready ? "auto" : "guess";
  row.why = ["Your rule \u201c" + ruleLabel(rule) + "\u201d sets " + row.ledger + "."];
  row.vtype = rule.then.vtype || vtypeFor(row, row.ledger);
  row.userSet = false;
  row.splits = [];
  if ((rule.then.splits || []).length){
    const amt = row.debit || row.credit;
    let left = r2(amt);
    const parts = [];
    rule.then.splits.forEach((sp, i) => {
      const lname = sp.kind ? stdLedger(co, sp.kind) : sp.ledger;
      const value = sp.pct !== "" && sp.pct != null ? r2(amt * num(sp.pct) / 100) : r2(num(sp.amt));
      if (lname && exactLedger(lname) && value > 0){ parts.push({ledger: exactLedger(lname), amt: value}); left = r2(left - value); }
    });
    // the rule's parts come to more than the line (a fixed split of 10,000 on a payment of 5,000): no split is guessed,
    // the line waits for a person (re-review of the bank audit: its voucher was Dr 10,000 against Cr 5,000)
    if (parts.length && left < -0.009){
      row.state = "attention"; row.level = "none";
      row.why.push("Its split comes to " + INR.format(r2(amt - left)) + ", more than the " + INR.format(amt) + " on the statement, so it was not applied: set the split by hand, or change the rule.");
      return true;
    }
    if (parts.length){
      if (left > 0.009) parts.push({ledger: row.ledger, amt: left});         // the rest goes to the main ledger
      row.splits = parts;
      row.why.push("Split: " + parts.map(p => p.ledger + " " + INR.format(p.amt)).join(", ") + ".");
    }
  }
  if (rule.then.tdsAtPay && row.debit){
    const rate = num(rule.then.tdsRate) || 0;
    if (rate > 0){ row.tdsAtPay = r2((row.debit) * rate / 100); row.tdsLedger = bankLedgers(co).tds; row.why.push("TDS at payment " + rate + "%."); }
  }
  if (rule.then.narr) row.ruleNarr = ruleNarr(rule.then.narr, row);
  row.state = rule.then.ready ? "ready" : "suggested";
  return true;
}
// the first rule that fits, client rules before firm rules
function matchRule(row, co, acc){
  const list = allRules();
  for (const r of list) if (ruleHits(r, row, acc)) return r;
  return null;
}
function rulePreview(rule){
  const b = B(); if (!b) return {n: 0, rows: []};
  const acc = curStmt() ? (CO(b.cid).bankAccounts || []).find(a => a.id === curStmt().acctId) : null;
  const rows = b.rows.filter(r => ruleHits(rule, r, acc));
  return {n: rows.length, rows: rows.slice(0, 5), total: b.rows.length};
}
// count how often a rule was overridden by hand, so a bad rule shows up
function noteOverride(row){
  if (!row.ruleId) return;
  const r = allRules().find(x => x.id === row.ruleId);
  if (!r) return;
  r.stats = r.stats || {used: 0, over: 0};
  r.stats.over = (r.stats.over || 0) + 1;
  saveRules(r.scope);
}
function countRuleUse(rows){
  const by = {};
  rows.forEach(r => { if (r.ruleId) by[r.ruleId] = (by[r.ruleId] || 0) + 1; });
  let touched = false;
  allRules().forEach(r => {
    if (by[r.id]){ r.stats = r.stats || {used: 0, over: 0}; r.stats.used = (r.stats.used || 0) + by[r.id]; r.stats.lastAt = new Date().toISOString(); touched = true; }
  });
  if (touched){ saveRules("client"); saveRules("firm"); }
}
/* ---------- make a rule from what you are looking at ---------- */
// the steady part of a narration: drop numbers, dates and reference tails
function steadyPart(narr){
  let s = String(narr || "").toUpperCase();
  s = s.replace(/\b\d{6,}\b/g, " ").replace(/\b\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}\b/g, " ")
       .replace(/\b(UPI|NEFT|RTGS|IMPS|ACH|MMT|CMS|INF)\b[-\/ ]*/g, " ")
       .replace(/[^A-Z& ]+/g, " ").replace(/\s+/g, " ").trim();
  const words = s.split(" ").filter(w => w.length >= 3 && !/^(DR|CR|TO|FROM|THE|AND|PVT|LTD|INDIA|BANK|TRANSFER|PAYMENT|CHARGES?)$/.test(w));
  return words.slice(0, 3).join(" ");
}
function ruleFromRow(row){
  const b = B(), co = CO(b.cid);
  const text = steadyPart(row.narr) || (row.dec.name || "").toUpperCase().slice(0, 20);
  return newRule({
    name: (row.dec.name || text || "New rule").slice(0, 40),
    when: {text: [{op: "has", v: text}], dir: row.debit ? "out" : "in", amtMin: "", amtMax: "", modes: [], acNo: "", account: "any", from: "", to: ""},
    then: {action: "set", ledger: exactLedger(row.ledger) || "", kind: "", vtype: "", tdsNature: "", tdsAtPay: false, splits: [], narr: "", ready: true}
  });
}
/* ---------- rules the app works out for you ---------- */
// group past decisions by their steady wording, and propose a rule where the choice was consistent
function suggestRules(){
  const b = B(), co = CO(b.cid);
  const groups = new Map();
  Object.values((b.hist && b.hist.rows) || {}).forEach(h => {
    if (!h || !h.l) return;
    const text = steadyPart(h.n || h.t || "");
    if (!text || text.length < 3) return;
    const key = text + "|" + (h.d || "any");
    const g = groups.get(key) || {text, dir: h.d || "any", n: 0, leds: {}, sample: h.n || h.t || ""};
    g.n++; g.leds[h.l] = (g.leds[h.l] || 0) + 1;
    groups.set(key, g);
  });
  // words too general to be a rule on their own
  const TOO_BROAD = /^(gst|tax|tds|upi|neft|rtgs|imps|ach|chq|cash|bank|charges?|payment|transfer|credit|debit|interest|fee|emi|loan|salary|refund|reversal|misc|other)$/i;
  const out = [];
  groups.forEach(g => {
    const words = g.text.split(" ").filter(Boolean);
    if (words.length === 1 && (TOO_BROAD.test(words[0]) || words[0].length < 5)) return;   // one common word is not a rule
    const best = Object.entries(g.leds).sort((a, c) => c[1] - a[1])[0];
    if (!best) return;
    const [ledger, hits] = best;
    if (g.n < 3) return;                                   // seen at least three times
    if (hits / g.n < 0.8) return;                          // and the choice was consistent
    if (!exactLedger(ledger)) return;                      // and that ledger is really in Tally
    const probe = {narr: g.text, ref: "", date: "", debit: g.dir === "out" ? 1 : 0, credit: g.dir === "in" ? 1 : 0, dec: {name: g.sample, mode: ""}};
    if (matchRule(probe, co, null)) return;                // a rule already covers this
    out.push({text: g.text, dir: g.dir, ledger: exactLedger(ledger), n: g.n, agree: Math.round(hits / g.n * 100), sample: g.sample});
  });
  return out.sort((a, c) => c.n - a.n).slice(0, 25);
}
/* ---------- the same rules for your other clients ---------- */
async function copyRulesTo(rules){
  if (!rules.length){ toast("Choose at least one rule."); return; }
  const others = Object.values(S.companies).filter(c => c.id !== S.bank.cid).sort((a, b2) => a.name.localeCompare(b2.name));
  if (!others.length){ toast("There is only one client at the moment."); return; }
  const fixed = rules.filter(r => r.then.ledger && !r.then.kind).length;
  const ans = await askConfirm({title: "Copy " + rules.length + " rule" + (rules.length === 1 ? "" : "s") + " to other clients", ok: "Copy the rules", wide: true,
    body: (fixed ? '<p class="bk-warn">' + fixed + " of these name a ledger directly. In a client whose Tally has no ledger of that name, matching lines will simply wait in To review \u2014 nothing wrong is posted.</p>" : "") +
      '<p class="note">Rules are added at the top of each client\u2019s list. Nothing already decided is changed.</p>' +
      '<div class="row" style="margin:6px 0"><button class="btn small" type="button" id="cpAll">Tick all</button><button class="btn small" type="button" id="cpNone">Untick all</button></div>' +
      '<div style="max-height:320px;overflow:auto;border:1px solid var(--rule);border-radius:8px;padding:8px">' +
      others.map(c => '<label class="chk"><input type="checkbox" class="cpCo" value="' + c.id + '"> ' + esc(c.name) + "</label>").join("") + "</div>",
    onReady: box => {
      const set = v => box.querySelectorAll(".cpCo").forEach(x => { x.checked = v; });
      const a = box.querySelector("#cpAll"), n = box.querySelector("#cpNone");
      if (a) a.onclick = () => set(true);
      if (n) n.onclick = () => set(false);
    },
    read: () => ({ids: Array.from(document.querySelectorAll(".cpCo")).filter(x => x.checked).map(x => x.value)})});
  if (!ans) return;
  const ids = ans.data.ids;
  if (!ids.length){ toast("No client was ticked."); return; }
  let done = 0;
  for (const cid of ids){
    const have = (await BankDB.get("wrules:" + cid)) || [];
    const copies = rules.map(r => Object.assign(JSON.parse(JSON.stringify(r)), {id: uid("rl"), scope: "client", stats: {used: 0, over: 0, lastAt: ""}, copiedFrom: CO(S.bank.cid).name}));
    await BankDB.set("wrules:" + cid, copies.concat(have));
    done++;
  }
  toast(rules.length + " rule" + (rules.length === 1 ? "" : "s") + " copied to " + done + " client" + (done === 1 ? "" : "s") + ".");
  render();
}

/* ---------- writing a rule ---------- */
async function openRuleEditor(rule, isNew){
  const b = B(), co = CO(b.cid);
  const accs = co.bankAccounts || [];
  const ledgers = (b.ledgers.list || []).map(l => l.name);
  const c0 = (rule.when.text || [])[0] || {op: "has", v: ""};
  const c1 = (rule.when.text || [])[1] || {op: "has", v: ""};
  const sp = (rule.then.splits || [])[0] || {ledger: "", pct: "", amt: ""};
  const body =
    '<div class="bk-form two"><label><span>Name this rule</span><input type="text" id="rlName" value="' + esc(rule.name) + '" placeholder="Bajaj loan EMI"></label>' +
    '<label><span>Where it applies</span><select id="rlScope"><option value="client"' + (rule.scope === "client" ? " selected" : "") + '>Only ' + esc(co.name) + '</option><option value="firm"' + (rule.scope === "firm" ? " selected" : "") + ">Every client (firm-wide)</option></select></label></div>" +
    '<h3 style="margin:12px 0 4px;font-size:15px">When the line\u2026</h3>' +
    '<div class="bk-form three"><label><span>Description</span><select id="rlOp0"><option value="has"' + (c0.op === "has" ? " selected" : "") + '>contains</option><option value="starts"' + (c0.op === "starts" ? " selected" : "") + '>starts with</option><option value="is"' + (c0.op === "is" ? " selected" : "") + '>is exactly</option><option value="not"' + (c0.op === "not" ? " selected" : "") + '>does not contain</option></select></label>' +
    '<label><span>These words</span><input type="text" id="rlV0" value="' + esc(c0.v) + '" placeholder="BAJAJFIN"></label>' +
    '<label><span>Money</span><select id="rlDir"><option value="any"' + (rule.when.dir === "any" ? " selected" : "") + '>either way</option><option value="out"' + (rule.when.dir === "out" ? " selected" : "") + '>going out</option><option value="in"' + (rule.when.dir === "in" ? " selected" : "") + '>coming in</option></select></label></div>' +
    '<div class="bk-form three" style="margin-top:6px"><label><span>And also (optional)</span><select id="rlOp1"><option value="has"' + (c1.op === "has" ? " selected" : "") + '>contains</option><option value="not"' + (c1.op === "not" ? " selected" : "") + '>does not contain</option></select></label>' +
    '<label><span>These words</span><input type="text" id="rlV1" value="' + esc(c1.v) + '"></label>' +
    '<label><span>Way of payment</span><select id="rlMode"><option value="">any</option>' + RULE_MODES.map(m => '<option value="' + m + '"' + ((rule.when.modes || [])[0] === m ? " selected" : "") + ">" + m + "</option>").join("") + "</select></label></div>" +
    '<div class="bk-form three" style="margin-top:6px"><label><span>Amount at least</span><input type="number" id="rlMin" value="' + esc(rule.when.amtMin) + '"></label>' +
    '<label><span>Amount at most</span><input type="number" id="rlMax" value="' + esc(rule.when.amtMax) + '"></label>' +
    '<label><span>Bank account</span><select id="rlAcc"><option value="any">all accounts</option>' + accs.map(a => '<option value="' + a.id + '"' + (rule.when.account === a.id ? " selected" : "") + ">" + esc(a.bank + (a.last4 ? " \u2026" + a.last4 : "")) + "</option>").join("") + "</select></label></div>" +
    '<h3 style="margin:12px 0 4px;font-size:15px">\u2026 then</h3>' +
    '<div class="bk-form three"><label><span>Do this</span><select id="rlAction"><option value="set"' + (rule.then.action === "set" ? " selected" : "") + '>use this ledger</option><option value="ignore"' + (rule.then.action === "ignore" ? " selected" : "") + '>set the line aside</option></select></label>' +
    '<label><span>Ledger (must exist in Tally)</span><input type="text" id="rlLedger" data-ac="1" autocomplete="off" value="' + esc(rule.then.ledger) + '" placeholder="start typing"></label>' +
    '<label><span>or a standard ledger</span><select id="rlKind"><option value="">\u2014</option>' + RULE_KINDS.map(([k, t]) => '<option value="' + k + '"' + (rule.then.kind === k ? " selected" : "") + ">" + esc(t) + "</option>").join("") + "</select></label></div>" +
    '<div class="bk-form three" style="margin-top:6px"><label><span>Split off (optional)</span><input type="text" id="rlSpLed" data-ac="1" autocomplete="off" value="' + esc(sp.ledger || "") + '" placeholder="Interest ledger"></label>' +
    '<label><span>\u2026 this much</span><input type="number" id="rlSpAmt" value="' + esc(sp.amt || "") + '" placeholder="fixed amount"></label>' +
    '<label><span>\u2026 or this %</span><input type="number" id="rlSpPct" value="' + esc(sp.pct || "") + '" placeholder="%"></label></div>' +
    '<div class="bk-form two" style="margin-top:6px"><label><span>Narration for Tally (optional)</span><input type="text" id="rlNarr" value="' + esc(rule.then.narr) + '" placeholder="Rent for {month}"></label>' +
    '<label><span>Voucher type</span><select id="rlVtype"><option value="">decide from the ledger</option>' + ["Payment", "Receipt", "Contra", "Journal"].map(v => '<option' + (rule.then.vtype === v ? " selected" : "") + ">" + v + "</option>").join("") + "</select></label></div>" +
    '<label class="chk" style="margin-top:8px"><input type="checkbox" id="rlReady"' + (rule.then.ready ? " checked" : "") + "> Mark matching lines ready to post (untick to have them shown for checking first)</label>" +
    '<div id="rlPreview" class="bdiag" style="margin-top:10px">Fill in the words above to see what this would match.</div>';
  const ans = await askConfirm({title: isNew ? "New rule" : "Change this rule", ok: isNew ? "Save the rule" : "Save changes", wide: true, body,
    onReady: () => { rulePreviewLive(); ["rlV0", "rlV1", "rlOp0", "rlOp1", "rlDir", "rlMode", "rlMin", "rlMax", "rlAcc"].forEach(id => {
      const el = document.getElementById(id); if (el){ el.addEventListener("input", rulePreviewLive); el.addEventListener("change", rulePreviewLive); } }); },
    read: () => readRuleForm(rule)});
  if (!ans) return null;
  return ans.data;
}
function readRuleForm(base){
  const g = id => (document.getElementById(id) || {}).value || "";
  const r = JSON.parse(JSON.stringify(base));
  r.name = g("rlName").trim();
  r.scope = g("rlScope") || "client";
  r.when.text = [{op: g("rlOp0") || "has", v: g("rlV0").trim()}, {op: g("rlOp1") || "has", v: g("rlV1").trim()}].filter(c => c.v);
  r.when.dir = g("rlDir") || "any";
  r.when.modes = g("rlMode") ? [g("rlMode")] : [];
  r.when.amtMin = g("rlMin"); r.when.amtMax = g("rlMax");
  r.when.account = g("rlAcc") || "any";
  r.then.action = g("rlAction") || "set";
  r.then.ledger = g("rlLedger").trim();
  r.then.kind = g("rlKind") || "";
  r.then.vtype = g("rlVtype") || "";
  r.then.narr = g("rlNarr").trim();
  r.then.ready = !!(document.getElementById("rlReady") || {}).checked;
  const spL = g("rlSpLed").trim(), spA = g("rlSpAmt"), spP = g("rlSpPct");
  r.then.splits = spL && (spA || spP) ? [{ledger: spL, amt: spA, pct: spP}] : [];
  if (!r.name) r.name = (r.when.text[0] || {}).v || "Rule";
  return r;
}
function rulePreviewLive(){
  const box = document.getElementById("rlPreview");
  if (!box) return;
  const r = readRuleForm(newRule());
  const p = rulePreview(r);
  if (!(r.when.text || []).length && !r.when.amtMin && !r.when.amtMax){ box.innerHTML = "Fill in the words above to see what this would match."; return; }
  box.innerHTML = "<b>Matches " + p.n + " of " + p.total + " lines</b> in the statement now open." +
    (p.rows.length ? "<ul style='margin:6px 0 0 18px'>" + p.rows.map(x => "<li>" + fmtDate(x.date) + " \u00b7 " + esc(x.narr.slice(0, 70)) + " \u00b7 " + INR.format(x.debit || x.credit) + "</li>").join("") + "</ul>" : "") +
    (p.n > 5 ? "<div class='nr'>\u2026 and " + (p.n - 5) + " more</div>" : "");
}
/* ---------- running the rules ---------- */
function runRules(rows, opts){
  const b = B(), co = CO(b.cid);
  const st = curStmt();
  const acc = st ? (co.bankAccounts || []).find(a => a.id === st.acctId) : null;
  let hit = 0;
  (rows || b.rows).forEach(r => {
    if (r.state === "sent" || r.state === "intally") return;
    // never overwrite a person's choice, whatever runs the rules: "Apply to this statement", a rule made, changed,
    // paused or moved (review of 01-Oct-2026: opts.force used to re-apply over lines set by hand)
    if (r.userSet) return;
    const rule = matchRule(r, co, acc);
    if (!rule) return;
    applyRule(rule, r, co, acc);
    hit++;
  });
  if (hit){ countRuleUse(rows || b.rows); saveBank({rows: true}); }
  return hit;
}

// 26-Oct-2026 (ITSEasy, "Mob alrt Chg Sep-25+GST" posted as a Contra to and from ICICI Bank A/c): a line's ledger is
// never its own bank account's Tally ledger (it nets to nothing in Tally); not suggested, learnt, set or posted
const OWN_BANK = "This is the bank account itself \u2014 choose the expense or party ledger";
function bankOwnLedger(r){
  const b = B(); if (!b) return "";
  const st = (b.stmts || []).find(s => s.id === String((r && r.id) || "").split("-")[0]) || curStmt(), co = CO(b.cid);
  const acc = st ? accountFor(st) : null;
  return acc ? String(((typeof choiceGet === "function" && acc.id && choiceGet(co, "bank:" + acc.id)) || {}).value || acc.ledger || "").trim() : "";
}
function isOwnBank(r, l){ const o = bankOwnLedger(r); return !!o && !!l && ledNm(l).toLowerCase() === ledNm(o).toLowerCase(); }
function dropOwnBank(r){ r.ledger = ""; r.userSet = false; r.state = "attention"; r.why = [OWN_BANK + "."]; r.source = ""; r.level = "none"; r.srcLabel = ""; r.vtype = r.debit ? "Payment" : "Receipt"; }
// go (next-fix-bank-open): suggested in parts, a task each, while go() says the page still shows these lines: resolves
// true once all are, false when it stopped (the page moved, or all of b.rows were suggested again meanwhile). A line a
// person or another step decided meanwhile is left as it is
function suggestAll(rows, onlyOpen, go){
  const b = B(), co = CO(b.cid), n = rows === b.rows ? b.sugN = (b.sugN || 0) + 1 : 0;
  const known = knownLedgers(), ledgerList = Array.from(known.values()).filter(l => !l.pending);
  const ledgerExact = new Map();
  ledgerList.forEach(l => { const k = normName(l.name).replace(/ /g, ""); if (k && !ledgerExact.has(k)) ledgerExact.set(k, l); });
  const ruleMap = new Map();
  b.rules.forEach(r => ruleMap.set(r.key + "|" + r.dir, r));
  const acIndex = new Map();
  ledgerList.forEach(l => { const n = String(l.acNo || "").replace(/\D/g, "").replace(/^0+/, ""); if (n.length >= 8 && !BANK_GROUPS.test(l.group || "")) acIndex.set(n, l); });
  const partyCompact = ledgerList.filter(l => !BANK_GROUPS.test(l.group || "") && !/duties|taxes|capital|reserves|provisions|suspense/i.test(l.group || "")).map(l => ({l, c: normName(l.name).replace(/ /g, "")})).filter(x => x.c.length >= 4);
  // the lines suggested again; a bill or invoice any other line holds (here or in another statement) is not offered again
  // (bank audit BANK-01: Clear all decisions put 345 posted lines back to Ready) a line in Tally or on its way is never redone
  const pick = r => !(bankAside(r) || bankPostLocked(r) || (onlyOpen && !["attention", "suggested"].includes(r.state)) || (r.userSet && exactLedger(r.ledger) && !isOwnBank(r, r.ledger)));
  const redo = new Set(rows.filter(pick)), cl = bankClaims(b, rows, redo);
  const ctx = {co, hasList: hasLedgerList() || b.newLed.length > 0, rules: b.rules, ruleMap, bills: openBills(b.cid), taken: cl.t, known, ledgerExact, simCache: new Map(), acIndex, partyCompact, salesInvs: openSalesInvoices(), takenSales: cl.s, takenPay: cl.p};
  const stNow = curStmt();
  const accNow = stNow ? (co.bankAccounts || []).find(a => a.id === stNow.acctId) : null;
  // (in parts) each line as it was at the start: one a person or another step changed meanwhile is left as it is, and a
  // bill or invoice it holds now is not offered to another line
  const stamp = r => [r.state, r.ledger, !!r.userSet, r.billId || "", r.salesIds || "", r.sal ? r.sal.keys : ""].join("|"), was = go && new Map(rows.map(r => [r, stamp(r)]));
  const moved = () => was.forEach((v, r) => { if (stamp(r) === v) return; redo.delete(r); was.set(r, stamp(r)); const l = bankLinks([r]); l.b.forEach(x => ctx.taken.add(x)); l.s.forEach(x => ctx.takenSales.add(x)); l.p.forEach(x => ctx.takenPay.add(x)); });
  // a line a person said is not the Tally entry it was matched to is never made ready but by a person
  const nt = r => { if (r.notTally && !r.userSet && r.state === "ready" && !bankPostLocked(r)) r.state = "suggested"; };
  const one = r => {
    if (!redo.has(r) || (go && !pick(r))) return;
    sug(r); nt(r);
    if (was) was.set(r, stamp(r));
  };
  const sug = r => {
    if (bankPostLocked(r)) return;                 // (BANK-01: whoever calls, a posted line keeps its state and receipt)
    const rule = matchRule(r, co, accNow);          // a written rule beats every guess
    if (rule){ applyRule(rule, r, co, accNow); if (isOwnBank(r, r.ledger)) dropOwnBank(r); return; }
    const wasRule = r.ruleId;
    r.ruleId = null; r.ruleNarr = "";
    const s = suggestRow(r, ctx);
    // a split is of its ledger's line, and of the rule that made it; a bill or invoice matched is posted whole to the party
    // (re-review of the bank audit: a deleted rule's split kept with a bill's TDS at payment did not add up)
    if (s.ledger !== r.ledger || wasRule || s.billId || num(s.tdsAtPay) > 0 || (s.salesIds || []).length || s.sal) r.splits = [];
    r.userSet = false;
    r.ledger = s.ledger; r.why = s.why; r.source = s.source; r.level = s.level; r.srcLabel = s.label || "";
    r.billId = s.billId || null; r.billRef = s.billRef || ""; r.tdsAtPay = s.tdsAtPay || 0; r.tdsLedger = s.tdsLedger || ""; r.salesIds = s.salesIds || null; r.sal = s.sal || null;
    r.vtype = s.ledger ? vtypeFor(r, s.ledger) : (r.debit ? "Payment" : "Receipt");
    r.state = s.level === "auto" && co.bankAuto !== false ? "ready" : s.level === "none" ? "attention" : "suggested";
    if (isOwnBank(r, r.ledger)) dropOwnBank(r);
  };
  const end = () => {
    rows.forEach(nt);
    countRuleUse(rows);
    return true;
  };
  // (the salary match's own file and the client's books: src/js/22-bank-salary.js, app/src/lib/bankGuards.js bankSalaryWant)
  const sw = typeof bankSalaryWant === "function" && bankSalaryWant(!!go);
  if (!go){ rows.forEach(one); end(); return; }
  return (async () => {
    if (sw){ await Promise.race([sw, new Promise(r => setTimeout(r, 3000))]); if (!go()) return false; }
    for (let i = 0, t = 0; i < rows.length; i++){
      if (Date.now() - t > 30){ await upTurn(); if (!go() || (n && b.sugN !== n)) return false; moved(); t = Date.now(); }
      one(rows[i]);
    }
    return end();
  })();
}
// next-fix-bank-open: a statement opened (openStatement) is drawn first, its undecided lines suggested after, in parts
// (suggestAll's go), the Bank page drawn again as they come (a second apart) and once all are, each a task of its own
// (another page is not); until then b.sugRun (no new ledger offered meanwhile, "Suggesting ledgers…" said:
// app/src/screens/Bank.jsx). The filter it was opened with follows the lines as before, unless it was changed meanwhile
// save (FINCOM-APP-STAGING-G): the lines suggested again once what they lacked came (bankSuggestAgain): saved when all
// are, the filter left as it is
async function bankSuggestSoft(b, sid, save){
  // (run.p: done, or stopped; a posting of this statement waits for it: src/js/24 postBankRun)
  const rows = b.rows, f = b.filter, run = b.sugRun = {};
  let t = Date.now(), fin;
  run.p = new Promise(ok => { fin = ok; });
  const on = () => B() === b && b.cur === sid && b.rows === rows && b.sugRun === run, draw = () => S.view === "company" && S.tab === "bank" && render();
  const go = () => { if (!on()) return false; if (Date.now() - t > 1000){ t = Date.now(); setTimeout(draw, 0); } return true; };
  try {
  await upTurn();
  let ok = on() && await suggestAll(rows, true, go);
  // then the new ledger the page offers each line left with none (NewLed.guess, src/js/96: a look through the ledgers
  // for one like it), worked out in parts too before it is drawn
  for (let i = 0, t1 = Date.now(); ok && i < rows.length; i++){
    if (Date.now() - t1 > 30){ await upTurn(); ok = go(); t1 = Date.now(); }
    if (ok && rows[i].state === "attention" && typeof NewLed === "object") NewLed.guess(rows[i]);
  }
  const here = on();
  if (b.sugRun === run) b.sugRun = null;
  if (!ok || !here) return;
  // (the lines are saved when what they hold changed: the bills, invoices and salary months another statement must not
  // take again, st.links; an opened statement's suggestions were otherwise kept only on the page)
  const st = b.stmts.find(s => s.id === sid);
  if (save || !st || JSON.stringify(bankLinks(rows)) !== JSON.stringify(st.links || {})) saveBank({rows: true});
  if (!save && b.filter === f) b.filter = rows.some(r => r.state === "attention" || r.state === "suggested") ? "review" : "ready";
  } finally { if (b.sugRun === run) b.sugRun = null; fin(); }
  await upTurn(); draw();
}
// FINCOM-APP-STAGING-G (15-Dec-2026, "stall" 6 s on the Bank page): the client's books (their ledgers, the salary sheets)
// or the salary match's file came after the statement was opened, and its lines were suggested again in one task, the
// whole statement, then saved (ledgersChanged, src/js/24; bankSalWant, src/js/22-bank-salary.js). A statement of more
// than a few lines is suggested again in parts (bankSuggestSoft), and saved once all are
function bankSuggestAgain(b){
  // (not while a statement is being read or another opened: b.rowsOf, saveBank's; a page made without it is as before)
  if (b.rowsOf === null || (b.rowsOf !== undefined && b.rowsOf !== b.cur)) return;
  if (b.rows.length > 200 && b.cur && b.rowsOf === b.cur) bankSuggestSoft(b, b.cur, 1);
  else { suggestAll(b.rows, true); saveBank({rows: true}); }
}
/* ---------- upload ---------- */
function isBankFile(f){ return /\.(xlsx|xls|xlsm|csv|txt|pdf|jpe?g|png|webp|heic)$/i.test(f.name) || /^image\//.test(f.type); }
// -> what happened to each file, for a caller not on the Bank page (the assistant, the inbox: bankUploadWords, src/js/96)
// FINCOM-APP-STAGING-1J (12-Dec-2026): a statement just read is drawn in parts, its first lines at once and the rest of
// what the list shows a few at a time, a frame apart (one drawing of its first 100 lines, with the page around them, held
// a slow computer for a second): b.limit, as Show more does, set before the statement is first drawn (bankDrawSoft), grown
// once it has been (bankDrawSoft(b, "go")); given back as it was when the upload breaks before (bankDrawSoft(b, "undo"))
// or the page moves to another statement or client meanwhile. Show more while it grows (bankMoreBy) adds to what it grows
// to, so a scroll never draws 200 lines in one go then
const BANK_SOFT = [5, 25];
// the page's turn: the next task (none in a hidden tab, where the browser would hold it for up to a second)
const upTurn = () => typeof document === "object" && document.visibilityState === "hidden" ? Promise.resolve() : new Promise(ok => setTimeout(ok, 0));
function bankDrawSoft(b, how){
  if (!how){ const want = b.limit || 100; if (want > BANK_SOFT[0]){ b.limit = BANK_SOFT[0]; b.soft = {want, at: b.limit, cur: b.cur}; } return; }
  const s = b.soft; b.soft = null;
  if (!s) return;
  // (the list as it was: only where it is still the soft draw's)
  const undo = () => { s.on = false; [b, B()].forEach(x => { if (x && x.cid === b.cid && x.limit === s.at){ x.limit = s.want; if (x.softRun === s) x.softRun = null; } }); };
  if (how === "undo"){ undo(); return; }
  s.on = true; b.softRun = s;
  const next = () => { let d = 0; const on = () => { if (!d){ d = 1; setTimeout(grow, 0); } }; try { requestAnimationFrame(on); } catch (e){} setTimeout(on, 100); };
  const grow = () => {
    const c = B();       // (this client's page, or the same page read again from the cloud meanwhile)
    if (!c || c.cid !== b.cid || c.cur !== s.cur || c.limit !== s.at){ undo(); return; }
    s.at = c.limit = Math.min(s.want, s.at + (s.step || BANK_SOFT[1])); c.softRun = s;
    render(); if (s.at < s.want) next(); else { s.on = false; c.softRun = null; }
  };
  next();
}
// Show more (its button, or the end of the list scrolled into view): n lines more; while a statement just read is drawn in
// parts, n more for it to grow to, a part a frame
function bankMoreBy(n){
  const b = B(); if (!b) return;
  const s = b.softRun;
  if (s && s.on && b.limit === s.at){ s.want += n; return; }
  b.limit += n; render();
}
async function uploadStatements(files, force, opts){
  // (left: the files chosen with these that are no kind of file read as a statement, for their cards only: src/js/23, 27)
  const left = uploadStatements.left || []; uploadStatements.left = null;
  const b = B(); if (!b) return [];
  const res = [];
  // (review 5) the statement-to-account decisions (src/js/96-bank-decide.js) here before any statement is tied
  if (typeof bankSameBank !== "function" && window.loadPart) { try { await window.loadPart("bankdecide", true); } catch (e){} }
  if (typeof bankSameBank !== "function"){ toast("FinCom could not load a part of the page. Check the internet connection and upload the statement again."); return res; }
  // one at a time per client: a second file dropped while one is read would add its lines twice (audit of 22-Nov-2026)
  // (by client, not by page: the client's page opened again while a file is read is a new page, not busy)
  const on = uploadStatements.on || (uploadStatements.on = new Set());
  if (b.busy || on.has(b.cid)){ toast("Wait: " + (b.busy || "a statement is being read.") + " Then upload " + (files.length === 1 ? files[0].name : "these files") + " again."); return; }
  b.busy = "Reading\u2026"; on.add(b.cid);
  // (the one progress panel, from now: app/src/lib/upProgress.js)
  if (typeof upStep == "function" && files[0]) upStep("file", files[0].name, files.length, 1);
  try {
  // every file ends with one plain answer that stays (src/js/96-bank-upload-say.js, loaded with BankOverlap)
  if (typeof bankOv === "function") await bankOv().catch(() => {}); if (typeof bankSayStart === "function") bankSayStart(b, files, force, left);
  const co = CO(b.cid);
  // statements this browser lost come back first (bankHeal), so a file already here is opened, never read again
  if (await bankHeal(b.cid, b.stmts, b.keys).catch(() => false)){ const [s1, k1] = await Promise.all([BankDB.get("stmts:" + b.cid), BankDB.get("keys:" + b.cid)]); b.stmts = s1 || b.stmts; b.keys = k1 || b.keys; }
  for (const file of files){
    b.lastFile = file;
    b.busy = "Reading " + file.name + "…"; if (typeof upStep == "function") upStep("file", file.name, files.length, files.indexOf(file) + 1); render();
    try { try {
      const pre = typeof bankSayPre === "function" && bankSayPre(b, file); if (pre) throw pre;
      const hash = await fileHash(file);
      // the file already here: on this page, else in the firm account (bankUpFresh), asked before it is read and again
      // after (a read can wait on a question, and another computer's upload come meanwhile: next-fix-dup-stmt-1229)
      // (review) never the page taken back to this client from another opened meanwhile (B() !== b): said only
      const held = async () => { let h = b.stmts.find(s => s.hash === hash); if (!h){ await bankUpFresh(b).catch(() => {}); h = b.stmts.find(s => s.hash === hash); }
        const away = !h && ((bankCloudFresh.away || {})[b.cid] || []).find(x => x.hash === hash);
        if (away){ b.busy = ""; toast("This statement is already in FinCom" + (away.at ? " (uploaded " + fmtDate(away.at.slice(0, 10)) + ")" : "") + ", under " + co.name + ". Its lines are still coming from the firm account: open the Bank page again in a minute."); return away; }
        if (h){ b.busy = ""; if (!(typeof bankSayHeld === "function" && bankSayHeld(b, file, h.id))){ if (B() === b) await bankOpenHeld(b.cid, h.id); else toast("This statement is already in FinCom" + (h.uploadedAt ? " (uploaded " + fmtDate(h.uploadedAt.slice(0, 10)) + ")" : "") + ", under " + co.name + "."); } } return h; };
      if (await held()) continue;
      const parsed = await readStatement(file, msg => { b.busy = file.name + ": " + msg; if (typeof upStep == "function") upStep("say", msg); render(); }, force, {claudeLast: !!(opts && opts.byHand), hash, ask: 1, layout: opts && opts.layout});
      if (!parsed.rows.length) throw {code: "bank_no_rows", diag: parsed.diag};
      if (await held()) continue;
      if (typeof upStep == "function") await upStep("lines", parsed.rows.length);
      // a dated line whose amount could not be read is said, never dropped unseen (next-fix-audit-imports); and any printed
      // line with a date and an amount that no line read stands for (parsed.unreadLines: BankLayout.unreadLines)
      const unN = Math.max(parsed.rows.unread || 0, (parsed.unreadLines || []).length);
      if (unN) toast(unN + " dated line" + (unN > 1 ? "s" : "") + " of " + file.name + " could not be read" + (parsed.unreadLines && parsed.unreadLines[0] ? " (page " + parsed.unreadLines[0].page + ": \u201c" + parsed.unreadLines[0].text.slice(0, 60) + "\u201d" + (unN > 1 ? " and more" : "") + ")" : "") + ". Check them in the bank's copy.");
      const meta = parsed.meta;
      // the statement's own IFSC (labelled, or of the bank it names: statementMeta) that the list does not have: kept, marked
      // unverified on the account and the statement, never dropped (the list lags the RBI's: app/src/lib/ifsc.js)
      if (meta.ifsc && window.Ifsc && window.Ifsc.verdict && /^(branch|bank)$/.test(window.Ifsc.verdict(meta.ifsc))) meta.ifscUnverified = true;
      const chk = checkBalances(parsed.rows, meta);
      // which bank account of this client
      const last4 = meta.acct ? meta.acct.replace(/\D/g, "").slice(-4) : "";
      co.bankAccounts = co.bankAccounts || [];
      let acc = co.bankAccounts.find(a => bankAccIs(a, meta, last4));
      // review 19: a statement whose account number could not be read is the same account when it can only be that one
      // (the one account of this bank, or the client's only account): it was a new account, with no ledger, each time
      if (!acc && !last4){
        const short = String(meta.bank || "").split(" ")[0].toLowerCase(), same = co.bankAccounts.filter(a => short && String(a.bank || "").toLowerCase().startsWith(short));
        // (review 3, M1) never the only account of another bank
        acc = same.length === 1 ? same[0] : co.bankAccounts.length === 1 && (!short || bankSameBank(meta.bank, co.bankAccounts[0].bank)) ? co.bankAccounts[0] : null;
      }
      let newAcc = false;
      if (!acc && last4){
        const owners = Object.values(S.companies).filter(c => c.id !== co.id && (c.bankAccounts || []).some(a => bankAccIs(a, meta, last4)));
        if (owners.length === 1){
          await bankOv(); const moved = await fileStatementFor(owners[0], file, hash, parsed, chk, meta, last4);
          // (the charge refused: said on the file's card and on a card for each file after it, none of them read)
          if (moved === null){ if (typeof bankSayStop === "function") bankSayStop(b, file, files, res); b.busy = ""; render(); return res; }
          // (already under that client, opened there by fileStatementFor: said so on the card)
          if (moved === false && typeof bankSayHeldThere === "function") bankSayHeldThere(b, file, owners[0]);
          if (moved){ const m = {cid: owners[0].id, name: owners[0].name, file: file.name, last4}; if (!(typeof bankSayMoved === "function" && bankSayMoved(b, file, m))) b.moved = m; }
          continue;
        }
      }
      if (!acc){
        acc = {id: uid("ba"), bank: meta.bank || "Bank", last4, acct: meta.acct || "", ifsc: meta.ifsc || "", ledger: ""};
        if (meta.ifscUnverified) acc.ifscUnverified = true;
        co.bankAccounts.push(acc); newAcc = true;
        // a hint only, never used for posting nor preselected (src/js/60 bankLedgerDecide: the one a press would suggest)
        const g = bankLedgerDecide(co, acc, null, Ledgers.list(co.id) || b.ledgers.list || []), guess = g.kind === "auto" ? g.pre : g.suggest;
        if (guess) choiceGuess(co, "bank:" + acc.id, guess, "its name in Tally fits the statement");
        Store.saveCompany(co);
      }
      const other = Object.values(S.companies).find(c => c.id !== co.id && (c.bankAccounts || []).some(a => bankAccIs(a, meta, last4)));
      // the lines not yet here, near-repeats held or marked, the statement's own dates and figures (src/js/96 BankOverlap)
      const sid = uid("st"), x = await bankTake(parsed, acc, b, sid, co.name, chk, file, hash), {rows, st} = x;
      // every line is already here, in a statement here: that statement is opened, nothing is charged or added
      if (!rows.length && x.top){ b.busy = ""; if (!(typeof bankSayHeld === "function" && bankSayHeld(b, file, x.top))) await bankOpenHeld(b.cid, x.top); continue; }
      // a line held aside as a repeat is not charged (review of 08-Nov-2026), nor one already uploaded (audit of 22-Nov-2026)
      const paid = x.rows.length - x.held;
      if (paid > 0 && !(await charge("bank", paid, file.name, paid + " statement lines"))){ if (typeof bankSayStop === "function") bankSayStop(b, file, files, res); if (newAcc){ co.bankAccounts = co.bankAccounts.filter(a => a !== acc); Store.saveCompany(co); } b.busy = ""; render(); return res; }
      st.otherClient = other ? other.name : "";
      if (typeof upStep == "function") await upStep("match");
      if (typeof bankSalaryWant === "function") await Promise.race([bankSalaryWant(1), new Promise(r => setTimeout(r, 3000))]);
      // another client (or this one afresh) opened while the file was read: the statement is kept under its own client,
      // written there, never on the page open now (audit of 22-Nov-2026), and suggested when its page is opened
      if (B() !== b){ const here = await bankFileAway(b.cid, st, rows, x.nk, file) === "open"; if (!(typeof bankSayOk === "function" && bankSayOk(b, file, st, x, newAcc, parsed))) toast(file.name + (here ? " was added: choose it in the list of statements to see its lines." : " was kept under " + co.name + ": open that client to see it.")); if (here) render(); continue; }
      Object.assign(b.keys, x.nk);
      b.stmts.push(st);
      bankFlush(); b.cur = b.rowsOf = sid; b.rows = rows; b.sel.clear(); b.sticky.clear(); b.undo = null;
      bankDrawSoft(b);
      // (FINCOM-APP-STAGING-G) a big statement suggested in parts, a task each
      // (b.sugRun meanwhile, as an opened statement's: "Suggesting ledgers…", no new ledger offered, a posting waits for it)
      if (rows.length > 200){
        b.filter = "review";
        const run = b.sugRun = {}; let fin; run.p = new Promise(ok => { fin = ok; });
        try { await suggestAll(rows, false, () => B() === b && b.rows === rows && b.sugRun === run); }
        finally { if (b.sugRun === run) b.sugRun = null; fin(); }
      } else suggestAll(rows);
      matchTallyBook(acc, rows);
      st.counts = countStates(rows); st.links = bankLinks(rows);
      S.files["st:" + sid] = file; FileStore.put(b.cid, "st:" + sid, file); CloudDocs.add(b.cid, "st:" + sid, file, "stmt");
      unsentMark("bank", b.cid + ":" + sid); unsentMark("bank", b.cid);   // (another page may be open by now: src/js/27)
      await BankDB.set("stmt:" + b.cid + ":" + sid, rows);
      // written under this client, whichever page is open now
      if (B() === b) saveBank({stmts: true, keys: true}); else await Promise.all([BankDB.set("stmts:" + b.cid, b.stmts), BankDB.set("keys:" + b.cid, b.keys)]);
      b.filter = "review";
      // (the statement drawn in a task of its own: FINCOM-APP-STAGING-1J)
      await upTurn();
      if (!(typeof bankSayOk === "function" && bankSayOk(b, file, st, x, newAcc, parsed))) toast(file.name + ": " + (parsed.claudeLast ? "No other reader could read it, so Claude read it. " : "") + x.say + (newAcc ? (acc.ledger ? " Confirm the Tally ledger for this bank account." : " Choose the Tally ledger for this bank account.") : ""));
      bankDrawSoft(b, "go");
    } catch (err){
      bankDrawSoft(b, "undo");
      b.lastFail = {file: file.name, report: bankReport(Object.assign({diag: {file: file.name, size: file.size}}, err)), msg: bankErr(err), at: new Date().toISOString(), head: err && err.diag && err.diag.head};
      if (!(typeof bankSayErr === "function" && bankSayErr(b, file, err))) toast(file.name + ": " + bankErr(err));
    }
    // every file ends with its answer (a card even for a path that only toasted) and its result for the caller
    } finally { res.push(typeof bankSayFileEnd === "function" ? bankSayFileEnd(b, file) : {file: file.name, status: ""}); }
  }
  } finally {
    // (drawn again in a task of its own, not in the one that drew the statement just read: FINCOM-APP-STAGING-1J; still
    // busy until then, so that no second upload starts in between)
    await upTurn();
    on.delete(b.cid); if (typeof bankSayEnd === "function") bankSayEnd(b); if (typeof upStep == "function") upStep("end");
  }
  b.busy = ""; render();
  if (B() === b && bridgeLive() && curStmt()) bankAutoSync(true);
  return res;
}
// next-fix-dup-stmt-1229: the statements and row keys of this client that the firm account (bankCloudFresh, src/js/20) or
// this browser's store (a sync while the file was read) holds and this page has not, laid onto it; nothing taken away, a
// statement deleted here (its delete not sent yet) never brought back. A key is taken over one naming no statement here
async function bankUpFresh(b){
  await bankCloudFresh(b.cid, b.stmts).catch(() => false);
  const [s1, k1] = await Promise.all([BankDB.get("stmts:" + b.cid), BankDB.get("keys:" + b.cid)]), dels = typeof Cloud === "object" ? Cloud.dels() : {};
  const live = id => b.stmts.some(x => x.id === id);
  (s1 || []).forEach(s => { if (s && s.id && !live(s.id) && !(("bank_stmt|" + b.cid + "|" + b.cid + ":" + s.id) in dels)) b.stmts.push(s); });
  Object.entries(k1 || {}).forEach(([k, s]) => { if (live(s) && !live(b.keys[k])) b.keys[k] = s; });
}
// The lines of a statement not yet here. A line counts as here only when the statement holding it is here: a fingerprint
// left by a statement this browser lost no longer hides the line (26-Oct-2026). top: the statement holding most of the rest.
// Two same lines of one file are both kept: the second and later carry their count (next-bank-overlap), so each is matched
// once against an earlier statement's. Every line gets its fingerprint (r.fp); a line added also its id.
function bankNewRows(list, acc, keys, stmts, sid, name){
  const live = new Set(stmts.map(s => s.id)), nk = {}, by = {}, rows = [], o = {};
  let dupRows = 0;
  list.forEach((r, i) => {
    const f = [acc.id, r.date, r.debit, r.credit, r.balance === null ? "" : r.balance, normName(r.narr).slice(0, 30)].join("|"), k = o[f] = (o[f] || 0) + 1, fp = r.fp = k > 1 ? f + "|" + k : f, was = keys[fp];
    if (live.has(was)){ dupRows++; by[was] = (by[was] || 0) + 1; return; }
    nk[fp] = sid;
    rows.push(Object.assign(r, {id: sid + "-" + i, dec: decodeNarr(r.narr, name), state: "attention", ledger: "", userSet: false}));
    if (r.repaired) r.fixedDir = false;
  });
  return {rows, dupRows, nk, top: Object.keys(by).sort((x, y) => by[y] - by[x])[0]};
}
async function bankOv(){ return window.BankOverlap || (await loadBankOverlap()).BankOverlap; }
async function bankTake(...a){ return (await bankOv()).take(...a); }
// fileStatementFor: src/js/96-bank-overlap.js (loaded with BankOverlap: bankOv)
function bankErr(err){
  const code = (err && err.code) || "";
  // Claude (src/js/96-bank-overlap.js): what it read, what was charged, why nothing was kept, plainly
  const cw = typeof bankClaudeWords === "function" ? bankClaudeWords(err || {}, (err && err.diag) || {}) : "";
  if (cw) return cw;
  return ({
    xlsx_missing: "the Excel reader did not load. Reload the app.",
    bank_no_header: "could not find the column headings (Date, Narration, Withdrawal/Deposit, Balance). Download the statement from net banking as Excel or CSV.",
    bank_no_rows: "no transactions found in this file.",
    bank_scanned: "this is a scanned PDF and the OCR could not read its table.",
    bank_unreadable: "no reader could find transactions with dates, amounts and balances. See \u201cWhy this file was not read\u201d on the Bank screen and send me that report.",
    bank_type: "this kind of file is not supported. Use Excel, CSV, PDF or a photo.",
    ocr_not_working: "the built-in OCR is not working in this browser (see Settings > Self-test).",
    ocr_no_positions: "this OCR engine cannot give word positions.",
    pdf_unavailable: "the PDF reader did not load. Reload the app.",
    pdf_password: "this PDF is password-protected. Open it once, save a copy without the password (Print > Save as PDF), and upload that.",
    pdf_broken: "this PDF could not be opened."
  })[code] || ("could not read the file" + (err && err.message ? " (" + err.message + ")" : "") + ".");
}
/* ---------- Tally: ledger list and bank book ---------- */
async function importLedgerList(file){
  // next-size-room: the reading (ledgerListRead) in src/js/22-rare-parts.js, loaded first
  try { await needRare(); } catch (e){ toast(rareSay(e, "choose the file again")); return; }
  return ledgerListRead(file);
}
async function importTallyBook(file){
  // next-size-room: the reading (tallyBookRead) in src/js/22-rare-parts.js, loaded first
  try { await needRare(); } catch (e){ toast(rareSay(e, "choose the file again")); return; }
  return tallyBookRead(file);
}
// a Tally entry of the bank book, as a line remembers it (its GUID, else date, voucher and amounts)
// a Tally entry's keys: its GUID (a read through the bridge) and date|voucher|amounts (a file has no GUID)
function bankTallyKeys(t){ const k = [t.date, t.vt, t.vn, r2(num(t.debit)), r2(num(t.credit))].join("|"); return t.guid ? [String(t.guid), k] : [k]; }
function bankTallyKey(t){ return bankTallyKeys(t)[0]; }
function bankNotHit(r, t){ return !!(r.notTally && bankTallyKeys(t).some(k => r.notTally.includes(k))); }
const BOOK_IDX = new WeakMap();
function bankBookEntry(r){
  const b = B(), book = (b.books[(curStmt() || {}).acctId] || {}).entries || [];
  if (!r.tallyKey) return book[r.tallyIdx];
  let m = BOOK_IDX.get(book); if (!m){ m = new Map(); book.forEach(x => { const k = bankTallyKey(x); if (!m.has(k)) m.set(k, x); }); BOOK_IDX.set(book, m); }
  return m.get(r.tallyKey);
}
// FinCom's own posting ("I checked — it is not in Tally" is its way back): its tag a time or "unconfirmed:", matched by
// FinCom's tag, or the entry carries the line's TDSDesk tag ("tally:" alone is a line found in Tally)
function bankOwnPost(r){
  const b = B(), fp = fpHash(r.fp || r.id), tag = b && b.postedTags ? b.postedTags[fp] : undefined, t = bankBookEntry(r);
  return (tag != null && !/^tally:/.test(String(tag))) || r.tallyHow === "posted by FinCom earlier" || !!(t && String(t.narr || "").toUpperCase().includes("TDSDESK:" + fp.toUpperCase()));
}
// matchTallyBook's look-ups over a ledger's entries: by FinCom's tag (every start of the up to 7 characters after each
// "TDSDESK:" in a narration, as includes() could find a line's tag there; fpHash gives at most 7) and by amount in paise
// (a line's amount within 0.01: the next buckets too), each list in the entries' order; and each narration as compared
function matchBookIdx(E, refOf){
  const tag = new Map(), amt = [new Map(), new Map()], narrU = [], inst = [], narr = [];
  const put = (m, k, i) => { const l = m.get(k); if (!l) m.set(k, [i]); else if (l[l.length - 1] !== i) l.push(i); };
  E.forEach((t, i) => {
    const u = narrU[i] = String(t.narr).toUpperCase();
    for (let p = u.indexOf("TDSDESK:"); p >= 0; p = u.indexOf("TDSDESK:", p + 1)) for (let n = 1; n <= 7 && p + 8 + n <= u.length; n++) put(tag, u.substr(p + 8, n), i);
    put(amt[0], Math.round(t.debit * 100), i); put(amt[1], Math.round(t.credit * 100), i);   // (as the test's own t.debit - amt reads them)
    inst[i] = refOf(t.inst); narr[i] = refOf(t.narr);
  });
  // an amount not a number (never within 0.01 of a line's): every entry, as before
  const all = E.map((t, i) => i);
  const near = (out, a) => { if (!Number.isFinite(Number(a))) return all; const m = amt[out ? 1 : 0], c = Math.round(a * 100), o = [];
    for (let k = c - 2; k <= c + 2; k++) (m.get(k) || []).forEach(i => o.push(i));
    return o.sort((x, y) => x - y); };
  return {tag, near, narrU, inst, narr};
}
// In Tally's bank ledger, a debit is money in and a credit is money out.
function matchTallyBook(acc, rows, force){
  const b = B();
  let learnedFromTally = false;
  const book = acc && b.books[acc.id];
  if (!book) return 0;
  const used = new Set(), was = new Map(), now = new Date().toISOString();
  rows.forEach(r => { if (r.state === "intally") was.set(r.id, r.tallyKey); });
  if (force){
    // a fresh copy of the Tally ledger: match everything again (an entry deleted in Tally becomes open again)
    rows.forEach(r => { if (r.state === "intally"){ r.state = r.prevState && r.prevState !== "intally" ? r.prevState : (r.ledger ? "ready" : "attention"); delete r.tallyIdx; delete r.tallyKey; delete r.tallyHow; delete r.tallyRef; } });
  } else rows.forEach(r => { if (r.state === "intally" && r.tallyIdx !== undefined) used.add(r.tallyIdx); });
  const refOf = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+/, "");
  const days = (a1, b1) => Math.abs((new Date(a1) - new Date(b1)) / 864e5);
  let n = 0;
  // an entry a person said is not this line's (Not this Tally entry) is never matched to it again
  const no = bankNotHit;
  rows.forEach(r => { const s = b.postedTags && b.postedTags["nt:" + fpHash(r.fp || r.id)]; if (s && !r.notTally) r.notTally = s.split("\n"); });
  const take = (r, i, how) => {
    used.add(i); n++;
    const t = book.entries[i];
    r.prevState = r.state; r.state = "intally"; r.tallyIdx = i; r.tallyKey = bankTallyKey(t); r.tallyHow = how;
    // when FinCom found it (Bank lists it 24 hours from then); matched again to the same entry, the first time is kept
    if (!r.matchedAt || was.get(r.id) !== r.tallyKey) r.matchedAt = now;
    r.tallyRef = [t.vt, t.vn, t.party].filter(Boolean).join(" \u00b7 ");
    if (t.party && !/as per details|^\(|^opening|^closing/i.test(t.party) && b.hist){ b.hist.rows[r.fp] = histEntry(r, t.party, "tally"); b.histVer++; learnedFromTally = true; }
  };
  const open = () => rows.filter(r => r.state !== "intally" && r.state !== "sent" && !bankAside(r));
  // (FINCOM-APP-STAGING-M, -G: each line went through every entry of the ledger, upper-casing and stripping each narration
  // again: 3,000 lines x 6,000 entries was 2.2 s in one task, after the copy's read) the entries looked at by a line are
  // found by index, in the same order, with the same test: the same entry taken for every line as before
  const E = book.entries, IX = matchBookIdx(E, refOf);
  // 1. posted by FinCom before (tag in the narration)
  open().forEach(r => {
    const tag = "TDSDESK:" + fpHash(r.fp || r.id).toUpperCase();
    const i = (IX.tag.get(tag.slice(8)) || []).find(k => !used.has(k) && !no(r, E[k]) && IX.narrU[k].includes(tag));
    if (i !== undefined) take(r, i, "posted by FinCom earlier");
  });
  // 2. same UTR / cheque number and amount, within 45 days
  open().forEach(r => {
    const refs = [r.dec.utr, r.dec.chq, r.ref].map(refOf).filter(x => x.length >= 6);
    if (!refs.length) return;
    const amt = r.debit || r.credit, out = !!r.debit;
    const i = IX.near(out, amt).find(k => { const t = E[k]; return !used.has(k) && !no(r, t) && Math.abs((out ? t.credit : t.debit) - amt) <= 0.01 && days(t.date, r.date) <= 45 && refs.some(x => IX.inst[k].includes(x) || x.includes(IX.inst[k] || "#") || IX.narr[k].includes(x)); });
    if (i !== undefined) take(r, i, "same reference number");
  });
  // 3. same amount on a nearby date (cheques 15 days, others 3)
  open().forEach(r => {
    const amt = r.debit || r.credit, out = !!r.debit;
    const win = r.dec.mode === "CHQ" ? 15 : 3;
    let best = -1, bestGap = 1e9;
    IX.near(out, amt).forEach(i => { const t = E[i];
      if (used.has(i) || no(r, t)) return;
      if (Math.abs((out ? t.credit : t.debit) - amt) > 0.01) return;
      const gap = days(t.date, r.date);
      if (gap > win) return;
      const g = gap - (r.dec.name && nameSim(r.dec.name, t.party) > 0.6 ? 2 : 0);
      if (g < bestGap){ bestGap = g; best = i; }
    });
    if (best >= 0) take(r, best, "same amount and date");
  });
  if (learnedFromTally) saveBank({hist: true});
  return n;
}
/* ---------- row actions ---------- */
function sameParty(a, b){
  if (a.dec.key && a.dec.key === b.dec.key) return true;      // two lines without a key are not the same party
  const pa = partyKey(a.dec), pb = partyKey(b.dec);
  if (!pa || !pb) return false;
  if (pa === pb) return true;
  // banks cut long names short: "RAZORPAYPAYMENTS PVTLTD A" is the start of "RAZORPAY PAYMENTS PVT LTD AGGREGATOR..."
  const [short, long] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
  return short.length >= 17 && long.startsWith(short);
}
// a line in Tally is never taken back to an earlier state (Undo, bulk or a line's button): never posted twice
function bankInTally(r){ return !!r && (r.state === "sent" || r.state === "intally"); }
// (bank audit BANK-01/02) Tally's receipt on a line: the voucher Tally gave back (bankPosted); kept until bankClearPosting
function bankHasReceipt(r){ const t = r && r.tally; return !!t && !!(t.guid || t.masterId || t.vch != null || t.batchEnd != null); }
// a line in Tally, carrying Tally's receipt or a sentAt, or with a posting on its way: never suggested again. A posting this
// page knows ended (done, failed, cancelled) with no register record of the line no longer holds it (one not known: held)
function bankPostLocked(r){
  if (!r) return false;
  if (bankInTally(r) || r.sentAt || bankHasReceipt(r)) return true;
  if (!r.postJob) return false;
  const j = typeof CloudJobs === "object" ? (CloudJobs.list || []).find(x => x && x.id === r.postJob) : null;
  if (!j || !["done", "failed", "cancelled"].includes(j.status)) return true;
  const b = B(); return !!(b && typeof postRegOf === "function" && postRegOf(b.cid, r.id));
}
// the one way from Tally back to "ready": every posting field cleared alike
function bankClearPosting(r, state){
  // (polish 2) its Optional mark too: a line posted again is Optional only if that posting is (NotInTally.optional)
  Object.assign(r, {state: state || (r.ledger ? "ready" : "attention"), sentAt: "", matchedAt: "", postVerified: false, postByReply: false, tally: null, tallyRef: "", tallyHow: "", checking: false, postError: "", postedOptional: false}, postCleared(r.id));
  delete r.goneFromTally; delete r.checkKeep; delete r.goneCheck; delete r.tallyIdx; delete r.postJobNew; delete r.sentOptional;
  const b = B(); if (b) bankUntag(b, r);
}
// a line's posted tags taken off: its own, and the one by date, amounts and balance (bankTagBal, src/js/96-bank-decide.js)
function bankUntag(b, r){ const t = b.postedTags; if (t){ delete t[fpHash(r.fp || r.id)]; delete t["b:" + fpHash(String(r.fp).split("|").slice(0, 5).join("|"))]; } }
function rowSnapshot(r){ return {id: r.id, rep: r.rep ? Object.assign({}, r.rep) : r.rep, ledger: r.ledger, state: r.state, userSet: r.userSet, why: r.why, source: r.source, vtype: r.vtype, billId: r.billId, billRef: r.billRef, tdsAtPay: r.tdsAtPay, tdsLedger: r.tdsLedger, salesIds: r.salesIds || null, sal: r.sal || null, splits: r.splits ? r.splits.slice() : r.splits, decidedAt: r.decidedAt, decidedBy: r.decidedBy}; }
// Set a ledger on some rows; every other open row of the same party follows, and a rule is kept for next time
function setLedgerFor(rows, ledger, how){
  const b = B(), co = CO(b.cid);
  ledger = String(ledger || "").trim();
  rows = rows.filter(r => !isOwnBank(r, ledger));
  if (!ledger || !rows.length) return 0;
  const auto = co.bankAutoApply !== false;
  const touched = new Map();
  const put = (r, why) => {
    if (!touched.has(r.id)) touched.set(r.id, rowSnapshot(r));
    // another ledger: the line's bill, invoice, TDS at payment and split go; the same one (confirmed) keeps them
    if (r.ledger !== ledger) bankUnlink(r);
    r.ledger = ledger; r.userSet = true; r.source = "you"; r.why = why;
    r.vtype = vtypeFor(r, ledger); r.state = "ready";
    b.sticky.add(r.id);
  };
  rows.forEach(r => put(r, "set by you"));
  let others = 0;
  const ruleKeys = [];
  if (auto){
    const open = b.rows.filter(r => ["attention", "suggested", "ready"].includes(r.state) && !touched.has(r.id) && !(r.userSet && r.ledger && r.ledger !== ledger && r.state === "ready"));
    rows.forEach(src => {
      open.forEach(r => { if (!touched.has(r.id) && sameParty(src, r) && !isOwnBank(r, ledger)){ put(r, "same party as a row you set"); others++; } });
      [src.dec.key, partyKey(src.dec)].filter(Boolean).forEach(k => { if (!ruleKeys.includes(k)) ruleKeys.push(k); });
    });
    const oldRules = b.rules.filter(x => ruleKeys.includes(x.key));
    b.rules = b.rules.filter(x => !ruleKeys.includes(x.key));
    ruleKeys.forEach(k => b.rules.push({key: k, dir: "any", ledger, auto: true, label: rows[0].dec.name || rows[0].dec.upi || k, at: new Date().toISOString()}));
    b.undo = {what: how || "set", ledger, label: rows.length > 1 ? entries(rows.length) : (rows[0].dec.name || rows[0].dec.upi || "This entry"), n: touched.size, others, snaps: Array.from(touched.values()), ruleKeys, oldRules};
    saveBank({rows: true, rules: true});
  } else {
    b.undo = {what: how || "set", ledger, label: rows.length + " rows", n: touched.size, others: 0, snaps: Array.from(touched.values()), ruleKeys: [], oldRules: []};
    saveBank({rows: true});
  }
  const byId = new Map(b.rows.map(r => [r.id, r]));
  b.undo.histPrev = learnRows(Array.from(touched.keys()).map(id => byId.get(id)).filter(Boolean), "you");
  return touched.size;
}
function setRowLedger(row, ledger){
  if (row && row.ruleId && exactLedger(ledger) !== row.ledger) noteOverride(row);
  if (!String(ledger || "").trim()){
    const b = B();
    b.undo = {what: "clear", label: row.dec.name || "this row", n: 1, others: 0, snaps: [rowSnapshot(row)], ruleKeys: [], oldRules: []};
    row.ledger = ""; row.userSet = false; row.state = "attention"; row.why = ""; bankUnlink(row);
    return;
  }
  setLedgerFor([row], ledger);
}
function undoBank(){
  const b = B(); if (!b.undo) return;
  const byId = new Map(b.rows.map(r => [r.id, r]));
  // a line posted since (the bridge, the XML file, an automatic posting) keeps its posting
  let kept = 0;
  // (u.prev: a change made in the same press, a ledger typed then Confirm; undone after it)
  for (let u = b.undo; u; u = u.prev){
  (u.snaps || u.rows || []).forEach(sn => { const r = byId.get(sn.id); if (!r) return; if (bankInTally(r) && sn.state !== r.state){ kept++; return; } Object.assign(r, sn); if (r.sal && (typeof bankSalHeld !== "function" || bankSalHeld(r))) r.sal = null; });
  if (u.histPrev) restoreHist(u.histPrev);
  // (Confirm all suggestions) the lines kept in view as they were before it
  if (u.stickyPrev) b.sticky = new Set(u.stickyPrev);
  // and the lines that were ticked
  if (u.selPrev) u.selPrev.forEach(id => { if (byId.has(id)) b.sel.add(id); });
  if (u.restoreAllRules) b.rules = u.restoreAllRules;
  else if (u.ruleKeys && u.ruleKeys.length){ b.rules = b.rules.filter(x => !u.ruleKeys.includes(x.key)).concat(u.oldRules || []); }
  }
  b.undo = null;
  saveBank({rows: true, rules: true});
  if (kept) postPart(P => toast("Undone. " + P.keptWords(kept))); else toast("Undone.");
}
function forgetUndoRule(){
  const b = B(), u = b.undo; if (!u) return;
  b.rules = b.rules.filter(x => !u.ruleKeys.includes(x.key)).concat(u.oldRules || []);
  u.ruleKeys = []; u.forgot = true;
  saveBank({rules: true});
}
// Multiple selection
// (a ticked line now older than 24 hours, off the page: untick it, so nothing hidden is acted on)
function bankSelected(){ const b = B(); return b.rows.filter(r => b.sel.has(r.id) && (!bankOld(r) || !b.sel.delete(r.id))); }
function bulkAction(kind, ledger){
  const b = B(), rows = bankSelected();
  if (!rows.length) return;
  const snaps = rows.map(rowSnapshot);
  let n = 0, inT = 0, ign = 0, noL = 0, mdl = 0;
  if (kind === "ledger"){ n = setLedgerFor(rows.filter(r => !bankInTally(r)), ledger, "bulk"); }
  else {
    rows.forEach(r => {
      if (bankInTally(r)){ inT++; return; }
      // accepted, set aside or brought back by hand: a person's choice, which no rule changes afterwards
      // (Confirm as one line's: a Tally ledger, never an ignored line)
      if (kind === "accept"){ const l = exactLedger(r.ledger); if (r.state === "ignored"){ ign++; return; } if (r.source === "model" && !r.userSet){ mdl++; return; } if (!l){ noL++; return; } r.ledger = l; r.state = "ready"; r.userSet = true; n++; }
      if (kind === "ignore"){ if (r.state !== "ignored"){ r.prevState = r.state; r.state = "ignored"; r.userSet = true; n++; } }
      if (kind === "restore"){ if (r.state === "ignored"){ r.state = r.ledger ? "ready" : "attention"; r.userSet = true; n++; } }
      b.sticky.add(r.id);
    });
    // (Undo ticks the lines again)
    b.undo = {what: kind, label: entries(rows.length), n, others: 0, snaps, ruleKeys: [], oldRules: [], selPrev: [...b.sel]};
    if (kind === "accept") b.undo.histPrev = learnRows(rows.filter(r => r.state === "ready"), "accepted");
    if (kind === "ignore") b.undo.histPrev = unlearnRows(rows.filter(r => r.state === "ignored"));
    saveBank({rows: true});
  }
  const verb = {accept: "accepted", ignore: "ignored", restore: "restored", ledger: "set to " + ledger}[kind];
  const why = [inT && inT + " already in Tally", ign && ign + " ignored (restore them first)", noL && noL + " with no Tally ledger yet", mdl && mdl + " filled by FinCom (check each and press its \u2713)"].filter(Boolean);
  if (why.length) toast("Skipped " + why.join(", ") + ".");
  b.sel.clear();
  render();
}
// set the same ledger on every row now on screen (after a search)
async function applyToVisible(ledger){
  const b = B(), rows = bankVisibleRows().filter(r => r.state !== "sent" && r.state !== "intally");
  const exact = exactLedger(ledger);
  if (!exact){ toast("\u201c" + ledger + "\u201d is not a ledger in Tally. Choose one from the list, or create it."); return; }
  if (rows.some(r => isOwnBank(r, exact))){ toast(OWN_BANK + "."); return; }
  if (!rows.length){ toast("No entries are showing."); return; }
  // no question first (the owner's spec K9, round 2: confirmations only for what cannot be undone): Undo in the bar
  const before = rows.map(rowSnapshot);
  rows.forEach(r => { if (r.ledger !== exact) bankUnlink(r); r.ledger = exact; r.userSet = true; if (r.state === "attention" || r.state === "suggested") r.state = "ready"; });
  learnRows(rows, "set");
  b.undo = {what: "Set " + exact + " on " + rows.length + " entries", rows: before};
  saveBank({rows: true});
  toast(rows.length + " entries set to " + exact + ".");
  b.offerRule = {text: b.q.trim(), ledger: exact, n: rows.length, dir: rows.every(r => r.debit) ? "out" : rows.every(r => r.credit) ? "in" : "any"};
  render();
}
function bankColFilter(r){
  const f = B().f;
  if (!f) return true;
  const narr = String(r.narr || "").toLowerCase(), amt = num(r.debit || r.credit);
  if (f.narr){ const words = f.narr.toLowerCase().split(",").map(w => w.trim()).filter(Boolean); const hit = words.some(w => narr.includes(w)); if (f.narrNot ? hit : !hit) return false; }
  if (f.min !== "" && f.min != null && amt < num(f.min)) return false;
  if (f.max !== "" && f.max != null && amt > num(f.max)) return false;
  if ((f.wmin || f.wmax) && !num(r.debit)) return false;
  if (f.wmin && num(r.debit) < num(f.wmin)) return false;
  if (f.wmax && num(r.debit) > num(f.wmax)) return false;
  if ((f.dmin || f.dmax) && !num(r.credit)) return false;
  if (f.dmin && num(r.credit) < num(f.dmin)) return false;
  if (f.dmax && num(r.credit) > num(f.dmax)) return false;
  if (f.dir === "out" && !num(r.debit)) return false;
  if (f.dir === "in" && !num(r.credit)) return false;
  if (f.mode && (r.dec && r.dec.mode) !== f.mode) return false;
  if (f.modes && f.modes.length && !f.modes.includes(r.dec && r.dec.mode)) return false;
  if (f.leds && f.leds.length && !f.leds.includes(r.ledger)) return false;
  if (f.led === "none" && r.ledger) return false;
  if (f.led === "set" && !r.ledger) return false;
  if (f.ledText && !String(r.ledger || "").toLowerCase().includes(f.ledText.toLowerCase())) return false;
  return true;
}
function bankColFilterOn(){ const f = B().f; return !!(f && (f.narr || f.min || f.max || f.dir || f.mode || f.led || f.ledText || f.wmin || f.wmax || f.dmin || f.dmax || (f.modes && f.modes.length) || (f.leds && f.leds.length))); }
function inBankRange(r){ const b = B(); return (!b.from || r.date >= b.from) && (!b.to || r.date <= b.to) && bankColFilter(r); }
function bankRangeOn(){ const b = B(); return !!(b && (b.from || b.to || bankColFilterOn())); }
function bankRangeRows(){ const b = B(); return bankRangeOn() ? b.rows.filter(inBankRange) : b.rows; }
function bankVisibleRows(){
  const b = B();
  if (b.focus && b.focus.ids){ const only = new Set(b.focus.ids); return b.rows.filter(r => only.has(r.id)); }
  const q = b.q.trim().toLowerCase();
  const tab = bankTab(), states = tabStates(tab);
  return b.rows.filter(r => !bankAside(r) && inBankRange(r) && ((states ? bankTabOf(r) === tab : bankTabOf(r) !== "old") || b.sticky.has(r.id)) && !bankOld(r) && (!q || (r.narr + " " + r.ledger + " " + (r.debit || r.credit) + " " + (r.dec.name || "")).toLowerCase().includes(q)));
}
let bankLastClicked = null;
// the ticks and the bottom bar only (React alone redraws, not the old screens around it)
function bankLightRefresh(){ FinComReact.redraw(); }
async function askClaudeForLedgers(){
  const b = B();
  const todo = b.rows.filter(r => r.state === "attention").slice(0, 150);
  if (!todo.length){ toast("No rows need a ledger."); return; }
  if (!S.engine){ toast("Claude is not set up. Add a key in Settings."); return; }
  const names = Array.from(knownLedgers().values()).map(l => l.name).slice(0, 400);
  b.busy = "Asking Claude about " + todo.length + " rows…"; render();
  try {
    for (let i = 0; i < todo.length; i += 50){
      const batch = todo.slice(i, i + 50);
      // a long action shows how far it is (spec K7, round 2): "rows 51 to 100 of 150"
      if (todo.length > 50){ b.busy = "Asking Claude about rows " + (i + 1) + " to " + Math.min(todo.length, i + 50) + " of " + todo.length + "\u2026"; render(); }
      const prompt = "You help an Indian chartered accountant book bank statement lines in Tally.\n" +
        "Client: " + CO(b.cid).name + ".\nExisting Tally ledgers (choose from these when one fits): " + JSON.stringify(names) + "\n" +
        "For each bank line choose one ledger from the list, spelt exactly as listed. If none fits, leave ledger empty.\n" +
        "Lines: " + JSON.stringify(batch.map((r, k) => ({i: k, date: r.date, narration: r.narr, withdrawal: r.debit || 0, deposit: r.credit || 0}))) + "\n" +
        'Reply with only JSON: {"items":[{"i":0,"ledger":"...","existing":true,"group":"","confidence":0.0,"reason":"..."}]}';
      const j = await claudeRead(prompt, [], false);
      (j.items || []).forEach(it => {
        const r = batch[it.i]; if (!r || !it.ledger) return;
        const l = exactLedger(String(it.ledger));
        if (!l) return;
        r.ledger = l; r.source = "claude"; r.level = "suggest"; r.srcLabel = "Claude";
        r.why = "Claude: " + (it.reason || "suggested");
        r.vtype = vtypeFor(r, r.ledger); r.state = "suggested";
      });
    }
    saveBank({rows: true});
    toast("Claude suggested ledgers. Check them and accept.");
  } catch (e){ toast("Claude could not suggest ledgers: " + errCopy(e && e.code)); }
  b.busy = ""; render();
}
// send a newly made ledger to Tally right away, so both sides match
async function pushNewLedger(name){
  const b = B(), co = CO(b.cid);
  const led = (b.newLed || []).find(l => l.name === name);
  if (!led || led.sent) return false;
  if (!bridgeLive(co)) return false;
  try {
    const j = await Bridge.post({company: Bridge.openFor(co).name, client: co.id, masters: [{id: "led:" + led.name, xml: ledgerMasterXml(led)}], vouchers: []});
    const r = [].concat(j.results || [])[0];
    if (r && r.ok){
      led.sent = true; led.sentAt = new Date().toISOString();
      saveBank({newLed: true});
      await syncLedgersFromTally(true);
      toast("\u201c" + name + "\u201d created in Tally.");
      render();
      return true;
    }
    toast("Tally did not accept the new ledger: " + plainMsg(r && r.message));
  } catch (e){ toast("Could not create it in Tally now: " + e.message + ". It will go with the next posting."); }
  return false;
}
function createLedger(name, group, pan, gstin, acNo, ifsc){
  const b = B();
  name = name.trim();
  if (!name){ toast("Enter the ledger name."); return false; }
  const known = knownLedgers();
  const near = Array.from(known.values()).map(l => ({l, s: nameSim(l.name, name)})).filter(x => x.s >= 0.85 && x.l.name.toLowerCase() !== name.toLowerCase()).sort((a, b2) => b2.s - a.s)[0];
  if (known.has(name.toLowerCase()) && !known.get(name.toLowerCase()).pending){ toast("\u201c" + name + "\u201d already exists in Tally."); return false; }
  b.newLed = b.newLed.filter(l => l.name.toLowerCase() !== name.toLowerCase());
  b.newLed.push({name, group: group || "Sundry Creditors", pan: (pan || "").toUpperCase(), gstin: (gstin || "").toUpperCase(), acNo: acNo || "", ifsc: (ifsc || "").toUpperCase(), at: new Date().toISOString(), sent: false});
  // (a right-shaped IFSC the list does not have: kept, marked unverified, ifscTyped in src/js/21)
  if (ifscTyped(ifsc).unverified) b.newLed[b.newLed.length - 1].ifscUnverified = true;
  saveBank({newLed: true});
  if (near) toast("Created. Note: \u201c" + near.l.name + "\u201d looks similar; make sure it is not the same party.");
  if (bridgeLive(CO(b.cid))) pushNewLedger(name);
  return true;
}
/* ---------- Tally XML ---------- */
// next-fix-bank-salary: a salary payment's Dr line to the salary payable: the employees' cost centres (row.sal.cc, made
// when it was matched: src/js/22-bank-salary.js), as Tally keeps that month's payroll by employee; only for the line's own
// match, to the payable it was matched to, adding up to the line, one cost category (Tally needs each category to carry
// the whole line); "" otherwise. Here, with the voucher, so a voucher is never made without it
function bankSalaryCc(row, party, value){
  const s = row.sal, cc = s && s.cc, p = x => Math.round(Number(x) * 100);
  if (!Array.isArray(cc) || !cc.length || (row.splits || []).length || ledNm(party).toLowerCase() !== ledNm(s.payable).toLowerCase() || cc.reduce((t, c) => t + p(c.amt), 0) !== p(value) || cc.some(c => !(p(c.amt) > 0) || !String(c.name || "").trim() || c.cat !== cc[0].cat)) return "";
  return "<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>" + xesc(cc[0].cat) + "</CATEGORY>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n" +
    cc.map(c => "<COSTCENTREALLOCATIONS.LIST>\n<NAME>" + xesc(c.name) + "</NAME>\n<AMOUNT>-" + (p(c.amt) / 100).toFixed(2) + "</AMOUNT>\n</COSTCENTREALLOCATIONS.LIST>\n").join("") + "</CATEGORYALLOCATIONS.LIST>\n";
}
function bankVoucherXml(row, acc, co){
  if (acc && acc.ledger && ledNm(row.ledger).toLowerCase() === ledNm(acc.ledger).toLowerCase()) throw new Error(fmtDate(row.date) + ": " + OWN_BANK);
  const vt = xesc(row.vtype || (row.debit ? "Payment" : "Receipt"));
  const d = toTallyDate(row.date), amt2 = n => r2(n).toFixed(2);
  const amount = row.debit || row.credit, out = !!row.debit;
  const tds = out && row.tdsAtPay ? r2(row.tdsAtPay) : 0;
  const party = tallyLedgerName(row.ledger);
  const narr = ((row.ruleNarr ? row.ruleNarr + " | " : "") + row.narr.slice(0, 400) + (row.billRef ? " | against " + row.billRef : "") + " | TDSDesk:" + fpHash(row.fp || row.id));
  const txType = row.dec.chq || row.dec.mode === "CHQ" ? "Cheque" : ["NEFT", "RTGS", "IMPS", "UPI"].includes(row.dec.mode) ? "e-Fund Transfer" : "Others";
  const inst = row.dec.chq || row.dec.utr || row.ref || "";
  const bankAlloc = sign => "<BANKALLOCATIONS.LIST>\n<DATE>" + d + "</DATE>\n<INSTRUMENTDATE>" + d + "</INSTRUMENTDATE>\n<TRANSACTIONTYPE>" + txType + "</TRANSACTIONTYPE>\n" +
    (inst ? "<INSTRUMENTNUMBER>" + xesc(inst) + "</INSTRUMENTNUMBER>\n" : "") + "<PAYMENTFAVOURING>" + xesc(party) + "</PAYMENTFAVOURING>\n<BANKERSDATE>" + d + "</BANKERSDATE>\n<AMOUNT>" + sign + amt2(amount) + "</AMOUNT>\n</BANKALLOCATIONS.LIST>\n";
  let dr = 0, cr = 0;
  const line = (ledger, d1, value, extra) => { if (d1) dr += value; else cr += value; return "<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>" + xesc(tallyLedgerName(ledger)) + "</LEDGERNAME>\n<ISDEEMEDPOSITIVE>" + (d1 ? "Yes" : "No") + "</ISDEEMEDPOSITIVE>\n<AMOUNT>" + (d1 ? "-" : "") + amt2(value) + "</AMOUNT>\n" + (extra || "") + "</ALLLEDGERENTRIES.LIST>\n"; };
  const sundry = co.billwise && /sundry/i.test((knownLedgers().get(party.toLowerCase()) || {group: "Sundry Creditors"}).group || "Sundry Creditors");
  const allocOf = (ref, value, d1) => "<BILLALLOCATIONS.LIST>\n<NAME>" + xesc(ref) + "</NAME>\n<BILLTYPE>Agst Ref</BILLTYPE>\n<AMOUNT>" + (d1 ? "-" : "") + amt2(value) + "</AMOUNT>\n</BILLALLOCATIONS.LIST>\n";
  const billAlloc = (d1, value) => sundry && row.billRef ? allocOf(row.billRef, value, d1) : "";
  // (next-fix-remoteid) REMOTEID: the tag's id and a second hash of the fingerprint (src/js/01 remoteIdFor)
  const rid = typeof remoteIdFor === "function" ? remoteIdFor({id: fpHash(row.fp || row.id)}, null, row.fp || row.id) : "";
  let x = '<VOUCHER VCHTYPE="' + vt + '" ACTION="Create" OBJVIEW="Accounting Voucher View"' + (rid ? ' REMOTEID="' + xesc(rid) + '"' : "") + '>\n<DATE>' + d + "</DATE>\n<EFFECTIVEDATE>" + d + "</EFFECTIVEDATE>\n<VOUCHERTYPENAME>" + vt + "</VOUCHERTYPENAME>\n" +
    "<NARRATION>" + xesc(narr) + "</NARRATION>\n<PARTYLEDGERNAME>" + xesc(party) + "</PARTYLEDGERNAME>\n<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>\n<ISOPTIONAL>" + (co.bankOptional ? "Yes" : "No") + "</ISOPTIONAL>\n<ISCANCELLED>No</ISCANCELLED>\n";
  const splits = (row.splits || []).filter(sp => sp.ledger && exactLedger(sp.ledger) && num(sp.amt) > 0);
  if (out && splits.length){
    splits.forEach(sp => { x += line(sp.ledger, true, num(sp.amt)); });
    x += line(acc.ledger, false, amount, bankAlloc(""));
    if (tds) x += line(row.tdsLedger || bankLedgers(co).tds, false, tds);
  } else if (!out && splits.length){
    x += line(acc.ledger, true, amount, bankAlloc("-"));
    splits.forEach(sp => { x += line(sp.ledger, false, num(sp.amt)); });
  } else if (out){
    // (a salary payment: the payable's cost centres by employee, as Tally keeps that month's payroll, src/js/22-bank-salary.js)
    x += line(party, true, amount + tds, billAlloc(true, amount + tds) + bankSalaryCc(row, party, amount + tds));
    x += line(acc.ledger, false, amount, bankAlloc(""));
    if (tds) x += line(row.tdsLedger || bankLedgers(co).tds, false, tds);
  } else {
    x += line(acc.ledger, true, amount, bankAlloc("-"));
    // the invoices of the customer posted to, each its share of the amount received (bankSalesAlloc: they add up to it)
    const alloc = sundry ? bankSalesAlloc(bankSalesOf(row), amount).map(a => allocOf(a.ref, a.amt)).join("") : "";
    x += line(party, false, amount, alloc);
  }
  // Tally refuses an entry whose debits and credits differ: never sent
  if (Math.abs(r2(dr - cr)) > 0.005) throw new Error(fmtDate(row.date) + ": the entry does not add up (Dr " + amt2(dr) + ", Cr " + amt2(cr) + ") \u2014 set its split or TDS again");
  return x + "</VOUCHER>\n";
}
function ledgerMasterXml(l){
  const debtorCreditor = /sundry/i.test(l.group);
  return '<LEDGER NAME="' + xesc(l.name) + '" ACTION="Create">\n<NAME.LIST>\n<NAME>' + xesc(l.name) + "</NAME>\n</NAME.LIST>\n<PARENT>" + xesc(l.group) + "</PARENT>\n" +
    "<ISBILLWISEON>" + (debtorCreditor ? "Yes" : "No") + "</ISBILLWISEON>\n" +
    (l.pan ? "<INCOMETAXNUMBER>" + xesc(l.pan) + "</INCOMETAXNUMBER>\n" : "") +
    (l.gstin ? "<PARTYGSTIN>" + xesc(l.gstin) + "</PARTYGSTIN>\n<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>\n" : "") +
    (l.acNo ? "<PAYMENTDETAILS.LIST>\n<ACCOUNTNUMBER>" + xesc(l.acNo) + "</ACCOUNTNUMBER>\n" + (l.ifsc ? "<IFSCODE>" + xesc(l.ifsc) + "</IFSCODE>\n" : "") + "<PAYMENTFAVOURING>" + xesc(l.name) + "</PAYMENTFAVOURING>\n</PAYMENTDETAILS.LIST>\n" : "") +
    "</LEDGER>\n";
}
// markSalesReceived: src/js/22-bank-guards.js
function bankExportProblems(rows){
  const probs = [];
  rows.forEach(r => {
    if (!toTallyDate(r.date)) probs.push((r.dec && r.dec.name || "A line") + ": no valid date");
    else if (!r.ledger) probs.push(fmtDate(r.date) + ": no ledger");
    else if (!exactLedger(r.ledger)) probs.push(fmtDate(r.date) + ": \u201c" + r.ledger + "\u201d is not a Tally ledger");
    else if (isOwnBank(r, r.ledger)) probs.push(fmtDate(r.date) + ": " + OWN_BANK);
    else if (bankLineProblem(r)) probs.push(bankLineProblem(r));
  });
  const n = rows.filter(bankRepOpen).length;
  return (n ? [(n === 1 ? "1 entry is" : n + " entries are") + " marked Possible repeat — check: Keep it or It’s a repeat first"] : []).concat(probs);
}
// ids: only these lines (the ready ones a column filter shows, app/src/screens/Bank.jsx); none given: every ready line
// (bound to the press's client and statement: PostRun.with, src/js/00-core.js; review 13, finding 8: never held by a
// posting, as on staging: a file sends nothing to Tally)
function exportBankXml(ids){ const b = B(); return b ? PostRun.with({cid: b.cid, b}, exportBankRun(ids)) : Promise.resolve(); }
function* exportBankRun(ids){
  const b = B(), st = curStmt(), co = CO(b.cid);
  if (!st) return;
  if (!(yield* needPart("bankdecide", () => typeof bankStmtWhy === "function", t => { b.busy = t; render(); }))) return;
  // (bank audit BANK-02) the posting register read first, as Post does: a line it has in Tally never goes in a file
  if (!(yield* bankRegHold(b, "no Tally file was made. Try again in a moment."))) return;
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId), only = Array.isArray(ids) ? new Set(ids) : null;
  let rows = b.rows.filter(r => r.state === "ready" && (!only || only.has(r.id)));
  if (!rows.length && only){ const all = b.rows.filter(r => r.state === "ready").length; if (all){ toast("No Ready line shown: clear filters to include all " + all + "."); return; } }
  if (!rows.length){ toast("No rows are ready. Accept suggestions or set ledgers first."); return; }
  if (!acc || !bankLedgerReady(co, acc)){ toast(bankLedgerWhy(co, acc) || "Choose the Tally ledger for this bank account first."); return; }
  if (bankStmtWhy(co, acc, st)){ toast(bankStmtWhy(co, acc, st)); return; }
  acc.ledger = bankLedgerReady(co, acc);
  // (next-fix-basics-2) a line that cannot go (no ledger, not a Tally ledger, a repeat to answer) is left out, said after;
  // the others go in the file
  // (F5 of the review of 03-Dec-2026: by the ONE answer the number on the button was counted with, bankSendWhy, src/js/96)
  // (review of ed5bbc156, HOLD) and FinCom's posting register itself: a line it has in Tally (this client's company) never
  // goes in a file, whatever the line says here (released, cleared, a record kept quiet by a release or a clear)
  const regIn = r => { const g = typeof postRegBank === "function" ? postRegBank(b.cid, r) : null; return !!g && g.state === "in_tally" && (typeof postRegMine !== "function" || postRegMine(b.cid, g)); };
  const sendWhy = r => regIn(r) ? "posted" : (typeof bankSendWhy === "function" ? bankSendWhy(r, b) : "");
  const bad = rows.filter(r => sendWhy(r) || bankExportProblems([r]).length), needLed = bad.filter(r => sendWhy(r) === "ledger").length;
  const other = bad.filter(r => sendWhy(r) !== "ledger"), otherWhy = other.length ? (bankExportProblems(other)[0] || (sendWhy(other[0]) === "posted" ? "already posted" : "not ready to post")) : "";
  const left = (needLed ? "; " + needLed + (needLed === 1 ? " needs a ledger" : " need a ledger") : "") + (other.length ? "; " + other.length + " left out: " + otherWhy : "");
  rows = rows.filter(r => !bad.includes(r));
  if (!rows.length){ toast("Nothing went in the file" + left + "."); return; }
  const used = new Set(rows.map(r => r.ledger.toLowerCase()));
  const masters = b.newLed.filter(l => used.has(l.name.toLowerCase()));
  const sv = co.tallyName ? "<STATICVARIABLES><SVCURRENTCOMPANY>" + xesc(co.tallyName) + "</SVCURRENTCOMPANY></STATICVARIABLES>" : "";
  const wrap = (report, body) => "<ENVELOPE>\n<HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>\n<BODY>\n<IMPORTDATA>\n<REQUESTDESC><REPORTNAME>" + report + "</REPORTNAME>" + sv + "</REQUESTDESC>\n<REQUESTDATA>\n" + body + "</REQUESTDATA>\n</IMPORTDATA>\n</BODY>\n</ENVELOPE>\n";
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  // Tally imports one envelope per file; masters go first inside the same request so they exist before the vouchers
  let body;
  try { body = masters.map(l => '<TALLYMESSAGE xmlns:UDF="TallyUDF">\n' + ledgerMasterXml(l) + "</TALLYMESSAGE>\n").join("") +
    rows.map(r => '<TALLYMESSAGE xmlns:UDF="TallyUDF">\n' + bankVoucherXml(r, acc, co) + "</TALLYMESSAGE>\n").join(""); } catch (e){ toast("Fix this first: " + e.message); return; }
  xml += wrap(masters.length ? "All Masters" : "Vouchers", body);
  const fname = "bank-" + (co.name || "client").replace(/[^a-z0-9]+/gi, "-").toLowerCase() + "-" + (acc.last4 || "acct") + "-" + new Date().toISOString().slice(0, 10) + ".xml";
  const ok = yield saveFile(fname, new Blob([xml], {type: "application/xml"}));
  if (!ok) return;
  const now = new Date().toISOString();
  rows.forEach(r => {
    r.state = "sent"; r.sentAt = now;
    if (r.billId && D(b.cid).entries[r.billId]){ const e = D(b.cid).entries[r.billId]; e.paidBy = r.id; Store.saveEntry(b.cid, e); }
    markSalesReceived(r);
  });
  masters.forEach(l => { l.sent = true; l.sentAt = now; });
  learnRows(rows, "sent");
  saveBank({rows: true, newLed: true});
  toast(rows.length + " entries" + (masters.length ? " and " + masters.length + " new ledgers" : "") + " saved to " + fname + left + ". Import it in Tally: Gateway > Import > Transactions (or Masters and Transactions).");
  render();
}
function exportBankCsv(){
  const b = B(), st = curStmt(), co = CO(b.cid);
  if (!st) return;
  const head = ["Date","Narration","Party (decoded)","Mode","Reference","Withdrawal","Deposit","Balance","Balance check","Ledger","Voucher type","Status","Why","Against bill","Tally voucher"];
  const rows = b.rows.filter(r => !bankAside(r)).map(r => [r.date, r.narr, r.dec.name, r.dec.mode, r.dec.utr || r.dec.chq || r.ref, r.debit || "", r.credit || "", r.balance, r.balOk === false ? "FAILED" : r.balOk ? "OK" : "",
    r.ledger, r.vtype, BANK_STATES[r.state] || r.state, r.why, r.billRef, r.tallyRef || ""]);
  saveFile("bank-" + (co.name || "client").replace(/[^a-z0-9]+/gi, "-").toLowerCase() + "-" + st.from + "-to-" + st.to + ".csv", "\uFEFF" + [head].concat(rows).map(r => r.map(csvCell).join(",")).join("\r\n"));
}
/* ---------- the bank screen ---------- */
// the same three steps on Purchase, Bank and Sales (review of 01-Oct-2026): To review · Post to Tally · In Tally
function tabStates(tab){ return tab === "ready" ? ["ready"] : tab === "done" ? ["sent", "intally"] : tab === "ignored" ? ["ignored"] : tab === "all" ? null : ["attention", "suggested"]; }
// a line is in Tally only when it is matched to a Tally voucher: found there (intally), or posted through the bridge and
// Tally gave back the voucher (review of 02-Oct-2026: 184 lines showed "In Tally" after a Tally file was only made, with
// no bank ledger linked and no bank entries in Tally for the year). A line sent in a file and never seen in Tally stays
// under Post to Tally, marked so, and is not posted again by "Post all"
// A line whose voucher is no longer among Tally's entries in FinCom's cloud copy (TallyProof.checkBank: 182 HDFC lines
// posted on 27-Sep were deleted in Tally afterwards) is not in Tally either: it goes back under Post to Tally, marked so
// round 17: a line posted by Tally's reply (FinCom Bridge 2.1.8, no read-back) is matched: Tally said it created it
function bankMatched(r){ return !r.goneFromTally && (r.state === "intally" || (r.state === "sent" && (!!(r.tally && (r.tally.guid || r.tally.masterId || r.tally.number)) || r.postByReply === true) && !r.checking)); }
// next-bank-overlap: a line held aside as a repeat of an earlier entry, or kept aside as one (src/js/96): ignored and marked,
// it stays among the lines (in its place) but is in no tab, no total, no suggestion and no Tally matching
// and the one posting check (review of 08-Nov-2026): a line marked as a possible repeat and not confirmed, whatever the mark
// (after an Undo, or a Restore in an older version), that is not ignored, is never posted until Keep it or It's a repeat.
// A line already posted or already in Tally is past that: never set aside (no Keep it / It's a repeat for it)
function bankRepOpen(r){ return !!(r && r.rep && !r.rep.ok && !["ignored", "sent", "intally"].includes(r.state)); }
function bankAside(r){ return !!(r && r.rep && r.state === "ignored" && (r.rep.gone || (r.rep.kind === "strong" && !r.rep.ok))); }
function bankTabOf(r){
  if (bankAside(r)) return "aside";
  if (typeof bankKeptIs === "function" && bankKeptIs(r)) return "gone";   // (held for a check in Tally: its ways out, src/js/96)
  { const g = typeof postRegTab === "function" && postRegTab(r); if (g) return g; }   // (a line the posting register holds: src/js/98)
  if (r.state === "attention" || r.state === "suggested") return "review";
  // (bank audit BANK-05) a line put in a Tally file and not seen in Tally yet is done here (never sent again by Post, so it
  // is not counted under Ready to post: the tab and the button agree), tagged apart (bankFiled); one gone from Tally is Ready
  if (bankFiledStale(r)) return "gone";
  if (r.state === "ready" || ((r.state === "sent" || r.state === "intally") && !bankMatched(r) && !bankFiled(r))) return "ready";
  return r.state === "ignored" ? "ignored" : bankOld(r) ? "old" : "done";
}
function bankFiled(r){ return !!r && r.state === "sent" && !r.goneFromTally && !r.checking && !bankMatched(r); }
// (review of ed5bbc156) a Tally file is imported within days or not at all: one not seen in Tally 7 days after it was made,
// with no record of FinCom's posting register in Tally, is under Didn't go through (import it, or send it again)
const BANK_FILE_DAYS = 7;
function bankFiledStale(r, now){
  if (!bankFiled(r) || r.postedVia === "bridge" || !r.sentAt || (now || Date.now()) - Date.parse(r.sentAt) < BANK_FILE_DAYS * 864e5) return false;
  const b = B(), g = b && typeof postRegBank === "function" ? postRegBank(b.cid, r) : null;
  return !(g && g.state === "in_tally");
}
// Send again of such a line (Didn't go through): the register read first (a line it has in Tally is never sent), asked once,
// then back to Ready and posted through FinCom Bridge, with every check of a Post
async function bankFileResend(id){
  const b = B(), r = b && b.rows.find(x => String(x.id) === String(id));
  if (!r || !bankFiledStale(r)) return toast("This line is not waiting for a Tally file any more.");
  if (typeof postRegReady === "function" && !(await postRegReady(b.cid, b, true))) return toast(POST_REG_UNREAD + ", nothing was sent.");
  const g = typeof postRegBank === "function" ? postRegBank(b.cid, r) : null;
  if (g && g.state === "in_tally") return toast("Not sent: FinCom\u2019s record says this line is in Tally.");
  const a = await askConfirm({title: "Send this line to Tally again?", ok: "Send again",
    body: "<p>It was put in a Tally file on " + esc(fmtDate(String(r.sentAt).slice(0, 10))) + " and has not been seen in Tally since. If you imported that file into Tally, do not send it again: update FinCom\u2019s copy of Tally instead.</p>"});
  if (!a) return;
  bankClearPosting(r, "ready"); saveBank({rows: true, posted: true});
  return postBankToTally([r.id]);
}
// its tag: amber, never the green "In Tally"
// (short: the Status pill's width; its line says "not seen in Tally yet")
function bankFiledTag(r){ return ["warn", r.postedVia === "bridge" ? "Sent to Tally" : "In a Tally file"]; }
function bankTab(){ const b = B(); return ["review", "ready", "done", "ignored", "all", "rules"].includes(b.filter) ? b.filter : "review"; }
function tabCounts(rows){
  const c = countStates(rows);
  const t = {review: 0, ready: 0, done: 0, ignored: 0, aside: 0, old: 0}; (rows || []).forEach(r => { t[bankTabOf(r)]++; });
  return {review: t.review, ready: t.ready, done: t.done, ignored: t.ignored, old: t.old, post: c.ready || 0, inTally: (rows || []).filter(bankMatched).length, filed: (rows || []).filter(r => r.state === "sent" && !bankMatched(r) && !r.goneFromTally).length, gone: (rows || []).filter(r => r.goneFromTally).length, attention: c.attention || 0, suggested: c.suggested || 0};
}
function plural(n, word){ return n + " " + word + (n === 1 ? "" : word.endsWith("y") ? "" : "s"); }
function entries(n){ return n + (n === 1 ? " entry" : " entries"); }
// one date format everywhere, DD-MMM-YYYY (review of 01-Oct-2026: lists showed "05 Aug" with no year)
function shortDate(iso){ return iso ? fmtDate(String(iso).slice(0, 10)) : ""; }
// a statement's account; one missing from the client (lost in an older sync) comes back from the statement (src/js/60)
function accountFor(st){ const co = CO(B().cid); return (co.bankAccounts || []).find(a => a.id === st.acctId) || (st && st.acctId ? bankAccountOf(co, st) : null) || {}; }
function ledgerOptions(selected, preferGroups){
  const list = Array.from(knownLedgers().values());
  const pref = preferGroups ? list.filter(l => preferGroups.test(l.group || "")) : [];
  const rest = list.filter(l => !pref.includes(l));
  const opt = l => '<option value="' + esc(l.name) + '"' + (selected && l.name === selected ? " selected" : "") + ">" + esc(l.name) + (l.pending ? " (new)" : "") + "</option>";
  return '<option value="">\u2014 Choose a Tally ledger \u2014</option>' +
    (pref.length ? '<optgroup label="' + esc(preferGroups === BANK_GROUPS ? "Bank and cash ledgers" : "Suggested") + '">' + pref.map(opt).join("") + "</optgroup><optgroup label=\"All ledgers\">" + rest.map(opt).join("") + "</optgroup>" : rest.map(opt).join(""));
}
const BANK_GROUPS = /bank accounts|bank od|cash-in-hand/i;

// the bank screen: React (app/src/screens/Bank.jsx)
