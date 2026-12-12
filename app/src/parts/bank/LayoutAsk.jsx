// "Show FinCom the columns": one screen, opened when no reading of an uploaded PDF statement ties (b.layoutAsks, a queue set by
// BankLayout.judge, app/src/lib/bankLayout.js). The first page is drawn; the person picks a column name and clicks (or
// drags across) that column on the page; the first 10 lines read by the columns marked are shown with whether the
// balance adds up; Import reads the statement by them, and the layout is kept for the firm (Settings › Bank, "Statement
// layouts FinCom learned").
import { useEffect, useMemo, useRef, useState } from "react";
import { BankLayout, linesOf } from "../../lib/bankLayout.js";
import "./layoutAsk.css";
/* global B, CO, render, ensurePdfJs, openPdfDoc, statementMeta, bankDate, MONEY_TOKEN, DATE_TOKEN, fmtDate */

const TWO = [["date", "Date"], ["narr", "Narration"], ["debit", "Debit (money out)"], ["credit", "Credit (money in)"], ["balance", "Balance"]];
const ONE = [["date", "Date"], ["narr", "Narration"], ["amount", "Amount"], ["drcr", "Dr / Cr (if shown)"], ["balance", "Balance"]];
const OPTIONAL = new Set(["drcr"]);
const kindOf = (s) => (MONEY_TOKEN.test(String(s).replace(/\s/g, "")) ? "m" : DATE_TOKEN.test(String(s)) || bankDate(String(s)) ? "d" : "t");
const amt = (v) => (v ? Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");

// the column under a click: the word clicked, widened by the words of its kind straight above and below it
function snap(items, x, y) {
  const hit = items.find((it) => x >= it.x - 1 && x <= it.x + it.w + 1 && y >= it.y - 2 && y <= it.y + it.h + 2);
  if (!hit) return [x - 12, x + 12];
  const k = kindOf(hit.s);
  let r = [hit.x, hit.x + hit.w];
  for (let i = 0; i < 3; i++) items.forEach((it) => { if (kindOf(it.s) === k && it.x < r[1] && it.x + it.w > r[0] && it.s.length < 60) r = [Math.min(r[0], it.x), Math.max(r[1], it.x + it.w)]; });
  return r;
}

// the asks waiting (one per file uploaded), the first shown; the others follow, each in turn
// a range dragged across, widened to the right edges of the words it takes in (amounts are right-aligned: a drag that stops
// short of their ends still takes them whole)
function widen(items, r) {
  let z = r[1];
  items.forEach((it) => { const ov = Math.min(it.x + it.w, r[1]) - Math.max(it.x, r[0]); if (it.w > 0 && it.x >= r[0] - 2 && ov >= it.w * 0.5 && it.s.length < 60) z = Math.max(z, it.x + it.w); });
  return [r[0], z];
}

export default function LayoutAsk({ b }) {
  const list = (b && b.layoutAsks) || [], ask = list[0];
  if (!ask) return null;
  return <Ask key={ask.seq} b={b} ask={ask} more={list.length - 1} />;
}

function Ask({ b, ask, more }) {
  const { file, pages } = ask;
  const cv = useRef(null), [size, setSize] = useState(null), [one, setOne] = useState(false);
  const [cols, setCols] = useState({}), [firstY, setFirstY] = useState(null), [active, setActive] = useState("date"), [drag, setDrag] = useState(null);
  const fields = one ? ONE : TWO;
  const items = useMemo(() => linesOf((pages[0] && pages[0].items) || []).flatMap((l) => l.items), [pages]);
  // the first page drawn
  useEffect(() => {
    let gone = false, doc = null;
    (async () => {
      try {
        await ensurePdfJs();
        doc = await openPdfDoc(new Uint8Array(await file.arrayBuffer()));
        const pg = await doc.getPage(1), vp1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 2 }), c = cv.current;
        if (gone || !c) return;
        c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: g, viewport: vp }).promise;
        if (!gone) setSize({ w: vp1.width, h: vp1.height });
      } catch (e) { if (!gone) setSize({ w: (pages[0] && pages[0].w) || 595, h: 842, failed: true }); }
      finally { if (doc) try { doc.destroy(); } catch (e) { /* gone */ } }
    })();
    return () => { gone = true; };
  }, [file]);

  const need = fields.filter(([k]) => !OPTIONAL.has(k)).map(([k]) => k), ready = need.every((k) => cols[k]);
  const used = useMemo(() => { const c = {}; fields.forEach(([k]) => { if (cols[k]) c[k] = cols[k]; }); return c; }, [cols, one]);
  const meta = useMemo(() => statementMeta(((pages[0] && pages[0].items) || []).map((it) => it.s)), [pages]);
  const plan = useMemo(() => (ready && size ? BankLayout.learn(pages, used, firstY, meta) : null), [ready, size, used, firstY]);
  const read = useMemo(() => (plan ? BankLayout.readWith(pages, Object.assign({}, plan, { firstY })) : null), [plan]);
  const v = read ? BankLayout.verdict(read) : null;

  const at = (ev) => { const r = cv.current.getBoundingClientRect(); return { x: (ev.clientX - r.left) / r.width * size.w, y: size.h - (ev.clientY - r.top) / r.height * size.h }; };
  const down = (ev) => { if (!size) return; ev.preventDefault(); const p = at(ev); setDrag({ x0: p.x, x1: p.x, y: p.y }); try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch (e) { /* mouse */ } };
  const move = (ev) => { if (drag) setDrag(Object.assign({}, drag, { x1: at(ev).x })); };
  const up = (ev) => {
    if (!drag) return;
    const p = at(ev), d = drag; setDrag(null);
    if (active === "first") {
      // the line with a date nearest the click
      const lines = linesOf((pages[0] && pages[0].items) || []).filter((l) => l.items.some((it) => kindOf(it.s) === "d"));
      const l = lines.sort((a, b) => Math.abs(a.y - p.y) - Math.abs(b.y - p.y))[0];
      if (l) setFirstY(l.y);
      setActive(next(cols, "first"));
      return;
    }
    const r = Math.abs(p.x - d.x0) < 4 ? snap(items, p.x, p.y) : widen(items, [Math.min(d.x0, p.x), Math.max(d.x0, p.x)]);
    const c = Object.assign({}, cols, { [active]: r });
    setCols(c); setActive(next(c, active));
  };
  const next = (c, was) => { const order = fields.map(([k]) => k); const i = order.indexOf(was); return order.slice(i + 1).concat(order.slice(0, i + 1)).find((k) => !c[k] && !OPTIONAL.has(k)) || was; };
  const close = () => { BankLayout.done(b, ask); render(); };
  const doImport = () => {
    if (!plan || !read || !read.rows.length) return;
    // kept for the firm only when the balance adds up by these columns (never a layout that reads wrongly), and only by
    // someone who may change the firm's data
    if (!v.bad) BankLayout.keepLayout(plan);
    BankLayout.done(b, ask); render();
    // read now, or once the statement being read has ended
    BankLayout.importWith(b, file, Object.assign({}, plan, { firstY }));
  };
  const nameOf = (k) => (k === "first" ? "First transaction line" : (fields.find((f) => f[0] === k) || ["", k])[1]);
  const band = (k, r) => r && size && <div key={k} className={"bl-band bl-" + k} data-bl-band={k} style={{ left: (r[0] / size.w * 100) + "%", width: (Math.max(1, r[1] - r[0]) / size.w * 100) + "%" }}><span>{nameOf(k)}</span></div>;
  const shown = read ? read.rows.slice(0, 10) : [];

  return <div className="bl-back" data-bl-ask="" role="dialog" aria-modal="true" aria-labelledby="blTitle">
    <div className="bl-panel">
      <div className="bl-head"><h2 id="blTitle">Show FinCom the columns</h2><button type="button" className="icon" aria-label="Close" onClick={close}>✕</button></div>
      <p className="bl-lead">{ask.stale ? "This bank’s layout looks different from the one FinCom learned, and " : "FinCom could not make the balances add up in " + file.name + ", so "}
        {ask.stale ? "the balances in " + file.name + " do not add up. " : ""}nothing was added yet. Pick a column name, then click that column on the page (or drag across it). FinCom remembers this layout for every client of the firm.</p>
      <div className="bl-steps" role="group" aria-label="Columns">
        {fields.map(([k, w]) => <button key={k} type="button" data-bl-field={k} className={"bl-step" + (active === k ? " on" : "") + (cols[k] ? " done" : "")} aria-pressed={active === k} onClick={() => setActive(k)}>{cols[k] ? "✓ " : ""}{w}</button>)}
        <button type="button" data-bl-field="first" className={"bl-step opt" + (active === "first" ? " on" : "") + (firstY != null ? " done" : "")} aria-pressed={active === "first"} onClick={() => setActive("first")}>{firstY != null ? "✓ " : ""}First transaction line (optional)</button>
        <label className="bl-one"><input type="checkbox" data-bl-one="" checked={one} onChange={(e) => { setOne(e.target.checked); setActive("date"); }} /> One Amount column with Dr / Cr</label>
      </div>
      <p className="bl-now" data-bl-now={active}>{active === "first" ? "Click the first transaction line on the page." : "Now click the " + nameOf(active) + " column on the page."}</p>
      <div className="bl-page" data-bl-page="" data-pw={size ? size.w : ""} data-ph={size ? size.h : ""}>
        <canvas ref={cv} data-bl-canvas="" />
        <div className="bl-marks" onPointerDown={down} onPointerMove={move} onPointerUp={up}>
          {fields.map(([k]) => band(k, cols[k]))}
          {drag && Math.abs(drag.x1 - drag.x0) >= 4 && band("drag", [Math.min(drag.x0, drag.x1), Math.max(drag.x0, drag.x1)])}
          {firstY != null && size && <div className="bl-first" style={{ top: ((size.h - firstY - 10) / size.h * 100) + "%" }}><span>First line</span></div>}
        </div>
        {!size && <p className="note bl-wait">Drawing the first page…</p>}
      </div>
      {read && <div className="bl-preview" data-bl-preview="" data-bl-n={read.rows.length} data-bl-ties={v.bad ? "0" : "1"}>
        <p className={v.bad ? "bl-tie no" : "bl-tie"} data-bl-tie="">{!read.rows.length ? "No lines were read with these columns. Check the Date column." : !v.bad ? "✓ The balance adds up on " + (v.tied === v.withBal ? "all " + v.tied : v.tied + " of " + v.withBal) + " lines." : "The balance does not add up on " + (v.withBal - v.tied) + " of " + v.withBal + " lines. Check the columns marked."}</p>
        {shown.length > 0 && <div className="bl-tbl"><table className="data"><thead><tr><th>Date</th><th>Narration</th><th className="n">Debit</th><th className="n">Credit</th><th className="n">Balance</th></tr></thead>
          <tbody>{shown.map((r, i) => <tr key={i} data-bl-row={i}><td>{typeof fmtDate === "function" ? fmtDate(r.date) : r.date}</td><td className="bl-nr">{r.narr}</td><td className="n">{amt(r.debit)}</td><td className="n">{amt(r.credit)}</td><td className="n">{r.balance == null ? "" : amt(r.balance) || "0.00"}</td></tr>)}</tbody></table>
          {read.rows.length > 10 && <p className="note">{"First 10 of " + read.rows.length + " lines."}</p>}</div>}
      </div>}
      <div className="bl-foot">
        <button type="button" className="btn primary" data-bl-import="" disabled={!read || !read.rows.length} onClick={doImport}>{read && read.rows.length ? "Import " + read.rows.length + " lines" : "Import"}</button>
        <button type="button" className="btn" onClick={close}>Cancel</button>
        {read && v.bad && read.rows.length > 0 && <span className="note">The layout is kept only once the balance adds up.</span>}
        {read && !v.bad && !BankLayout.canWrite() && <span className="note">You can read this statement; only the firm’s owner or staff can keep the layout.</span>}
        {more > 0 && <span className="note" data-bl-more={more}>{more === 1 ? "One more file waits for its columns." : more + " more files wait for their columns."}</span>}
      </div>
    </div>
  </div>;
}
