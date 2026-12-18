// UX wave 3, GST month-first (the owner: "it should work like SaaS that nobody needs training for"). The new look's GST
// page opens on THE month to work on: the earliest month not filed whose return has fallen due, or falls due within a
// week, in that financial year (from the client's "Track returns from" month and the first month FinCom knows of). Its
// GSTR-1 and GSTR-3B are two cards: the status in plain words, the due date (Overdue once passed), the key figures and
// one next step. "Ready to file" only when nothing is left: while a ledger is still a guess, the month has errors to fix
// or (for 3B, credit taken as 2B shows it) its 2B is not here, the card says "Figures from your books — check them" and
// what is left. Under the cards a strip of the year's months (Apr–Mar), a dot each; the year's grid folded under
// "Whole year". The rest of the GST page (2B matching, the workings, the checks, the returns filed, ledger setup, GST
// settings, the Excel) is under More. The classic look is unchanged (Gst.jsx).
// Nothing here works out a figure: the statuses are gstStatus.js's (the year grid's), the due dates GSTF.due, GSTR-1's
// figures GSTR.one and 3B's GSTR.threeBShown, as the return pages show them.
import { purchGo } from "../../parts/cards/PurchaseTabs.jsx";
import "./threeBShown.js";
import { useEffect } from "react";
import { autoAccept } from "../../lib/ledAuto.js";
import More from "../../parts/More.jsx";
import HelpButton from "../../parts/HelpButton.jsx";
import { status } from "./gstStatus.js";
import "./monthfirst.css";

const money = (v) => "₹" + INR.format(r2(v || 0));
const nextYm = (ym) => { const y = +ym.slice(0, 4), m = +ym.slice(4, 6); return m === 12 ? (y + 1) + "01" : y + String(m + 1).padStart(2, "0"); };
const prevYm = (ym) => { const y = +ym.slice(0, 4), m = +ym.slice(4, 6); return m === 1 ? (y - 1) + "12" : y + String(m - 1).padStart(2, "0"); };
const fyMonths = (fy) => { const y = +String(fy).slice(0, 4), out = []; for (let m = 4; m <= 15; m++) out.push((m <= 12 ? y : y + 1) + String(m <= 12 ? m : m - 12).padStart(2, "0")); return out; };
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (ym) => (ym && ym.length === 6 ? MON[+ym.slice(4, 6) - 1] + " " + ym.slice(0, 4) : "");
// today in India, yyyy-mm-dd (the due list's own: a test may set window.__dueToday)
export const todayIso = () => (typeof DueList === "object" ? DueList.today() : new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10));
const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");
const day = (iso) => (iso ? fmtDate(iso) : "");
// a filing date, as the due date is shown (kept as yyyy-mm-dd; anything else as the year grid shows it)
const onDay = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? fmtDate(s) : s ? GSTAmend.dmy(String(s).replace(/-/g, "")) : "");
const isFiled = (reg, form, ym) => !!(GSTV.filedOn(reg, form, ym) || (GSTV.copies(reg, form, ym)[0] || {}).arnDate);

// the months the books in FinCom have (as the year's grid reads them)
export function booksHave(months) {
  const have = new Set(months), last = (S.books.meta || {}).to ? String(S.books.meta.to).slice(0, 6) : "";
  return (m) => (S.books.vouchers || []).length > 0 && have.has(m) && (!last || m <= last);
}

// worked out once a drawing (perRender: a new drawing or other books start afresh): the strip, the cards, the year grid
// and the return's tag all ask the same months
const memo = {};
const pr = (key, fn) => (typeof perRender === "function" ? perRender(memo, key, fn) : fn());

// THE month to work on for a GSTIN, and what to say beside it:
//   ym: the earliest month not filed whose returns have fallen due or fall due within a week, in the year of the latest
//       such month (the year before too once FinCom keeps its filings, as Smart.gstDue: in April and May its March is
//       still due), from the first month FinCom knows of (DueList.gstStart) and the client's "Track returns from" month;
//       everything due filed: the latest month filed (allFiled, nextDue: when the next return falls due)
//   older: months not filed and fallen due that were not looked at (before the 15 months looked at, or a year whose
//       filings FinCom does not keep), said in one line, never skipped silently
// ("" for composition: CMP-08 is quarterly, the page opens as before.) No registration date is kept for a GSTIN, so the
// first month FinCom knows of stands in for it.
export function workInfo(reg, today) { return pr("work|" + reg + "|" + (today || todayIso()), () => workNow(reg, today)); }
export const monthToWork = (reg, today) => workInfo(reg, today).ym;
function workNow(reg, today) {
  const t = today || todayIso(), near = addDays(t, 7), cands = [];
  const dueOf = (m) => [GSTF.due(m, "r1", reg), GSTF.due(m, "r3b", reg)].filter(Boolean).sort()[0];
  for (let i = 0, m = prevYm(t.slice(0, 4) + t.slice(5, 7)); i < 15; i++, m = prevYm(m)) {
    if (!GSTF.files(m, reg)) continue;
    const d = dueOf(m);
    if (d && d <= near) cands.push(m);
  }
  if (!cands.length) return { ym: "", older: [] };
  cands.sort();
  const last = cands[cands.length - 1], fy = GSTF.fyOf(last);
  const from = String((typeof CO === "function" && CO() || {}).trackFrom || ""), start = typeof DueList === "object" ? DueList.gstStart(S.books, reg) : "";
  const floorOk = (m) => (!start || m >= start) && (!from || nextYm(m) >= from);
  const open = (m) => !(isFiled(reg, "r1", m) && isFiled(reg, "r3b", m));
  const kept = {}, tracked = (f) => (f in kept ? kept[f] : (kept[f] = fyMonths(f).some((m) => isFiled(reg, "r1", m) || isFiled(reg, "r3b", m))));
  const list = cands.filter((m) => (GSTF.fyOf(m) === fy || tracked(GSTF.fyOf(m))) && floorOk(m));
  // the older ones: the months looked at but left out, and (with a first month known) up to 4 years before them
  const older = cands.filter((m) => !list.includes(m) && floorOk(m) && open(m));
  if (start || from) for (let i = 0, x = prevYm(cands[0]); i < 48 && floorOk(x); i++, x = prevYm(x)) if (GSTF.files(x, reg) && open(x)) older.push(x);
  older.sort();
  const pick = list.find(open);
  if (pick) return { ym: pick, older };
  if (!list.length) return { ym: last, older };
  let n = nextYm(last);
  for (let i = 0; i < 3 && !GSTF.files(n, reg); i++) n = nextYm(n);
  return { ym: last, allFiled: true, nextDue: dueOf(n), older };
}

// what is left before a GSTR-1 (or IFF) or 3B worked out from the books can be filed: the one rule of the cards and of
// the year grid's "To check" (Gst.jsx). c: the return's status (gstStatus.js); has2b(m): 2B of that month is here.
export function leftOf(part, ym, reg, c, ledN, has2b) {
  const left = [];
  if (c && c.errors) left.push(plural(c.n, "thing") + " to fix");
  if (ledN) left.push(plural(ledN, "ledger") + " to confirm");
  if (part === "r3b" && (((S.books.itcBasis || {})[reg]) || "2b") === "2b") {
    // a quarter's 3B takes the credit of its three months: each month's 2B is needed
    const qm = GSTSet.typeOf(ym, reg) === "qrmp" ? GSTR.expand(GSTSet.qStart(ym) + "-" + ym) : [ym], miss = qm.filter((m) => !has2b(m));
    if (miss.length) left.push("2B not fetched" + (qm.length > 1 ? " for " + plural(miss.length, "month") : ""));
  }
  return left;
}

// what one return of a month needs, in plain words. part: r1 | r3b. ledN: the GST ledgers still to confirm.
export function cardOf(part, ym, reg, inB, ledN, has2b) {
  return pr("card|" + part + "|" + ym + "|" + reg + "|" + ledN + "|" + (inB(ym) ? 1 : 0), () => cardNow(part, ym, reg, inB, ledN, has2b));
}
function cardNow(part, ym, reg, inB, ledN, has2b) {
  const quarterly = GSTSet.typeOf(ym, reg) === "qrmp", qEnd = GSTSet.isQEnd(ym);
  const form = part === "r1" ? (quarterly && !qEnd ? "iff" : "r1") : "r3b";
  const name = { r1: "GSTR-1", iff: "IFF", r3b: "GSTR-3B" }[form];
  if (part === "r3b" && quarterly && !qEnd) return { part, form, name, skip: true, qEnd: GSTSet.qEnd(ym) };
  const c = status(reg, form, ym, inB(ym), GSTCMP.month(ym, reg));
  const due = GSTF.due(ym, form, reg);
  const on = GSTV.filedOn(reg, form, ym) || ((GSTV.copies(reg, form, ym)[0] || {}).arnDate) || "";
  let st, left = [];
  if (c.st === "filed") st = "filed";
  else if (c.st === "bad" && !c.errors) st = "differs";
  else if (c.st === "none") st = "none";
  else { left = leftOf(part, ym, reg, c, ledN, has2b); st = left.length ? "check" : "ready"; }
  const words = st === "filed" ? "Filed on " + onDay(on) : st === "differs" ? (on ? "Filed on " + onDay(on) : "Filed") + " — differs from your books"
    : st === "none" ? "Not started" : st === "check" ? "Figures from your books — check them" : "Ready to file";
  return { part, form, name, st, words, c, due, left, errors: c.errors ? c.n : 0, optional: form === "iff", overdue: st !== "filed" && st !== "differs" && form !== "iff" && !!due && due < todayIso() };
}

// composition: the quarter's CMP-08 and the year's GSTR-4 as the month's two cards (Periodic.jsx's figures, GSTQ)
export function compCards(ym, reg, inB, ledN) {
  return pr("comp|" + ym + "|" + reg + "|" + ledN, () => {
    const qEnd = GSTSet.qEnd(ym), fy = GSTF.fyOf(ym), qIn = GSTR.expand(GSTSet.qStart(qEnd) + "-" + qEnd).some((m) => inB(m));
    const c = GSTQ.cmp08(qEnd, reg), fyIn = fyMonths(fy).every((m) => inB(m));
    const on4 = GSTV.filedOn(reg, "gstr4", fy) || ((GSTV.copies(reg, "gstr4", fy)[0] || {}).arnDate) || "";
    const one = (part, name, sub, on, inBooks, due, figs, open) => {
      const st = on ? "filed" : !inBooks ? "none" : ledN ? "check" : "ready", left = st === "check" ? [plural(ledN, "ledger") + " to confirm"] : [];
      return { part, form: part, name, sub, st, left, due, errors: 0, comp: true, open, figs: inBooks ? figs : null,
        words: st === "filed" ? "Filed on " + onDay(on) : st === "none" ? "Not started" : st === "check" ? "Figures from your books — check them" : "Ready to file",
        overdue: st !== "filed" && !!due && due < todayIso() };
    };
    return [one("cmp08", "CMP-08", GSTSet.qLabel(qEnd), c.filed, qIn, c.due, () => [["Sales in the quarter", money(c.turnover), "taxable"], ["Tax", money(c.tax), "tax"], ["To pay in cash", money(c.payable), "cash"]], () => gstOpen(qEnd, "cmp08", reg)),
      one("gstr4", "GSTR-4", fy, on4, fyIn, (+fy.slice(0, 4) + 1) + "-06-30", () => { const g = GSTQ.gstr4(fy, reg); return [["Sales in the year", money(g.turnover), "taxable"], ["Tax", money(g.tax), "tax"]]; }, () => gstOpen(ym, "gstr4", reg))];
  });
}

// a month's dot: filed, differs (red), to check (amber), ready (blue), not started (grey)
export function monthState(cards) {
  const cs = cards.filter((c) => !c.skip && !(c.optional && c.st !== "filed"));
  if (!cs.length) return cards.some((c) => c.st === "filed") ? "filed" : "none";
  if (cs.every((c) => c.st === "filed")) return "filed";
  if (cs.some((c) => c.st === "differs")) return "bad";
  if (cs.some((c) => c.st === "check")) return "check";
  if (cs.some((c) => c.st === "ready")) return "ready";
  return "none";
}
const DOT_WORDS = { filed: "Filed", bad: "Differs from your books", check: "To check", ready: "Ready to file", none: "Not started" };

// the plain names of the GST page's parts, for More (the exact form names kept)
const PLAIN = { qtr: "This quarter", r1: "GSTR-1", r3b: "GSTR-3B", inreg: "Purchase › Purchase register", r2b: "Purchase › Reconciliation (2B, bill by bill)", itcfinal: "Purchase › Final ITC (credit to claim in GSTR-3B)",
  adv: "Advances received", rev: "Credit reversals", amend: "Amendments to filed GSTR-1", g9: "GSTR-9 (the year)", g9c: "GSTR-9C (the year)", filedcmp: "Filed returns against FinCom",
  recon: "Filed returns against the books", vault: "Returns filed (portal copies)", notices: "Notices", cmp08: "CMP-08", gstr4: "GSTR-4" };
// More: everything of the GST page that is not the month's two cards
export function GstMore({ parts, noBooks, label = "More" }) {
  // the purchase side (the owner, 18-Dec-2026): the input register, 2B and the final credit open Purchase's own tabs
  const PURCH = { inreg: ["register"], r2b: ["reco", "bill"], itcfinal: ["itc"] };
  const items = parts.map(([id, l]) => [PLAIN[id] || l, () => (PURCH[id] ? purchGo(PURCH[id][0], PURCH[id][1]) : gstPartGo(id)), { "data-more-part": id }])
    .concat(noBooks ? [] : [["Whole year, every month", () => { S.gstWhole = true; gstViewGo("year"); }, { "data-more-part": "year" }],
      ["Ledger setup", () => TaxLed.go("gst"), { "data-more-part": "ledgers" }]])
    .concat([["GST settings", () => goGstSettings(), { "data-more-part": "settings" }]])
    .concat(noBooks ? [] : [["Download Excel: GSTR-1 and 3B working, " + GSTR.label(S.gstYm || ""), () => doAct("gstExcel"), { "data-more-part": "excel", "data-xl-item": "gstExcel" }]]);
  return <More label={label} items={items} data-gst-more="" />;
}

// the new look's line above a return or part: back to the month, and More (in place of the GST page's rows of tabs)
export function NlGstBar({ parts, noBooks, monthView, right, moreLabel }) {
  return <div className="gm-bar" data-gst-nlbar="">
    {monthView && <button className="linkbtn gm-back" data-back-month="" onClick={() => gstViewGo("year")}>{"← " + monthName(S.gstYm || "")}</button>}
    <span className="gm-grow" />
    {right}
    <HelpButton />
    <GstMore parts={parts} noBooks={noBooks} label={moreLabel} />
  </div>;
}

function Figs({ rows }) {
  return <dl className="gm-figs">{rows.map(([l, v, k]) => <div key={l} data-fig={k}><dt>{l}</dt><dd>{v}</dd></div>)}</dl>;
}

function Card({ k, ym, reg, inB }) {
  const open = (part, sub) => gstOpen(ym, part, reg, sub);
  if (k.skip) return <section className="gm-card" data-month-card={k.part} data-card-state="none">
    <div className="gm-card-head"><h3>{k.name}</h3></div>
    <p className="gm-status" data-card-status="">Not this month</p>
    <p className="note">A quarterly filer: {k.name} for {GSTSet.qLabel(ym)} is filed once the quarter ends, with {monthName(k.qEnd)}.</p>
    <div className="gm-acts"><button className="btn small primary" data-card-primary="" onClick={() => gstSetYm(k.qEnd)}>{"Go to " + monthName(k.qEnd)}</button></div>
  </section>;
  // the figures of what will be filed: a monthly GSTR-1 the month's (GSTR.one, as GSTR-1's page); a QRMP filer's IFF the
  // month's invoices and notes to registered customers (GSTQ.iff) and the quarter's GSTR-1 what the IFFs did not carry
  // (GSTQ.quarter's m3, as "This quarter" shows it); 3B the return's own, a quarter's cash after the PMT-06 deposits
  // (t.payable, as the filing page and "This quarter" say it)
  let figs = null;
  if (k.comp) { try { figs = k.figs ? k.figs() : null; } catch (e) { figs = null; } }
  else if (inB(ym)) try {
    if (k.form === "iff") {
      const f = GSTQ.iff(ym, reg);
      figs = [["Sales to registered customers", money(f.taxable), "taxable"], ["Tax on them", money(f.tax), "tax"], ["Invoices and notes", String(num(f.n) + num(f.notes)), "docs"]];
    } else if (k.part === "r1" && GSTSet.typeOf(ym, reg) === "qrmp") {
      const q = GSTQ.quarter(ym, reg).m3;
      figs = [["Sales in this GSTR-1 (the quarter, less the IFFs)", money(q.taxable), "taxable"], ["Tax on them", money(q.tax), "tax"], ["Invoices and notes to registered customers", String(num(q.n) + num(q.notes)), "docs"]];
    } else if (k.part === "r1") {
      const g = GSTR.one(ym, reg), x = g.total;
      figs = [["Sales (taxable value)", money(x.taxable), "taxable"], ["Tax on sales", money(x.igst + x.cgst + x.sgst + num(x.cess)), "tax"], ["Bills and notes", String(x.n), "docs"]];
    } else if (!GSTR.workReady(ym, reg)) figs = "wait";
    else {
      const t = GSTR.threeBShown(ym, reg), H = ["igst", "cgst", "sgst", "cess"], sum = (o) => H.reduce((a, h) => a + num((o || {})[h]), 0);
      figs = [["Sales (taxable value)", money(t.net.taxable), "taxable"], ["Tax on sales", money(sum(t.net)), "tax"], ["Tax credit on purchases (ITC)", money(sum(t.netItc)), "itc"],
        t.quarter ? ["To pay in cash, after PMT-06", money(t.payable), "cash"] : ["To pay in cash", money(sum(t.pay.cash)), "cash"]];
    }
  } catch (e) { figs = null; }
  const name = k.name, ledN = k.left.find((w) => /ledger/.test(w)), no2b = k.left.some((w) => /^2B/.test(w));
  const primary = k.st === "none" ? ["Bring " + monthName(ym).split(" ")[0] + " in from Tally", () => FC.go("import")]
    : k.comp ? (k.st === "check" ? ["Confirm " + ledN.replace(" to confirm", ""), () => TaxLed.go("gst")] : [(k.st === "filed" ? "See " : "File ") + name, k.open])
    : k.st === "filed" ? ["See " + name + " as filed", () => open(k.part, "summary")]
    : k.st === "differs" ? ["See the differences", () => open("filedcmp")]
    : k.errors ? ["Fix " + plural(k.errors, "thing"), () => open(k.part, "fix")]
    : ledN ? ["Confirm " + ledN.replace(" to confirm", ""), () => TaxLed.go("gst")]
    : no2b ? ["Get 2B", () => purchGo("2b", null, ym, reg)]
    : ["File " + name, () => open(k.part, "file")];
  return <section className={"gm-card st-" + k.st} data-month-card={k.part} data-card-state={k.st}>
    <div className="gm-card-head"><h3>{name}{k.optional && <small> optional</small>}{k.sub && <small>{" " + k.sub}</small>}</h3>
      {/* overdue said calmly; the red pill only once the figures are there to act on */}
      {k.due && <span className="gm-due" data-card-due={k.due}>{"Due " + day(k.due)}{k.overdue && (k.st === "ready" || k.st === "check"
        ? <span className="nl-pill gm-over" data-card-overdue="pill">Overdue</span> : <span data-card-overdue="calm">{" · overdue"}</span>)}</span>}</div>
    <p className="gm-status" data-card-status="">{k.words}</p>
    {k.left.length > 0 && <ul className="gm-left" data-card-left="">{k.left.map((w) => <li key={w}>{w}</li>)}</ul>}
    {figs === "wait" ? <p className="note" data-working="" role="status">{"Working out " + name + "…"}</p> : figs ? <Figs rows={figs} /> : null}
    <div className="gm-acts">
      <button className="btn small primary" data-card-primary="" onClick={primary[1]}>{primary[0]}</button>
      {k.comp && k.st !== "none" && k.st !== "filed" && <button className="linkbtn" data-card-open="" onClick={k.open}>{"Open " + name}</button>}
      {!k.comp && inB(ym) && <button className="linkbtn" data-card-open="" onClick={() => open(k.part, "summary")}>{"Open " + name}</button>}
      {inB(ym) && k.part === "r1" && <button className="linkbtn" data-card-link="details" onClick={() => open("r1", "details")}>Bills</button>}
      {inB(ym) && k.part === "r3b" && <button className="linkbtn" data-card-link="diff" onClick={() => purchGo("reco", "supplier", ym, reg)}>2B match</button>}
      {inB(ym) && k.part === "r3b" && <button className="linkbtn" data-card-link="r2b" onClick={() => purchGo("reco", "bill", ym, reg)}>2B bill by bill</button>}
    </div>
  </section>;
}

// the month-first page. grid: the year's grid (Gst.jsx's), shown under "Whole year"
export default function MonthFirst({ b, months, regs, parts, grid }) {
  useEffect(() => { autoAccept(b, "gst"); });
  const reg = S.gstReg || "", ym = S.gstYm || "", fy = GSTF.fyOf(ym), inB = booksHave(months);
  const ledN = TaxLed.pending(b, "gst").length, b2 = new Set(GST2B.all2b(reg).map((z) => z.ym)), has2b = (m) => b2.has(m);
  const info = workInfo(reg);
  const cardsOf = (m) => (GSTSet.typeOf(m, reg) === "comp" ? compCards(m, reg, inB, ledN) : [cardOf("r1", m, reg, inB, ledN, has2b), cardOf("r3b", m, reg, inB, ledN, has2b)]);
  const cards = cardsOf(ym), older = (info.older || []).filter((m) => m !== ym);
  const fys = Array.from(new Set(months.map((m) => GSTF.fyOf(m)).concat([fy]))).sort().reverse();
  const g = regs.find((x) => x.slice(0, 2) === reg) || "";
  const last = (S.books.meta || {}).to ? String(S.books.meta.to).slice(0, 8) : "";
  return <div className="gm" data-gst-month={ym}>
    <div className="gm-bar" data-gst-nlbar="">
      <div className="gm-title"><h2 data-gst-month-title="">{monthName(ym)}</h2>
        <span className="note">{(regs.length > 1 ? "" : g + " · ") + ({ monthly: "files every month", qrmp: "files every quarter (QRMP)", comp: "composition" }[GSTSet.typeOf(ym, reg)] || "")}</span></div>
      <span className="gm-grow" />
      {regs.length > 1 && <select aria-label="GSTIN" className="gm-sel" value={reg} onChange={(ev) => gstSetReg(ev.target.value)}>{regs.map((x) => <option key={x} value={x.slice(0, 2)}>{x}</option>)}</select>}
      <select aria-label="Financial year" className="gm-sel" data-gst-fy="" value={fy} onChange={(ev) => { const l = months.filter((m) => GSTF.fyOf(m) === ev.target.value); gstSetYm(l.length ? l[l.length - 1] : fyMonths(ev.target.value)[0]); }}>
        {fys.map((f) => <option key={f} value={f}>{f}</option>)}</select>
      <HelpButton />
      <GstMore parts={parts} />
    </div>
    <div role="group" className="gm-strip" aria-label="Months" data-month-strip={fy}>
      {fyMonths(fy).map((m) => { const s = monthState(cardsOf(m));
        return <button key={m} type="button" className={"gm-m dot-" + s} data-month={m} data-month-state={s} aria-current={m === ym ? "true" : undefined}
          aria-label={monthName(m) + ": " + DOT_WORDS[s]} title={monthName(m) + ": " + DOT_WORDS[s]} onClick={() => gstSetYm(m)}>
          <span className="gm-dot" aria-hidden="true" />{MON[+m.slice(4, 6) - 1].slice(0, 3)}</button>; })}
    </div>
    {!inB(ym) && last && <p className="note gm-notread" data-not-read="">{"Your books in FinCom end on " + fmtDate(tallyDate(last)) + ": bring " + monthName(ym) + " in from Tally to work out its returns."}</p>}
    {info.allFiled && ym === info.ym && <p className="note gm-calm" data-all-filed="">{"All filed — next due " + day(info.nextDue) + "."}</p>}
    {older.length > 0 && <p className="note gm-older" data-older-unfiled="">{"Also unfiled: "}{older.slice(0, 3).map((m, i) => <span key={m}>{i ? ", " : ""}<button className="linkbtn" data-older={m} onClick={() => gstSetYm(m)}>{MON[+m.slice(4, 6) - 1].slice(0, 3) + " " + m.slice(0, 4)}</button></span>)}{older.length > 3 ? " and " + (older.length - 3) + " more" : ""}</p>}
    <div className="gm-cards">{cards.map((k) => <Card key={k.part} k={k} ym={ym} reg={reg} inB={inB} />)}</div>
    <div className="gm-key" aria-label="Colours">{["filed", "ready", "check", "bad", "none"].map((s) => <span key={s} className={"dot-" + s}><span className="gm-dot" aria-hidden="true" />{DOT_WORDS[s]}</span>)}</div>
    <details className="gm-year" data-gst-whole="" open={!!S.gstWhole} onToggle={(ev) => { const o = ev.currentTarget.open; if (o !== !!S.gstWhole) { S.gstWhole = o; render(); } }}>
      <summary data-gst-whole-toggle="">{"Whole year " + fy}</summary>
      {S.gstWhole ? grid : null}
    </details>
  </div>;
}
