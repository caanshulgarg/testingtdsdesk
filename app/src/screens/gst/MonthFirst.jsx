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

// THE month to work on for a GSTIN ("" when its filing type has no monthly or quarterly GSTR-1 and 3B: composition)
export function monthToWork(reg, today) {
  const t = today || todayIso(), near = addDays(t, 7), cands = [];
  for (let i = 0, m = prevYm(t.slice(0, 4) + t.slice(5, 7)); i < 15; i++, m = prevYm(m)) {
    if (!GSTF.files(m, reg)) continue;
    const d = [GSTF.due(m, "r1", reg), GSTF.due(m, "r3b", reg)].filter(Boolean).sort()[0];
    if (d && d <= near) cands.push(m);
  }
  if (!cands.length) return "";
  cands.sort();
  const last = cands[cands.length - 1], fy = GSTF.fyOf(last);
  const from = String((typeof CO === "function" && CO() || {}).trackFrom || ""), start = typeof DueList === "object" ? DueList.gstStart(S.books, reg) : "";
  // the year before too once FinCom keeps its filings (as Smart.gstDue): in April and May its March is still due
  const kept = {}, tracked = (f) => (f in kept ? kept[f] : (kept[f] = fyMonths(f).some((m) => isFiled(reg, "r1", m) || isFiled(reg, "r3b", m))));
  const list = cands.filter((m) => (GSTF.fyOf(m) === fy || tracked(GSTF.fyOf(m))) && (!start || m >= start) && (!from || nextYm(m) >= from));
  const open = list.find((m) => !(isFiled(reg, "r1", m) && isFiled(reg, "r3b", m)));
  if (open) return open;
  if (!list.length) return last;
  // all filed up to now: the next month that files
  let n = nextYm(last);
  for (let i = 0; i < 3 && !GSTF.files(n, reg); i++) n = nextYm(n);
  return n;
}

// what one return of a month needs, in plain words. part: r1 | r3b. ledN: the GST ledgers still to confirm.
export function cardOf(part, ym, reg, inB, ledN, has2b) {
  const quarterly = GSTSet.typeOf(ym, reg) === "qrmp", qEnd = GSTSet.isQEnd(ym);
  const form = part === "r1" ? (quarterly && !qEnd ? "iff" : "r1") : "r3b";
  const name = { r1: "GSTR-1", iff: "IFF", r3b: "GSTR-3B" }[form];
  if (part === "r3b" && quarterly && !qEnd) return { part, form, name, skip: true, qEnd: GSTSet.qEnd(ym) };
  const c = status(reg, form, ym, inB(ym), GSTCMP.month(ym, reg));
  const due = GSTF.due(ym, form, reg), left = [];
  const on = GSTV.filedOn(reg, form, ym) || ((GSTV.copies(reg, form, ym)[0] || {}).arnDate) || "";
  let st;
  if (c.st === "filed") st = "filed";
  else if (c.st === "bad" && !c.errors) st = "differs";
  else if (c.st === "none") st = "none";
  else {
    if (c.errors) left.push(plural(c.n, "thing") + " to fix");
    if (ledN) left.push(plural(ledN, "ledger") + " to confirm");
    if (form === "r3b" && (((S.books.itcBasis || {})[reg]) || "2b") === "2b") {
      const qm = quarterly ? [prevYm(prevYm(ym)), prevYm(ym), ym] : [ym], miss = qm.filter((m) => !has2b(m));
      if (miss.length) left.push("2B not fetched" + (qm.length > 1 ? " for " + plural(miss.length, "month") : ""));
    }
    st = left.length ? "check" : "ready";
  }
  const words = st === "filed" ? "Filed on " + onDay(on) : st === "differs" ? (on ? "Filed on " + onDay(on) : "Filed") + " — differs from your books"
    : st === "none" ? "Not started" : st === "check" ? "Figures from your books — check them" : "Ready to file";
  return { part, form, name, st, words, c, due, left, errors: c.errors ? c.n : 0, optional: form === "iff", overdue: st !== "filed" && st !== "differs" && form !== "iff" && !!due && due < todayIso() };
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
const PLAIN = { qtr: "This quarter", r1: "GSTR-1", r3b: "GSTR-3B", inreg: "Purchases with GST (input register)", r2b: "2B matching, bill by bill", itcfinal: "Credit to claim in GSTR-3B",
  adv: "Advances received", rev: "Credit reversals", amend: "Amendments to filed GSTR-1", g9: "GSTR-9 (the year)", g9c: "GSTR-9C (the year)", filedcmp: "Filed returns against FinCom",
  recon: "Filed returns against the books", vault: "Returns filed (portal copies)", notices: "Notices", cmp08: "CMP-08", gstr4: "GSTR-4" };
// More: everything of the GST page that is not the month's two cards
export function GstMore({ parts, noBooks, label = "More" }) {
  const items = parts.map(([id, l]) => [PLAIN[id] || l, () => gstPartGo(id), { "data-more-part": id }])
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
  let figs = null;
  if (inB(ym)) try {
    if (k.part === "r1") {
      const g = GSTR.one(ym, reg), x = g.total;
      figs = [["Sales (taxable value)", money(x.taxable), "taxable"], ["Tax on sales", money(x.igst + x.cgst + x.sgst + num(x.cess)), "tax"], ["Bills and notes", String(x.n), "docs"]];
    } else if (!GSTR.workReady(ym, reg)) figs = "wait";
    else {
      const t = GSTR.threeBShown(ym, reg), H = ["igst", "cgst", "sgst", "cess"], sum = (o) => H.reduce((a, h) => a + num((o || {})[h]), 0);
      figs = [["Sales (taxable value)", money(t.net.taxable), "taxable"], ["Tax on sales", money(sum(t.net)), "tax"], ["Tax credit on purchases (ITC)", money(sum(t.netItc)), "itc"], ["To pay in cash", money(sum(t.pay.cash)), "cash"]];
    }
  } catch (e) { figs = null; }
  const name = k.name, ledN = k.left.find((w) => /ledger/.test(w)), no2b = k.left.some((w) => /^2B/.test(w));
  const primary = k.st === "none" ? ["Bring " + monthName(ym).split(" ")[0] + " in from Tally", () => FC.go("import")]
    : k.st === "filed" ? ["See " + name + " as filed", () => open(k.part, "summary")]
    : k.st === "differs" ? ["See the differences", () => open("filedcmp")]
    : k.errors ? ["Fix " + plural(k.errors, "thing"), () => open(k.part, "fix")]
    : ledN ? ["Confirm " + ledN.replace(" to confirm", ""), () => TaxLed.go("gst")]
    : no2b ? ["Get 2B", () => open("r2b")]
    : ["File " + name, () => open(k.part, "file")];
  return <section className={"gm-card st-" + k.st} data-month-card={k.part} data-card-state={k.st}>
    <div className="gm-card-head"><h3>{name}{k.optional && <small> optional</small>}</h3>
      {k.due && <span className="gm-due" data-card-due={k.due}>{"Due " + day(k.due)}{k.overdue && <span className="nl-pill gm-over" data-card-overdue="">Overdue</span>}</span>}</div>
    <p className="gm-status" data-card-status="">{k.words}</p>
    {k.left.length > 0 && <ul className="gm-left" data-card-left="">{k.left.map((w) => <li key={w}>{w}</li>)}</ul>}
    {figs === "wait" ? <p className="note" data-working="" role="status">{"Working out " + name + "…"}</p> : figs ? <Figs rows={figs} /> : null}
    <div className="gm-acts">
      <button className="btn small primary" data-card-primary="" onClick={primary[1]}>{primary[0]}</button>
      {inB(ym) && <button className="linkbtn" data-card-open="" onClick={() => open(k.part, "summary")}>{"Open " + name}</button>}
      {inB(ym) && k.part === "r1" && <button className="linkbtn" data-card-link="details" onClick={() => open("r1", "details")}>Bills</button>}
      {inB(ym) && k.part === "r3b" && <button className="linkbtn" data-card-link="diff" onClick={() => open("r3b", "diff")}>2B match</button>}
      {inB(ym) && k.part === "r3b" && <button className="linkbtn" data-card-link="r2b" onClick={() => open("r2b")}>2B bill by bill</button>}
    </div>
  </section>;
}

// the month-first page. grid: the year's grid (Gst.jsx's), shown under "Whole year"
export default function MonthFirst({ b, months, regs, parts, grid }) {
  useEffect(() => { autoAccept(b, "gst"); });
  const reg = S.gstReg || "", ym = S.gstYm || "", fy = GSTF.fyOf(ym), inB = booksHave(months);
  const ledN = TaxLed.pending(b, "gst").length, b2 = new Set(GST2B.all2b(reg).map((z) => z.ym)), has2b = (m) => b2.has(m);
  const cards = [cardOf("r1", ym, reg, inB, ledN, has2b), cardOf("r3b", ym, reg, inB, ledN, has2b)];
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
      {fyMonths(fy).map((m) => { const s = monthState([cardOf("r1", m, reg, inB, ledN, has2b), cardOf("r3b", m, reg, inB, ledN, has2b)]);
        return <button key={m} type="button" className={"gm-m dot-" + s} data-month={m} data-month-state={s} aria-current={m === ym ? "true" : undefined}
          aria-label={monthName(m) + ": " + DOT_WORDS[s]} title={monthName(m) + ": " + DOT_WORDS[s]} onClick={() => gstSetYm(m)}>
          <span className="gm-dot" aria-hidden="true" />{MON[+m.slice(4, 6) - 1].slice(0, 3)}</button>; })}
    </div>
    {!inB(ym) && last && <p className="note gm-notread" data-not-read="">{"Your books in FinCom end on " + fmtDate(tallyDate(last)) + ": bring " + monthName(ym) + " in from Tally to work out its returns."}</p>}
    <div className="gm-cards">{cards.map((k) => <Card key={k.part} k={k} ym={ym} reg={reg} inB={inB} />)}</div>
    <div className="gm-key" aria-label="Colours">{["filed", "ready", "check", "bad", "none"].map((s) => <span key={s} className={"dot-" + s}><span className="gm-dot" aria-hidden="true" />{DOT_WORDS[s]}</span>)}</div>
    <details className="gm-year" data-gst-whole="" open={!!S.gstWhole} onToggle={(ev) => { const o = ev.currentTarget.open; if (o !== !!S.gstWhole) { S.gstWhole = o; render(); } }}>
      <summary data-gst-whole-toggle="">{"Whole year " + fy}</summary>
      {S.gstWhole ? grid : null}
    </details>
  </div>;
}
