// The problem table: one compact table for every posting page's problem tab (next-problem-table, 18-Dec-2026; the owner of
// the cards it replaces: "very pathetic.. pls see and have actual query with proper column"). Columns:
//   tick | Date | Voucher type | Party / narration | Bill or voucher no. | Amount | Problem | Sub problem | What to do | Action
// Problem is the main reason (Duplicate of an entry already in Tally / Refused by Tally / Held in Tally's Import Exceptions /
// Stuck); Sub problem a few plain words; What to do one sentence; Action one button that fits the case and a small menu
// for the rest. Tally's own words, the posting's id and the computer (by its FinCom label) are under Details, one row
// below, closed until asked. Above it: the counts by Problem (each one a filter), a search and the bulk actions on the
// rows ticked. Sorted by any column. Phone width: each row is a small block (no page scroll sideways).
// Callers: parts/NotThrough.jsx (Didn't go through, every page) and screens/Post.jsx (Purchase › Problem). A lazy chunk
// (it comes with them), never in the app's first file. Rules: lib/problemTable.js.
import { useState } from "react";
import { MAIN, MAIN_ORDER, countsOf, viewOf } from "../lib/problemTable.js";
/* global money, fmtDate, toast */

const G = globalThis;
const fn = (n) => typeof G[n] === "function";
const amt = (n) => (fn("money") ? money(Math.abs(Number(n) || 0)) : String(n));
const day = (d) => (d && fn("fmtDate") ? fmtDate(String(d).slice(0, 10)) : String(d || ""));
const LIMIT = 200;

// one action: {label, run, attr, danger, disabled, title} or a node of the caller's own
function Act({ a, cls, onDone }) {
  const [busy, setBusy] = useState(false);
  if (!a) return null;
  if (!a.label && !a.run) return a;
  const go = (ev) => {
    const d = ev.currentTarget.closest("details"); if (d) d.open = false;
    if (!a.run) return;
    setBusy(true);
    Promise.resolve().then(a.run).catch((e) => { if (fn("toast")) toast(String((e && e.message) || e)); }).finally(() => { setBusy(false); if (onDone) onDone(); });
  };
  return <button type="button" className={cls + (a.danger ? " danger" : "")} disabled={busy || !!a.disabled} title={a.title || undefined} onClick={go} {...(a.attr || {})}>{busy ? "Working…" : a.label}</button>;
}
function Menu({ list }) {
  const items = (list || []).filter(Boolean);
  if (!items.length) return null;
  return <details className="pt-menu" data-pt-menu=""><summary className="btn small" aria-label="More actions" title="More actions">More</summary>
    <div className="pt-menu-list" role="menu">{items.map((a, i) => <Act key={i} a={a} cls="pt-mi" />)}</div></details>;
}

const HEAD = [["date", "Date"], ["vtype", "Voucher type"], ["party", "Party / narration"], ["no", "Bill or voucher no."], ["amount", "Amount", "n"], ["main", "Problem"], ["sub", "Sub problem"], ["", "What to do"], ["", "Action"]];

// items: [{key, date, vtype, party, narr, no, amount, dr, main, subWords, todo, eta (a grey line under it), tag, primary, menu, details: [[label, text]],
//   tick (may be ticked), rowAttrs, tickAttrs}]; closed: the Closed list (Problem = closed as, What to do = the note);
// bulk: [{label(n), run(selected items), attr, danger, any (shown with nothing ticked too)}]; tick: the tick column shown
export function ProblemTable({ id, items, closed, bulk, tick, help, top, foot, empty, allAttrs, searchAttrs, label }) {
  const [q, setQ] = useState(""), [main, setMain] = useState(""), [sort, setSort] = useState({ k: "date", d: "" });
  const [sel, setSel] = useState(() => new Set()), [open, setOpen] = useState(() => new Set()), [lim, setLim] = useState(LIMIT);
  const all = items || [], c = countsOf(all);
  const list = viewOf(all, { q, main, sort: sort.k, dir: sort.d }), shown = list.length > lim ? list.slice(0, lim) : list;
  const can = tick ? list.filter((it) => it.tick) : [];
  const picked = can.filter((it) => sel.has(it.key));
  const allOn = can.length > 0 && can.every((it) => sel.has(it.key));
  const pick = (keys, on) => { const n = new Set(sel); keys.forEach((k) => (on ? n.add(k) : n.delete(k))); setSel(n); };
  const flip = (k) => { const n = new Set(open); if (n.has(k)) n.delete(k); else n.add(k); setOpen(n); };
  const by = (k) => setSort(sort.k === k ? { k, d: (sort.d || (k === "date" ? "desc" : "asc")) === "asc" ? "desc" : "asc" } : { k, d: k === "date" ? "desc" : "asc" });
  const aria = (k) => (sort.k !== k ? "none" : (sort.d || (k === "date" ? "desc" : "asc")) === "asc" ? "ascending" : "descending");
  const cols = HEAD.length + (tick ? 1 : 0);
  return <section className="pt" data-pt={id || ""} data-pt-n={all.length} data-pt-shown={list.length} aria-label={label || "Problems"}>
    {help && <p className="note pt-help">{help}</p>}
    {top}
    {!closed && all.length > 0 && <div className="pt-sum" role="group" aria-label="Filter by problem" data-pt-sum="">
      <button type="button" className={"pt-chip" + (main ? "" : " on")} aria-pressed={!main} data-pt-filter="" onClick={() => setMain("")}>All <b>{c.all}</b></button>
      {MAIN_ORDER.map((k) => <button type="button" key={k} className={"pt-chip " + (MAIN[k].tone || "") + (main === k ? " on" : "")} aria-pressed={main === k} data-pt-filter={k} data-pt-count={c[k]}
        disabled={!c[k] && main !== k} onClick={() => setMain(main === k ? "" : k)}>{MAIN[k].short} <b>{c[k]}</b></button>)}
    </div>}
    {(all.length > 0 || q) && <div className="pt-bar">
      <input type="search" className="pt-q" placeholder="Search: party, number, amount, problem" aria-label="Search these entries" value={q} onChange={(ev) => setQ(ev.target.value)} data-pt-search="" {...(searchAttrs || {})} />
      {(bulk || []).filter((b) => b && (b.any || can.length)).map((b, i) => {
        const on = picked.length ? picked : b.any ? list : [];
        return <button type="button" key={i} className={"btn small" + (b.danger ? " danger" : "")} disabled={!on.length || (!!b.off && b.off(on))} {...(typeof b.attr === "function" ? b.attr(picked.length, on) : b.attr || {})}
          onClick={() => { Promise.resolve(b.run(on, list.filter((it) => !shown.includes(it) && on.includes(it)).length)).finally(() => setSel(new Set())); }}>{b.label(picked.length, on.length, on)}</button>;
      })}
    </div>}
    {list.length ? <div className="pt-wrap"><table className="data lt nocards pt-table" data-pt-table="">
      <thead><tr>
        {tick && <th className="pt-c-tick"><input type="checkbox" aria-label="Select all" checked={allOn} disabled={!can.length} onChange={(ev) => pick(can.map((it) => it.key), ev.target.checked)} {...(allAttrs || {})} /></th>}
        {HEAD.map(([k, w, cl], i) => { const t = !closed ? w : k === "main" ? "Closed as" : k === "sub" ? "When" : i === 7 ? "Note" : w;
          return <th key={i} className={"pt-h-" + (k || (i === 7 ? "todo" : "act")) + (cl ? " " + cl : "")} aria-sort={k ? aria(k) : undefined}>
            {k ? <button type="button" className="pt-sort" data-pt-sort={k} onClick={() => by(k)}>{t}<span aria-hidden="true">{sort.k === k ? (aria(k) === "ascending" ? " ↑" : " ↓") : ""}</span></button> : t}</th>; })}
      </tr></thead>
      <tbody>{shown.map((it) => {
        const ra = it.rowAttrs || {}, m = MAIN[it.main] || {}, op = open.has(it.key), det = (it.details || []).filter((d) => d && d[1]);
        return [<tr key={it.key} className={"pt-row" + (op ? " pt-open" : "")} data-pt-row={it.key} data-pt-main={it.main} {...ra}>
          {tick && <td className="pt-c-tick">{it.tick && <input type="checkbox" aria-label={"Select " + (it.party || it.no || it.key)} checked={sel.has(it.key)} onChange={(ev) => pick([it.key], ev.target.checked)} {...(it.tickAttrs || {})} />}</td>}
          <td className="pt-c-date" data-label="Date">{it.dateWords || day(it.date)}</td>
          <td className="pt-c-vtype" data-label="Type">{it.vtype}</td>
          <td className="pt-c-party" data-label="Party">{tick && it.tick && <input type="checkbox" className="pt-tick-m" aria-label={"Select " + (it.party || it.no || it.key)} checked={sel.has(it.key)} onChange={(ev) => pick([it.key], ev.target.checked)} />}{it.tag && <span className="tag pt-tag">{it.tag}</span>}<span className="pt-party" title={[it.party, it.narr].filter(Boolean).join(" · ")}>{it.party}</span>
            {it.narr && <span className="pt-narr">{it.narr}</span>}</td>
          <td className="pt-c-no" data-label="No.">{it.no}</td>
          <td className="pt-c-amount n" data-label="Amount">{it.amount ? amt(it.amount) : ""}{it.dr != null && it.amount ? <span className="muted">{it.dr ? " Dr" : " Cr"}</span> : null}</td>
          <td className="pt-c-main" data-label="Problem">{closed ? <span className="tag">{it.mainWords}</span> : <span className={"tag " + (m.tone || "")} title={m.words} data-pt-problem={it.main}>{m.short || it.main}</span>}</td>
          <td className="pt-c-sub" data-label="Sub problem" data-pt-sub="">{it.subWords}</td>
          <td className="pt-c-todo" data-label={closed ? "Note" : "What to do"} {...(it.todoAttrs || {})}>{it.todo}{it.eta && <span className="pt-eta" data-pt-eta="">{it.eta}</span>}</td>
          <td className="pt-c-act"><span className="pt-acts">
            <Act a={it.primary} cls="btn small primary pt-primary" />
            <Act a={it.second} cls="btn small pt-primary" />
            <Menu list={it.menu} />
            {det.length > 0 && <button type="button" className="linkbtn pt-det-btn" aria-expanded={op} data-pt-details={it.key} {...(it.detAttrs || {})} onClick={() => flip(it.key)}>{op ? "Hide details" : "Details"}</button>}
          </span></td>
        </tr>, op && det.length > 0 && <tr key={it.key + ":d"} className="pt-details" data-pt-details-row={it.key}><td colSpan={cols}><dl>
          {det.map(([k, v], i) => <div key={i} className="pt-det"><dt>{k}</dt><dd>{v}</dd></div>)}</dl></td></tr>];
      })}</tbody>
    </table>{shown.length < list.length && <p className="note"><button type="button" className="linkbtn" data-pt-more="" onClick={() => setLim(lim + LIMIT)}>{"Show " + LIMIT + " more (" + shown.length + " of " + list.length + " shown)"}</button></p>}</div>
      : <p className="note" data-pt-empty="">{q || main ? "Nothing here matches." : empty || "Nothing here."}</p>}
    {foot}
    <style>{CSS}</style>
  </section>;
}

const CSS = ".pt{margin:4px 0 12px;min-width:0;max-width:100%}.pt-help{margin:0 0 8px;overflow-wrap:anywhere}" +
  ".pt-sum{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}.pt-chip{border:1px solid var(--line,#d9dde3);background:var(--card,#fff);color:inherit;border-radius:999px;padding:3px 10px;font-size:12.5px;cursor:pointer;line-height:1.5}" +
  ".pt-chip b{font-weight:600;margin-left:2px}.pt-chip.on{border-color:var(--accent,#2563eb);box-shadow:inset 0 0 0 1px var(--accent,#2563eb)}.pt-chip:disabled{opacity:.55;cursor:default}.pt-chip.bad b{color:var(--bad,#b42318)}.pt-chip.warn b{color:var(--warn,#b54708)}" +
  ".pt-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 8px}.pt-q{flex:1 1 220px;max-width:360px;min-width:0}" +
  ".pt-wrap{max-width:100%;overflow-x:auto}.pt-table{width:100%;font-size:12.5px;border-collapse:collapse}.pt-table th{white-space:nowrap;font-size:12px}.pt-table td{vertical-align:top;padding:6px 6px}" +
  ".pt-sort{background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer;font-weight:600}.pt-c-tick{width:24px}.pt-c-date{white-space:nowrap}.pt-c-vtype{white-space:nowrap}" +
  ".pt-c-party{min-width:110px;max-width:210px}.pt-party{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}" +
  ".pt-narr{display:block;color:var(--muted,#6b7280);font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:210px}.pt-tag{margin-right:4px}" +
  ".pt-c-no{max-width:96px;overflow-wrap:anywhere}.pt-c-amount{white-space:nowrap}.pt-c-main .tag{white-space:nowrap}.pt-c-sub{min-width:96px;max-width:150px}.pt-c-todo{min-width:140px;max-width:230px;color:var(--text,#1f2937)}.pt-eta{display:block;margin-top:4px;color:var(--muted,#6b7280);font-size:12px}" +
  ".pt-c-act{width:1%;min-width:120px;max-width:170px}.pt-table th.pt-h-act{width:1%}" +
  ".pt-tick-m{display:none}.pt-acts{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;position:relative}.pt-primary{white-space:normal;text-align:left;line-height:1.25;max-width:170px}.pt-det-btn{font-size:12px;flex-basis:100%;text-align:left}" +
  ".pt-menu{position:relative}.pt-menu>summary{list-style:none;cursor:pointer}.pt-menu>summary::-webkit-details-marker{display:none}" +
  ".pt-menu-list{position:absolute;right:0;z-index:30;min-width:200px;background:var(--card,#fff);border:1px solid var(--line,#d9dde3);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.14);padding:4px;display:flex;flex-direction:column}" +
  ".pt-mi{background:none;border:0;text-align:left;padding:7px 10px;border-radius:6px;font:inherit;font-size:13px;color:inherit;cursor:pointer;white-space:normal}.pt-mi:hover{background:var(--hover,#f2f4f7)}.pt-mi.danger{color:var(--bad,#b42318)}.pt-mi:disabled{opacity:.5;cursor:default}" +
  ".pt-details td{background:var(--soft,#f8fafc);padding:6px 10px 10px}.pt-details dl{margin:0;display:grid;grid-template-columns:max-content 1fr;gap:3px 12px;font-size:12px}.pt-det{display:contents}.pt-det dt{color:var(--muted,#6b7280)}.pt-det dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}" +
  "@media (max-width:760px){.pt-wrap{overflow-x:visible}#app .pt-table thead{display:none}#app .pt-table,#app .pt-table tbody{display:block;width:100%}" +
  "#app .pt-table tr.pt-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 8px;position:relative;padding:9px 0;border-top:1px solid var(--line,#e5e7eb);width:100%;box-sizing:border-box}" +
  "#app .pt-table tr.pt-row>td{display:block;padding:0;border:0;max-width:none;min-width:0;background:transparent;box-shadow:none}#app .pt-table tr.pt-row>.pt-c-tick{display:none !important}#app .pt-table .pt-tick-m{display:block;float:left;width:16px !important;height:16px !important;min-width:0 !important;padding:0 !important;margin:2px 8px 0 0 !important}" +
  "#app .pt-table .pt-c-party{order:1;flex:1 1 calc(100% - 170px);font-weight:600}#app .pt-table .pt-c-amount{order:2;margin-left:auto;text-align:right}" +
  "#app .pt-table .pt-c-date{order:3;color:var(--muted,#6b7280)}#app .pt-table .pt-c-vtype{order:4;color:var(--muted,#6b7280)}#app .pt-table .pt-c-no{order:5;flex:1 1 auto;color:var(--muted,#6b7280)}" +
  "#app .pt-table .pt-c-main{order:6}#app .pt-table .pt-c-sub{order:7;flex:1 1 150px}#app .pt-table .pt-c-todo{order:8;flex:1 1 100%}#app .pt-table .pt-c-act{order:9;flex:1 1 100%}" +
  ".pt-narr{max-width:100%;font-weight:400}#app .pt-table tr.pt-details{display:block}#app .pt-table tr.pt-details td{display:block}.pt-menu{position:static}.pt-menu-list{right:auto;left:0;max-width:calc(100vw - 48px)}.pt-q{max-width:none}" +
  "#app .pt-table .pt-c-act,#app .pt-table .pt-c-todo,#app .pt-table .pt-c-sub,#app .pt-table .pt-c-party{max-width:none;width:auto;min-width:0}.pt-primary{max-width:none}.pt-det-btn{flex-basis:auto}}";
