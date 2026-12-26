// The one table for every list (the owner's spec K6, round 2 of 04-Oct-2026). Each list hands over its columns and its
// rows; this part does the rest the same way everywhere:
//  - the columns in one order: date, number, party, amount, status (those a list has data for), then the rest; a tick
//    box column first and the buttons last. A column says what it is with `role`; the order follows from it, so a page
//    cannot put them in another order by mistake;
//  - a click on a header sorts by it (up, then down), with an arrow on the column sorted by; kept per list in
//    S.listSort[name] for as long as the page is open;
//  - the header stays in view while the rows scroll (the box around the table scrolls, the header is sticky);
//  - the foot: how many rows ("3 bills", "3 of 10 bills" when filtered) and the totals of the amount columns;
//  - an empty list: what to do next, in the caller's words (`empty`);
//  - while the rows load: the header and grey bars with "Loading…" (`loading`), never a blank area.
//
// A column: {k, label, role: "pick" (a tick box) | "row" (S. no.) | "date" | "number" | "party" | "amount" | "status" | "act" | undefined (the rest),
//   cls (the cell's class: "n" right-aligns), cell(row, prep, i) → what the cell shows, v(row) → the value it sorts by
//   (and adds up), sort: false (no sorting), sum: true | fn(row) → the foot total (amount columns add up by default),
//   fmt(total) → how a total is shown (money by default), head: what the header shows instead of a sort button
//   (the tick box), filter: the column's filter button (ColFunnel), td(row) → more attributes for the cell, title,
//   w: its width in % for a table laid out fixed}.
//
// Two things a list opts into (29-Oct-2026, the owner on the bank statement: "maybe freeze that column", "an option to
// increase the width of any column"); every other list looks as before:
//  - resize: each header has a handle on its right edge; drag it to make the column wider or narrower (not under
//    MIN_W), a double-click puts that column back. The widths are kept per list in this browser (localStorage
//    tdsdesk:colw:<name>); a list with widths of its own scrolls sideways inside its box;
//  - freeze: the first n columns (the tick box, the date) stay put while the box scrolls sideways.
//
// Drawn in Arc's table style (src/arc/registry/components/sortable-data-table: its sort button, and its header, rules,
// sorted-column tint and row hover redrawn on table.lt in styles/arc-look.css, because its own phone layout would undo
// FinCom's phone cards, src/js/53-phone.js), on the same table as before, so every list keeps its rows, cells and
// attributes; an empty list is Arc's empty state (EmptyNote).
import { Children, Fragment, Suspense, cloneElement, isValidElement, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { filterable, filterRows, listF, fActive, anyOn, openListF, clearListF, register, pruneSel } from "./colFilter.js";
import Loading from "./Loading.jsx";
import { afterPaint } from "../nav.js";
import EmptyNote from "./EmptyNote.jsx";
import arc from "@/registry/components/sortable-data-table/sortable-data-table.module.css";
// next-ui-table-filters: the box a funnel opens, loaded when first pressed (the first file has little room left)
const ColFilterPop = lazy(() => import("./ColFilterPop.jsx"));

const RANK = { pick: 0, row: 0, date: 1, number: 2, party: 3, amount: 4, status: 5, act: 7 };
const rank = (c) => (c.role in RANK ? RANK[c.role] : 6);
export const LIST_ORDER = ["date", "number", "party", "amount", "status"];

// the columns in the one order; within a role (two amounts) as given
export function orderCols(cols) {
  return cols.filter(Boolean).map((c, i) => [c, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
}

const blank = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && isNaN(v));
// numbers as numbers, words and numbers in words naturally (INV-9 before INV-12), dates as yyyy-mm-dd; blanks last.
// next-fix-purchase-click (FINCOM-APP-STAGING-K): one collator for every comparison, the order localeCompare gives with
// these options (it made a collator of its own each time: 16,000 to sort 1,500 bills, 130-165 ms at 4x)
let words;
export function cmp(a, b) {
  if (blank(a) || blank(b)) return blank(a) ? (blank(b) ? 0 : 1) : -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return (words = words || new Intl.Collator("en", { numeric: true, sensitivity: "base" })).compare(String(a), String(b));
}

export const sortOf = (name) => (S.listSort && S.listSort[name]) || null;
// the rows in the order the viewer chose (as given when none); blanks stay last also when sorting down
export function sortRows(name, cols, rows) {
  const s = sortOf(name), c = s && cols.find((x) => x && x.k === s.k);
  if (!c || !c.v) return rows;
  const d = s.dir === "desc" ? -1 : 1;
  return rows.map((r, i) => [r, c.v(r), i]).sort((a, b) => {
    if (blank(a[1]) || blank(b[1])) return cmp(a[1], b[1]) || a[2] - b[2];
    return d * cmp(a[1], b[1]) || a[2] - b[2];
  }).map((x) => x[0]);
}
export function setSort(name, k) {
  S.listSort = S.listSort || {};
  const s = S.listSort[name];
  S.listSort[name] = { k, dir: s && s.k === k && s.dir === "asc" ? "desc" : "asc" };
  render();
}

// ---- column widths a person dragged (resize), kept per list in this browser ----
const MIN_W = 48;
const wKey = (name) => "tdsdesk:colw:" + name;
const wCache = {};
export function colWidths(name) {
  if (!(name in wCache)) {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(wKey(name)) || "null"); } catch (e) { v = null; }
    wCache[name] = v && typeof v === "object" && !Array.isArray(v) ? v : {};
  }
  return wCache[name];
}
function keepWidths(name, w) {
  wCache[name] = w;
  try { if (Object.keys(w).length) localStorage.setItem(wKey(name), JSON.stringify(w)); else localStorage.removeItem(wKey(name)); } catch (e) { /* storage blocked: kept while the page is open */ }
}
const resizable = (c) => c.role !== "pick" && c.resize !== false;
// the table's own width once a person has set widths: the columns' widths added up; a column left to itself (reset with
// a double-click) keeps at least 160 px and the table then fills at least its box
function tableWidth(cs, w) {
  if (!cs.some((c) => w[c.k])) return undefined;
  const auto = cs.filter((c) => !w[c.k]).length;
  const sum = cs.reduce((a, c) => a + (w[c.k] || 0), 0) + auto * 160;
  return auto ? "max(100%, " + sum + "px)" : sum + "px";
}
// fit (next-fix-nl-suggest, the new look's bank table): the table is as wide as its box, one column (fit.flex) takes what
// is left and never less than fit.floor; the others are as dragged (kept under fit.key, else the list's own kept widths,
// read only), else fit.cols[k][0], never under fit.cols[k][1]. When they do not leave fit.floor, each gives up its part
// above its own floor, all in proportion (at drawing; what is kept is never rewritten). Floors that do not fit even so:
// nothing is given up, the table is wider than its box and scrolls inside it. Kept widths of the list itself (the classic look's) are never
// written from here.
const fitKept = (name, fit) => { const own = colWidths(fit.key); return Object.keys(own).length ? own : colWidths(name); };
// fit.floor(boxW): Particulars' floor for a box that wide (a function: the box is measured at every drawing, so a window
// made narrower gets the narrower floor at once). fit.cols[k] = [width, floor, tight]: tight, when given, is the width
// the column takes in a box too narrow for the floors (the page draws it shorter then: .lt-tight). The steps, the first
// that fits: Particulars' own floor; Particulars down to fit.min; the tight columns. None fits: the floors (fit.wide at
// their width) and the box scrolls sideways (.lt-scroll: the page keeps its last columns in view). The column dragged last
// (kept._last) gives up its width only after every other one is at its floor. Hidden columns (display: none, e.g. beside
// the line's details) count for nothing.
export function fitWidths(cs, fit, kept, boxW, hidden, freeze) {
  const ks = cs.filter((c) => c.k !== fit.flex && !(hidden && hidden.has(c.k))), pin = kept._last;
  const plan = (floor, tight) => {
    const out = {}, low = {};
    let sum = 0, floors = 0;
    ks.forEach((c) => { const d = fit.cols[c.k] || [100, MIN_W], t = tight && d[2];
      low[c.k] = t || d[1]; out[c.k] = t ? t : Math.max(d[1], Math.round(kept[c.k] || d[0])); sum += out[c.k]; floors += low[c.k]; });
    const avail = boxW - floor;
    if (floors > avail) return { out, low, sum, floors, over: true };
    let excess = sum - avail;
    if (excess > 0) {
      const others = ks.filter((c) => c.k !== pin), room = others.reduce((a, c) => a + out[c.k] - low[c.k], 0);
      const f = room > 0 ? Math.max(0, 1 - excess / room) : 0;
      others.forEach((c) => { const v = Math.floor(low[c.k] + (out[c.k] - low[c.k]) * f); excess -= out[c.k] - v; out[c.k] = v; });
      if (excess > 0 && out[pin] !== undefined) out[pin] = Math.max(low[pin], out[pin] - excess);
    }
    return { out, floor };
  };
  if (!boxW) return { w: plan(0, false).out };
  const f0 = typeof fit.floor === "function" ? fit.floor(boxW) : fit.floor, fmin = fit.min || f0;
  for (const [fl, tight] of [[f0, false], [fmin, false], [fmin, true]]) {
    if (tight && !ks.some((c) => (fit.cols[c.k] || [])[2])) continue;
    const r = plan(fl, tight);
    if (!r.over) return { w: r.out, tw: boxW, tight };
  }
  // the floors, the columns worked in (fit.wide) at their width, and the box scrolls sideways. Third review (a Ledger dragged
  // to 518 px in a wide window, then a window of 1,000 px: the Ledger kept at the right covered the tick box, the date,
  // Particulars and the amounts): the columns kept at the right (fit.right) and the frozen ones at the left (the first
  // `freeze`) leave at least 200 px of the box to scroll through; a wide column gives up its width above its floor for that
  // (one with a tight width takes it here: its short form is drawn). Even their floors leave less: nothing is kept at the
  // right (pin: false), the whole table scrolls
  const r = plan(fmin, true), w = {}, wide = fit.wide || [], right = fit.right || [];
  ks.forEach((c) => { const d = fit.cols[c.k] || [100]; w[c.k] = wide.includes(c.k) && !d[2] ? Math.max(r.low[c.k], Math.round(kept[c.k] || d[0])) : r.low[c.k]; });
  const frozen = cs.slice(0, freeze || 0).map((c) => c.k).filter((k) => w[k] !== undefined), seen = (k) => w[k] !== undefined;
  const fixed = frozen.reduce((a, k) => a + w[k], 0) + right.filter((k) => seen(k) && !wide.includes(k)).reduce((a, k) => a + w[k], 0);
  const grow = right.filter((k) => seen(k) && wide.includes(k)), lowSum = grow.reduce((a, k) => a + r.low[k], 0), want = grow.reduce((a, k) => a + w[k], 0);
  const room = boxW - fixed - 200;
  let pinR = true;
  if (room < lowSum) { pinR = false; grow.forEach((k) => { w[k] = r.low[k]; }); }
  else if (want > room) { const f = (room - lowSum) / Math.max(1, want - lowSum); grow.forEach((k) => { w[k] = Math.floor(r.low[k] + (w[k] - r.low[k]) * f); }); }
  return { w, tw: ks.reduce((a, c) => a + w[c.k], 0) + fmin, tight: true, scroll: true, pin: pinR };
}
// the new look's "Reset column widths": the fitted list's own widths back to none (the list's other kept widths, the classic
// look's, are left as they are and no longer used by it)
export function resetFitWidths(key) { keepWidths(key, { _: 1 }); render(); }
// the drag in a fitted list: only the column dragged is kept (as dragged), under fit.key; the table keeps its width
function startFitResize(ev, name, k, fit) {
  if (ev.button !== 0) return;
  ev.preventDefault(); ev.stopPropagation();
  const th = ev.currentTarget.closest("th");
  if (!th) return;
  const x0 = ev.clientX, w0 = Math.round(th.getBoundingClientRect().width), thS0 = th.style.width;
  // the room it can take: every other column's width above its floor, Particulars' above its own (what the person sees while
  // dragging is what stays)
  const table = th.closest("table"), boxW = table && table.parentElement ? table.parentElement.clientWidth : 0;
  const fl = typeof fit.floor === "function" ? fit.floor(boxW) : fit.floor;
  let free = 0;
  if (table) table.querySelectorAll(":scope > thead > tr > th[data-k]").forEach((h) => { const hk = h.dataset.k, hw = h.getBoundingClientRect().width; if (!hw || hk === k) return;
    free += Math.max(0, hw - (hk === fit.flex ? fl : (fit.cols[hk] || [0, MIN_W])[1])); });
  const cap = w0 + Math.floor(free);
  // (fourth review L6) while the drag goes on, the room Particulars cannot give is taken from the other columns above their
  // floors (as the drawing after it does), so the table never runs past its box
  const others = [];
  let ptFree = 0;
  if (table) table.querySelectorAll(":scope > thead > tr > th[data-k]").forEach((h) => { const hk = h.dataset.k, hw = h.getBoundingClientRect().width; if (!hw || hk === k) return;
    if (hk === fit.flex) ptFree = Math.max(0, hw - fl); else others.push([h, Math.round(hw), Math.max(0, Math.round(hw - (fit.cols[hk] || [0, MIN_W])[1])), h.style.width]); });
  const squeeze = (grow) => { let need = Math.max(0, grow - ptFree);
    for (let i = others.length - 1; i >= 0; i--) { const [h, hw, can] = others[i], take = Math.min(can, need); need -= take; h.style.width = hw - take + "px"; } };
  let moved = false, nw = w0;
  const move = (e) => { if (!moved && Math.abs(e.clientX - x0) < 3) return; moved = true; nw = Math.min(cap, Math.max(MIN_W, (fit.cols[k] || [0, MIN_W])[1], Math.round(w0 + e.clientX - x0))); th.style.width = nw + "px"; squeeze(nw - w0); };
  const up = () => {
    window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
    document.documentElement.classList.remove("lt-resizing");
    // the widths as the page last drew them, so its next drawing sets every one it changes
    // (fifth review L7) the one dragged too: in the compact table its kept width is not drawn, so the drawing would leave the drag's
    others.forEach(([h, , , s0]) => { h.style.width = s0; }); th.style.width = thS0;
    if (moved) { const kept = { ...fitKept(name, fit) }; delete kept[fit.flex]; kept[k] = nw; kept._ = 1; kept._last = k; keepWidths(fit.key, kept); render(); }
  };
  document.documentElement.classList.add("lt-resizing");
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
}
// the drag: every column's width as drawn is taken first (so nothing jumps), then the one dragged follows the pointer
function startResize(ev, name, k) {
  if (ev.button !== 0) return;
  ev.preventDefault(); ev.stopPropagation();
  const th = ev.currentTarget.closest("th"), table = th && th.closest("table");
  if (!table) return;
  const heads = [...table.querySelectorAll(":scope > thead > tr > th[data-k]")];
  const w = {};
  heads.forEach((h) => { w[h.dataset.k] = Math.round(h.getBoundingClientRect().width); });
  const x0 = ev.clientX, w0 = w[k];
  let moved = false;
  const set = (nw) => {
    w[k] = Math.max(MIN_W, Math.round(nw));
    heads.forEach((h) => { if (w[h.dataset.k]) h.style.width = w[h.dataset.k] + "px"; });
    table.style.width = Object.values(w).reduce((a, b) => a + b, 0) + "px";
  };
  const move = (e) => { if (!moved && Math.abs(e.clientX - x0) < 3) return; moved = true; set(w0 + e.clientX - x0); };
  const up = () => {
    window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
    document.documentElement.classList.remove("lt-resizing");
    if (moved) { keepWidths(name, w); render(); }
  };
  document.documentElement.classList.add("lt-resizing");
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
}
function resetWidth(ev, name, k, fit) {
  ev.preventDefault(); ev.stopPropagation();
  if (fit) { const w = { ...fitKept(name, fit), _: 1 }; delete w[k]; delete w[fit.flex]; keepWidths(fit.key, w); render(); return; }
  const w = { ...colWidths(name) };
  delete w[k];
  keepWidths(name, w); render();
}
function Grip({ name, c, fit }) {
  return <span className="lt-rz" role="separator" aria-orientation="vertical" aria-label={"Drag to change the width of " + (c.label || "this column") + "; double-click to reset"}
    title="Drag to widen · double-click to reset" onPointerDown={(ev) => (fit ? startFitResize(ev, name, c.k, fit) : startResize(ev, name, c.k))} onClick={(ev) => ev.stopPropagation()} onDoubleClick={(ev) => resetWidth(ev, name, c.k, fit)} />;
}
// a frozen column's cells: the first n columns stay put while the box scrolls sideways (the offsets are set on the table
// as --lt-frz1, --lt-frz2 from the header's widths)
const frz = (i, freeze) => (freeze && i < freeze ? { "data-frz": String(i) } : {});
function useFreeze(freeze) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t || !freeze) return undefined;
    // (speed, 6,000-line statements) every width read first, then only a changed offset written: a write between two
    // reads had the browser lay out the whole table again for each frozen column (about 0.4 s for 500 lines)
    // speed part 2 (Bank opened: one task of 0.4-0.65 s at a 4x slower CPU): measured at the frame's start, before it is
    // painted, not in the drawing's own task, where the first width asked for had the browser work out the style and the
    // layout of the whole page just drawn there and then; the offsets the table was drawn with (frzGuess) are only
    // written again when the widths measured differ
    let f = requestAnimationFrame(() => {
      f = 0;
      if (!t.isConnected) return;
      const hs = [...t.querySelectorAll(":scope > thead > tr > th")], put = [];
      let left = 0;
      for (let i = 1; i < freeze && i < hs.length; i++) { left += hs[i - 1].getBoundingClientRect().width; put.push(["--lt-frz" + i, Math.round(left) + "px"]); }
      put.forEach(([k, v]) => { if (t.style.getPropertyValue(k) !== v) t.style.setProperty(k, v); });
    });
    return () => { if (f) cancelAnimationFrame(f); };
  });
  return ref;
}
// speed part 2: the frozen columns' offsets as the widths given to the table say (a sized or fitted table), so the table is
// drawn with them and the measure above (at the frame's start) has nothing to write: a value written there had the browser
// work out the style of the table's rows again in the frame (lib/localVars.css passes it down to the frozen cells only)
function frzGuess(cs, w, freeze) {
  if (!freeze || !w) return null;
  const o = {};
  let left = 0;
  for (let i = 1; i < freeze && i < cs.length; i++) { const x = w[cs[i - 1].k]; if (!(x > 0)) return null; left += x; o["--lt-frz" + i] = Math.round(left) + "px"; }
  return o;
}

const sortable = (c) => !!c.v && c.sort !== false && !["pick", "row", "act"].includes(c.role);
const sumOf = (c) => (c.sum === false ? null : typeof c.sum === "function" ? c.sum : c.sum || c.role === "amount" ? c.v : null);
const sortVal = (v) => (blank(v) ? undefined : typeof v === "number" ? String(v) : String(v));

// Arc's marks on a cell: right-aligned figures, the column sorted by
const isNum = (c) => /\bn\b/.test(c.cls || "") || c.role === "amount";
const arcCell = (c, on) => ({ "data-numeric": isNum(c) ? "" : undefined, "data-sorted": on ? "" : undefined });
// next-ui-table-filters: the funnel on a heading (the old tables' look, .colf); filled while its filter is on
const FUNNEL_SVG = <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" /></svg>;
function Funnel({ name, c }) {
  const on = fActive(listF(name)[c.k]), open = !!(S.listFPop && S.listFPop.name === name && S.listFPop.k === c.k);
  return <button type="button" className={"colf ltf" + (on ? " on" : "") + (open ? " open" : "")} data-ltf={c.k} aria-label={"Filter " + c.label} aria-expanded={open ? "true" : "false"} title={"Filter " + c.label}
    onClick={(ev) => { ev.stopPropagation(); openListF(name, c.k); }}>{FUNNEL_SVG}</button>;
}
// on a phone a list is drawn as cards (no headings, src/js/53-phone.js): the same funnels as a row of chips above it
function PhoneFunnels({ name, cs }) {
  const f = listF(name);
  return <div className="lt-fphone" data-lt-fphone={name}>{cs.filter(filterable).map((c) => <button key={c.k} type="button" className={"cp-chip ltf-chip" + (fActive(f[c.k]) ? " on" : "")} data-ltf={c.k}
    aria-label={"Filter " + c.label} onClick={(ev) => { ev.stopPropagation(); openListF(name, c.k); }}>{c.label} ▾</button>)}</div>;
}
function Head({ name, c, s, via, rz, w, fz, lf, fit }) {
  const on = s && s.k === c.k, arrow = on ? (s.dir === "desc" ? "▼" : "▲") : "";
  const label = <span className="gfl">{c.label}</span>;
  const inner = c.head !== undefined ? c.head
    : sortable(c) ? <button type="button" className={"lt-sort " + arc.sortButton} title={"Sort by " + String(c.label || "").toLowerCase()} onClick={() => (via ? via(c.k) : setSort(name, c.k))}><span className={arc.sortInner}>{label}<span className="lt-ar" aria-hidden="true">{arrow}</span></span></button>
    : label;
  const grip = rz && resizable(c) && !(fit && c.k === fit.flex);
  return <th className={[c.cls, c.thCls].filter(Boolean).join(" ") || undefined} data-role={c.role || ""} title={c.title} {...arcCell(c, on)}
    data-sortable={sortable(c) && c.head === undefined ? "" : undefined} data-k={rz ? c.k : undefined} data-rz={grip ? "" : undefined} {...(fz || {})}
    style={rz && w && w[c.k] ? { width: w[c.k] + "px" } : undefined}
    aria-sort={on ? (s.dir === "desc" ? "descending" : "ascending") : sortable(c) ? "none" : undefined}>
    {c.filter ? <span className="colh">{inner}{c.filter}</span> : lf && filterable(c) ? <span className="colh">{inner}<Funnel name={name} c={c} /></span> : inner}
    {grip && <Grip name={name} c={c} fit={fit} />}
  </th>;
}

// the foot: the count over the first columns, then each total under its column
function Foot({ cols, rows, unit, of, note, counted, end, hidden }) {
  // counted(row): only such rows are counted (a page's extra rows, e.g. a missing month, are not one of the unit)
  const [one, many] = unit, n = counted ? rows.filter(counted).length : rows.length;
  // note (t70): a page's own words for the count (how many of how many, the total, Clear filters) in place of the plain count
  const count = note || <><b>{n + " " + (n === 1 ? one : many)}</b>{of != null && of !== n ? " of " + of : ""}</>;
  const cells = [];
  let placed = false;
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i], f = sumOf(c);
    if (f) {
      const t = r2(rows.reduce((a, r) => a + num(f(r)), 0));
      cells.push(<td key={c.k} className={c.cls}><b>{c.fmt ? c.fmt(t) : money(t)}</b></td>);
      continue;
    }
    if (!placed && c.role !== "pick") {
      let j = i + 1; while (j < cols.length && !sumOf(cols[j])) j++;
      cells.push(<td key={c.k} colSpan={j - i} className="lt-count">{count}</td>);
      placed = true; i = j - 1; continue;
    }
    // end (the new look's bank: "Posted entries older than … Transactions"): one cell over the columns after the last total
    // (the columns the page hides are left to their own cells, so the one cell spans only columns that are drawn)
    if (end && !cols.slice(i).some(sumOf)) {
      const rest = cols.slice(i), hid = (x) => !!(hidden && hidden.has(x.k));
      let a = 0; while (a < rest.length && hid(rest[a])) a++;
      let z = a; while (z < rest.length && !hid(rest[z])) z++;
      rest.forEach((x, j) => { if (j === a && z > a) cells.push(<td key={x.k} colSpan={z - a} className="lt-end">{end}</td>); else if (j < a || j >= z) cells.push(<td key={x.k} className={x.cls}></td>); });
      break;
    }
    cells.push(<td key={c.k} className={c.cls}></td>);   // its column's class: a page can hide a column, foot and all
  }
  return <tfoot data-list-foot=""><tr>{cells}</tr></tfoot>;
}

export function ListWrap({ children, className }) {
  return <div className={"bk-tablewrap lt-wrap" + (className ? " " + className : "")}>{children}</div>;
}

// next-fix-pagespeed (20,000 bank lines on Transactions: 1 s to open, 2 s a key typed in its search): a list of more than
// GROW + 200 rows with no limit of its own draws GROW rows, and GROW more each time the row under them comes within
// 1,500 px of sight, as the page or the table's box is scrolled. That row stands for the rows not drawn yet and is as tall
// as they would be, so the page is as long as before; the foot counts and adds up every row, as before.
// Printed (the browser's Print, or printTable: src/js/27), every list is drawn whole first, and in parts again after; a
// list with an id (printTable prints one by its id) is never drawn in parts.
// step (next-fix-purchase-click): a list of heavy rows draws fewer at a time (the review table of bills: a box to choose the
// payment type on each row, 1,500 bills to sort took 2.3 s at 4x drawing 300 of them; FINCOM-APP-STAGING-K)
const GROW = 300;
const EMPTY_KEYS = [];
// speed part 2 (Transactions opened: 1,500 bills, 300 rows drawn, one task of 0.5-0.9 s at a 4x slower CPU): the first part
// drawn is FIRST rows (a list's own smaller step stays), and GROW more each time as before; which lists are drawn in parts
// is the same (more than step + 200 rows). FIRST rows already reach well past the bottom of the window: the row that
// stands for the rest is not within 1,500 px of sight when the page opens, so nothing more is drawn until it is scrolled
const FIRST = 100;
let ALL = 0;
const drawAll = (on) => { if (ALL !== on) { ALL = on; try { window.render(); } catch (e) { /* drawn at the next drawing */ } } };
addEventListener("beforeprint", () => drawAll(1)); addEventListener("afterprint", () => drawAll(0));
// (a browser that sends neither: the print media turned on and off)
try { matchMedia("print").addEventListener("change", (e) => drawAll(e.matches ? 1 : 0)); } catch (e) { /* the events above */ }
function hookPrint() {
  const pt = window.printTable;
  if (typeof pt === "function" && !pt.all) (window.printTable = function () { drawAll(1); try { return pt.apply(this, arguments); } finally { drawAll(0); } }).all = 1;
}
export function useGrow(len, name, step) {
  const first = Math.min(step, FIRST), [, draw] = useState(0), ref = useRef(null), at = useRef({ n: first, len, name }), a = at.current;
  // another list, or another search (more than a few rows more or fewer): from the top again; a line posted or ignored
  // far down the list keeps the rows drawn
  if (a.name !== name || Math.abs(a.len - len) > Math.max(5, a.len / 50)) at.current = { n: first, len, name }; else a.len = len;
  // next-fix-freezes-7 (FINCOM-APP-STAGING-K): measured once the browser has laid the rows out and painted them itself
  // (afterPaint); a drawing done at once (flushSync: render()) runs this effect in its own task, where the first offsetTop
  // laid out the whole list just drawn there and then
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    let io = null;
    const stop = afterPaint(() => {
      if (!el.isConnected) return;
      const f = el.parentElement.firstElementChild, n = +el.dataset.ltN;
      el.firstChild.style.height = Math.round((el.offsetTop - f.offsetTop) / n * el.dataset.ltGrow) + "px";
      let root = el.parentElement; while (root && !(root.scrollHeight > root.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(root).overflowY))) root = root.parentElement;
      io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { at.current.n += step; draw((x) => x + 1); } }, { root: root && root !== document.scrollingElement && root !== document.body ? root : null, rootMargin: "1500px 0px" });
      io.observe(el);
    });
    return () => { stop(); if (io) io.disconnect(); };
  });
  // printing (ALL): every row, as ListTable draws them (review of 9384c61c2: the trial balance printed only what was drawn)
  return [ALL ? Math.max(len, at.current.n) : at.current.n, ref];
}

// next-fix-bank-speed4 (a big client's Bank page at a 4x slower CPU, 4,000 of 5,000 lines drawn: each drawing of the page
// 2.25 s, one every second while the lines were suggested, the first frame after Show more to the end 2-3 s): a list that
// opts in (`win`: Bank) and has more than WIN_MIN rows to show draws only those in sight and WIN_BUF more on each side. Two
// rows stand for the rest, above and below, as tall as they would be (the rows drawn measured), so the box (or the page)
// scrolls as before; the lines drawn follow the scroll at the next frame, before it is painted. The rows not drawn keep
// their words in the page, hidden until found (`findText`), so the browser's Find in page finds them: found, the row is
// drawn and scrolled into sight. Printed, the list is drawn whole (drawAll). The page's own keys go by the rows' order, not
// by what is drawn (winKeys, winShow: parts/bank/smart.js)
const WIN_MIN = 150, WIN_BUF = 30, WIN_FIRST = 80;
const WIN = {};
// the keys of a windowed list's rows in the order shown (every one, drawn or not); null for a list that is not one
export const winKeys = (name) => (WIN[name] ? WIN[name].keys : null);
// a row of a windowed list drawn at once (in the window), to be scrolled into sight by the caller
export function winShow(name, key) { const w = WIN[name]; if (w && w.show) w.show(key); }
const scrollRoot = (el) => { let r = el && el.parentElement; while (r && !(r.scrollHeight > r.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(r).overflowY))) r = r.parentElement;
  return r && r !== document.scrollingElement && r !== document.body && r !== document.documentElement ? r : null; };
const escH = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function useWin(on, keys, name, tref, onWin) {
  const [, bump] = useState(0), st = useRef({ a: 0, z: 0, h: 0 }), top = useRef(null), bot = useRef(null), s = st.current, n = keys.length;
  s.n = n; s.keys = keys; s.onWin = onWin;
  if (!on) { s.a = 0; s.z = Math.min(n, 300); }
  else {
    if (s.a >= n) s.a = Math.max(0, n - WIN_FIRST);
    s.z = Math.min(n, Math.max(s.z, s.a + Math.min(WIN_FIRST, n)));
  }
  const draw = () => { flushSync(() => bump((x) => x + 1)); if (s.onWin) s.onWin(); };
  // the rows in sight drawn, half a screen past each edge of the view; else the window moved to the view
  s.measure = () => {
    const t = top.current, e = bot.current;
    if (!t || !e || !t.isConnected) return;
    const root = scrollRoot(t.closest("table")), v = root ? root.getBoundingClientRect() : { top: 0, bottom: innerHeight };
    const y0 = t.getBoundingClientRect().bottom, y1 = e.getBoundingClientRect().top, drawn = s.z - s.a;
    if (drawn > 0 && y1 > y0) { const h = (y1 - y0) / drawn; if (!s.h || Math.abs(h - s.h) > s.h * 0.05) s.h = h; }
    const h = s.h || 40, view = Math.max(100, v.bottom - v.top), pad = view / 2;
    if ((s.a === 0 || y0 <= v.top - pad) && (s.z >= s.n || y1 >= v.bottom + pad)) return;
    const at = Math.max(0, Math.min(s.n - 1, s.a + Math.floor((v.top - y0) / h)));
    const a = Math.max(0, at - WIN_BUF), z = Math.min(s.n, at + Math.ceil(view / h) + WIN_BUF);
    if (a === s.a && z === s.z) return;
    s.a = a; s.z = z; draw();
  };
  s.show = (key) => {
    const i = s.keys.indexOf(key);
    if (i < 0 || (i >= s.a + 2 && i < s.z - 2)) return;
    const span = Math.max(WIN_FIRST, s.z - s.a);
    s.a = Math.max(0, i - (span >> 1)); s.z = Math.min(s.n, s.a + span); draw();
  };
  if (keys !== EMPTY_KEYS) WIN[name] = { keys, show: on ? s.show : null };
  useEffect(() => { if (!on) return undefined; let f = requestAnimationFrame(() => { f = 0; s.measure(); }); return () => { if (f) cancelAnimationFrame(f); }; });
  useEffect(() => {
    if (!on) return undefined;
    let f = 0;
    const go = () => { if (!f) f = requestAnimationFrame(() => { f = 0; st.current.measure(); }); };
    // Find in page: a row not drawn found by its words (hidden until found): drawn, then scrolled into sight
    const found = (ev) => { const t = tref.current, i = ev.target && ev.target.dataset ? +ev.target.dataset.ltFind : NaN; if (!(i >= 0) || !t || !t.contains(ev.target)) return;
      const k = st.current.keys[i]; st.current.show(k);
      const tr = t && t.querySelector(":scope > tbody > tr[data-lt-key=\"" + CSS.escape(String(k)) + "\"]"); if (tr) tr.scrollIntoView({ block: "center" }); };
    addEventListener("scroll", go, { passive: true, capture: true }); addEventListener("resize", go);
    addEventListener("beforematch", found, true);
    return () => { removeEventListener("scroll", go, { capture: true }); removeEventListener("resize", go); removeEventListener("beforematch", found, true); if (f) cancelAnimationFrame(f); };
  }, [on]);
  useEffect(() => () => { if (WIN[name] && WIN[name].keys === st.current.keys) delete WIN[name]; }, [name]);
  return { a: on ? s.a : 0, z: on ? s.z : n, h: s.h || 40, top, bot, keys };
}
// a row standing for the rows not drawn: as tall as they are, their words there hidden until found (each row's in its own
// element, to know which was found; all in one hidden until found too, whose contents the browser then neither styles nor
// lays out: 4,000 of them on their own took 0.3 s of the first frame at a 4x slower CPU)
function WinGap({ gref, h, span, rows, from, text }) {
  const box = useRef(null), html = text && rows.length ? '<div hidden="until-found">' + rows.map((r, i) => '<div hidden="until-found" data-lt-find="' + (from + i) + '">' + escH(text(r)) + "</div>").join("") + "</div>" : "";
  useLayoutEffect(() => { const el = box.current; if (el && el.__html !== html) { el.innerHTML = html; el.__html = html; } });
  return <tr ref={gref} data-lt-gap="" aria-hidden="true" style={{ height: Math.round(h) + "px", padding: 0, margin: 0, border: 0, background: "none", boxShadow: "none" }}>
    <td colSpan={span} style={{ padding: 0, border: 0, height: "inherit" }}><div ref={box} /></td></tr>;
}

export default function ListTable({ name, cols, rows, rowKey, rowProps, prep, unit = ["entry", "entries"], of, empty, loading, limit, more,
  className = "bk-table", wrap, style, foot = true, id, after, before, tail, sortVia, footNote, footEnd, counted, keepHead, resize, freeze, filters = true, selected, fit, step = GROW, win, findText, onWin }) {
  // sortVia: {state: {k, dir}, by(k)}: a list whose order is kept elsewhere (the rows come in sorted); the headers and
  // arrows are the same
  const cs = orderCols(cols), s = sortOf(name);
  const Wrap = wrap || ListWrap;
  const tref = useFreeze(freeze), [grown, gref] = useGrow(rows.length, name, step);
  // fit: the box's width, measured after each drawing and when it changes (a drawing again only when it changed)
  const [boxW, setBoxW] = useState(0), [hidden, setHidden] = useState(""), ro = useRef(null);
  useLayoutEffect(() => {
    const box = fit && tref.current && tref.current.parentElement;
    if (!box) { if (ro.current) { ro.current.o.disconnect(); ro.current = null; } return; }
    const m = () => { const v = box.clientWidth; setBoxW((o) => (Math.abs(o - v) > 1 ? v : o));
      // the columns not drawn (the line's details beside the table hide some): left out of the widths
      const hid = [...tref.current.querySelectorAll(":scope > thead > tr > th[data-k]")].filter((h) => getComputedStyle(h).display === "none").map((h) => h.dataset.k).sort().join(",");
      setHidden((o) => (o === hid ? o : hid)); };
    m();
    if (ro.current && ro.current.el === box) return;
    if (ro.current) ro.current.o.disconnect();
    ro.current = typeof ResizeObserver === "function" ? { el: box, o: new ResizeObserver(m) } : null;
    if (ro.current) ro.current.o.observe(box);
  });
  useEffect(() => () => { if (ro.current) ro.current.o.disconnect(); }, []);
  // a phone draws the list as cards (src/js/53-phone.js): no widths at all there
  const cards = typeof matchMedia === "function" && matchMedia("(max-width:600px)").matches;
  const fitted = resize && fit && !cards ? fitWidths(cs, fit, fitKept(name, fit), boxW, hidden ? new Set(hidden.split(",")) : null, freeze) : null;
  const w = fitted ? fitted.w : resize && !(fit && cards) ? colWidths(name) : null, tw = fitted ? fitted.tw && fitted.tw + "px" : w ? tableWidth(cs, w) : undefined;
  const tcls = className + " lt" + (resize ? " lt-rsz" : "") + (freeze ? " lt-frozen" : "") + (fitted ? " lt-fit" + (fitted.tight ? " lt-tight" : "") + (fitted.scroll ? " lt-scroll" + (fitted.pin ? "" : " lt-nopin") : "") : tw ? " lt-sized" : "");
  // a fitted list that scrolls sideways: its last columns stay in view, each at the right by the widths after it (fit.right)
  const rightAt = {};
  if (fitted && fitted.scroll && fitted.pin && fit.right) { let x = 0; [...fit.right].reverse().forEach((k) => { rightAt["--lt-r-" + k] = x + "px"; x += fitted.w[k] || 0; }); }
  const fg = frzGuess(cs, w, freeze), tstyle0 = tw ? { ...(style || {}), ...rightAt, width: tw } : style;
  const tstyle = fg ? { ...(tstyle0 || {}), ...fg } : tstyle0;
  // next-ui-table-filters: the funnels (a list of 3 rows or more, or one filtered), and the rows they let through, from
  // ALL the rows, before the order and the cut (limit)
  const fOn = filters && anyOn(name), lf = filters && (rows.length >= 3 || fOn), all0 = rows;
  // the list as drawn, for the page's own actions (Select all, Post, bulk actions: colFilter.js listShows, listPass)
  if (filters) register(name, cs, all0, prep, rowKey);
  // selected (a page's ticked rows, a Set of rowKey): a tick on a row the column filters now hide is taken off, so a
  // bulk action reaches only the rows shown (review of 955ce3d85)
  useEffect(() => { if (filters && selected && pruneSel(name, selected)) render(); });
  if (fOn) rows = filterRows(name, cs, rows, prep);
  // the old funnels (Purchase, Bank, Sales: src/js/23 colPop) are on their own columns; the bar's Clear filters clears both
  const oldT = (cs.find((c) => c.filter && c.filter.props && c.filter.props.t) || { filter: { props: {} } }).filter.props.t;
  const oldOn = !!oldT && typeof colActive === "function" && cs.some((c) => c.filter && c.filter.props && colActive(oldT, c.filter.props.k));
  const clearAll = () => { if (oldOn && typeof colChipAll === "function") { if (S.listF) delete S.listF[name]; S.listFPop = null; colChipAll(oldT, true); } else clearListF(name); };
  const pop = lf && S.listFPop && S.listFPop.name === name ? cs.find((c) => c.k === S.listFPop.k && filterable(c)) : null;
  const popEl = pop ? <Suspense fallback={null}><ColFilterPop key={pop.k} name={name} c={pop} rows={all0} prep={prep} close={() => { S.listFPop = null; render(); }} /></Suspense> : null;
  const tot = oldOn && of != null ? of : all0.length;
  const fbar = fOn || oldOn ? <div className="lt-fbar" data-lt-fbar={name} role="status">Showing <b>{rows.length}</b> of {tot} {tot === 1 ? unit[0] : unit[1]}
    <button type="button" className="linkbtn" data-lt-fclear="" onClick={clearAll}>Clear filters</button></div> : null;
  if (fOn && of == null) of = all0.length;
  const heads = <thead><tr>{cs.map((c, i) => <Head key={c.k} name={name} c={c} s={sortVia ? sortVia.state : s} via={sortVia && sortVia.by} rz={resize} w={w} fz={frz(i, freeze)} lf={lf} fit={fitted ? fit : null} />)}</tr></thead>;
  const sorted = sortVia ? sortVia.state : s;
  // (the cut and the window worked out before any early return: the same hooks at every drawing)
  const all = sortVia ? rows : sortRows(name, cs, rows), grow = !limit && !id && !ALL && all.length > step + 200 && typeof IntersectionObserver === "function",
    shown = limit ? all.slice(0, limit) : grow ? all.slice(0, grown) : all;
  if (grow) hookPrint();
  const winOn = !!win && !id && !ALL && shown.length > WIN_MIN;
  if (winOn) hookPrint();
  const wv = useWin(winOn, win ? shown.map((r, i) => (rowKey ? rowKey(r, i) : i)) : EMPTY_KEYS, name, tref, onWin);
  // (review of 846230a08) drawn wherever it is: the row whose box has the keys (what is typed in it, and the keys, are kept
  // when it is scrolled away) and a row with something opened under it (Bank's split: its parts are read from the page)
  const pins = [];
  if (winOn) {
    const fa = document.activeElement, ftr = fa && tref.current && tref.current.contains(fa) && fa.closest("tr[data-lt-key]");
    shown.forEach((r, i) => { if ((i < wv.a || i >= wv.z) && ((ftr && String(wv.keys[i]) === ftr.dataset.ltKey) || (after && after(r, prep ? prep(r) : undefined)))) pins.push(i); });
  }
  if (loading) return <Loading what={typeof loading === "string" ? loading : unit[1]} rows={4} cols={cs.length} />;
  if (!rows.length && fOn) return <><PhoneFunnels name={name} cs={cs} />{fbar}<Wrap><table className={tcls} data-list={name} style={tstyle} id={id} ref={tref}>
    {heads}
    <tbody><tr className="lt-none"><td colSpan={cs.length}><EmptyNote className="bk-none lt-empty" data-list-empty="" what={<>Nothing matches these filters. <button type="button" className="linkbtn" onClick={clearAll}>Clear filters</button></>} /></td></tr></tbody></table></Wrap>{popEl}</>;
  // keepHead (t70): a list whose filters are in its headers keeps its headers when nothing matches, so they can be changed
  if (!rows.length && keepHead) return <Wrap><table className={tcls} data-list={name} style={tstyle} id={id} ref={tref}>
    {heads}
    <tbody><tr className="lt-none"><td colSpan={cs.length}><EmptyNote className="bk-none lt-empty" data-list-empty="" what={empty || "Nothing here yet."} />{keepHead !== true ? keepHead : null}</td></tr></tbody></table></Wrap>;
  if (!rows.length) return empty === null ? null : <EmptyNote className="bk-none lt-empty" data-list-empty="" what={empty || "Nothing here yet."} />;
  const rowOut = (r, i) => {
    const p = prep ? prep(r) : undefined, rp = rowProps ? rowProps(r, p) : {}, k = rowKey ? rowKey(r, i) : i;
    const tr = <tr key={k} data-lt-key={win ? k : undefined} {...rp}>{cs.map((c, ci) => {
      const { className: ec, ...extra } = (c.td && c.td(r, p)) || {};
      return <td key={c.k} {...arcCell(c, sorted && sorted.k === c.k)} {...frz(ci, freeze)} data-nw={c.role === "date" ? "" : undefined} {...extra} className={[c.cls, ec].filter(Boolean).join(" ") || undefined} data-sort={sortable(c) ? sortVal(c.v(r)) : undefined}>{c.cell(r, p, i)}</td>;
    })}</tr>;
    // a row opened under its row (a challan's deductions): one cell across the table
    const open = after && after(r, p);
    // round 86: a group's header line above its first row (the Deductions step's "Not matched" by section and month)
    const head = before && before(r, i);
    const rowsOut = open ? [tr, <tr key={k + ":open"} className="lt-open"><td colSpan={cs.length} style={{ background: "var(--paper)", padding: 0 }}>{open}</td></tr>] : [tr];
    return head ? [<tr key={k + ":head"} className="lt-grp"><td colSpan={cs.length}>{head}</td></tr>, ...rowsOut] : rowsOut.length === 1 ? tr : rowsOut;
  };
  const body = [], put = (r, i) => { const o = rowOut(r, i); if (Array.isArray(o)) body.push(...o); else body.push(o); };
  if (!winOn) shown.forEach(put);
  else {
    // the gaps between what is drawn; the two around the window are measured (top, bot). Each keyed by where it starts: a
    // row kept drawn (pins) is then never the one React moves when the window passes it (moved, a box with the keys lost
    // them, and the ledger box put back what it had)
    const gap = (from, to, key, ref) => { if (ref || to > from) body.push(<WinGap key={key} gref={ref} h={(to - from) * wv.h} span={cs.length} rows={shown.slice(from, to)} from={from} text={findText} />); };
    let at = 0;
    pins.filter((p) => p < wv.a).forEach((p) => { gap(at, p, "gap:" + at); put(shown[p], p); at = p + 1; });
    gap(at, wv.a, "gap:" + at, wv.top);
    for (let i = wv.a; i < wv.z; i++) put(shown[i], i);
    const below = pins.filter((p) => p >= wv.z);
    gap(wv.z, below.length ? below[0] : shown.length, "gap:" + wv.z, wv.bot);
    below.forEach((p, j) => { put(shown[p], p); gap(p + 1, j + 1 < below.length ? below[j + 1] : shown.length, "gap:" + (p + 1)); });
  }
  return <>
    {lf && <PhoneFunnels name={name} cs={cs} />}
    {fbar}
    <Wrap>
      <table className={tcls} data-list={name} style={tstyle} id={id} ref={tref}>
        {cs.some((c) => c.w) && !tw && <colgroup>{cs.map((c) => <col key={c.k} style={c.w ? { width: c.w + "%" } : undefined} />)}</colgroup>}
        {heads}
        <tbody>{body}{grow && shown.length < all.length && <tr ref={gref} data-lt-grow={all.length - shown.length} data-lt-n={shown.length} aria-hidden="true"><td colSpan={cs.length} style={{ padding: 0, border: 0 }} /></tr>}{tail}</tbody>
        {foot && <Foot cols={cs} rows={all} unit={unit} of={of} note={footNote} counted={counted} end={footEnd} hidden={hidden ? new Set(hidden.split(",")) : null} />}
      </table>
    </Wrap>
    {limit && all.length > shown.length ? more : null}
    {popEl}
  </>;
}

// ---- the same list table for rows already drawn as <tr><td>…</td></tr> (the analysis pages' tables: Filed vs books,
// Look up, Audit, MIS). `head` names each column ({label, role, cls, sum}); the cells are put in the one order, the
// rows sort by what a cell says (a date as 04-Oct-2026, an amount as 1,25,000.00 or "1,250.00 Dr", else the words),
// and the foot counts them and adds up the amount columns. A row with a different number of cells (an opened detail
// under a row) stays under the row before it.

export function textOf(n) {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(textOf).join("");
  if (!isValidElement(n) || !n.props) return "";
  // a box says what is chosen or typed in it, not every choice it offers
  if (n.type === "select" || n.type === "input" || n.type === "textarea") return String(n.props.value != null ? n.props.value : n.props.defaultValue != null ? n.props.defaultValue : "");
  return textOf(n.props.children);
}
const flatKids = (ch) => { const out = []; Children.forEach(ch, (c) => { if (c == null || c === false || c === true || c === "") return; if (isValidElement(c) && c.type === Fragment) out.push(...flatKids(c.props.children)); else out.push(c); }); return out; };
// what a cell says, as something to sort by and add up
export function cellValue(t) {
  const s = String(t || "").split("\n")[0].trim();
  if (!s || s === "—") return "";
  let m = s.match(/^(\d{2})-([A-Z][a-z]{2})-(\d{4})/);
  if (m && typeof MONTHS3 !== "undefined" && MONTHS3.indexOf(m[2]) >= 0) return m[3] + "-" + String(MONTHS3.indexOf(m[2]) + 1).padStart(2, "0") + "-" + m[1];
  m = s.replace(/[₹,\s]/g, "").match(/^([-−–]?)(\d+(?:\.\d+)?)(Dr|Cr)?$/);
  if (m) return (m[1] || m[3] === "Cr" ? -1 : 1) * Number(m[2]);
  return s.toLowerCase();
}
// grow (ux wave 3, speed: GST › Filed vs books › 2B vs books drew every 2B line of the year and every bill not in 2B, a
// table of thousands of rows in one task): a long list drawn GROW rows at a time as ListTable's, the foot counting and
// adding up every row as before; printed, drawn whole (drawAll). grow: true (GROW rows a part), or the rows of a part
export function ListRows({ name, head, children, unit = ["entry", "entries"], of, empty, className = "bk-table", id, limit, more, skipSum, grow: growOn }) {
  const step = typeof growOn === "number" ? growOn : GROW, [grown, gref] = useGrow(growOn ? Children.count(children) : 0, name, step);
  const hs = head.filter(Boolean).map((h, i) => ({ k: "c" + i, i, ...h, v: true }));
  const order = orderCols(hs), s = sortOf(name);
  // the rows, each with the detail rows drawn under it
  const rows = [];
  const tail = [];
  flatKids(children).forEach((tr) => {
    if (!isValidElement(tr)) return;
    // a totals row drawn by the page goes last (the foot has the count and the totals too)
    if (/\b(lk-tot|tot|gf-sum)\b/.test(String(tr.props.className || ""))) { tail.push(tr); return; }
    const cells = flatKids(tr.props.children).filter(isValidElement);
    if (cells.length === hs.length && !cells.some((c) => c.props && c.props.colSpan > 1)) rows.push({ tr, cells, vals: cells.map((c) => cellValue(textOf(c.props.children))), under: [] });
    else if (rows.length) rows[rows.length - 1].under.push(tr);
    else rows.push({ tr, cells: null, under: [] });
  });
  const data = rows.filter((r) => r.cells), loose = rows.filter((r) => !r.cells);
  if (!data.length && !loose.length) return empty === null ? null : <EmptyNote className="bk-none lt-empty" data-list-empty="" what={empty || "Nothing here yet."} />;
  const sorted = s ? sortRows(name, order.map((c) => ({ ...c, v: (r) => r.vals[c.i] })), data) : data;
  const grow = !!growOn && !limit && !ALL && sorted.length > step + 200 && typeof IntersectionObserver === "function";
  const shown = limit ? sorted.slice(0, limit) : grow ? sorted.slice(0, grown) : sorted;
  if (grow) hookPrint();
  const sumCols = order.filter((c) => c.sum !== false && (c.sum || c.role === "amount"));
  return <>
    <ListWrap>
      <table className={className + " lt"} data-list={name} id={id}>
        <thead><tr>{order.map((c) => <Head key={c.k} name={name} c={{ ...c, v: c.sort === false || ["pick", "row", "act"].includes(c.role) ? null : () => 0 }} s={s} />)}</tr></thead>
        <tbody>
          {loose.map((r, i) => cloneElement(r.tr, { key: "loose" + i }))}
          {shown.map((r, n) => {
            // the row itself (a <tr>, or a part that draws one, such as an entry that opens) with its cells in the one order
            const k = r.tr.key != null ? r.tr.key : n;
            return [cloneElement(r.tr, { key: k }, ...order.map((c) => cloneElement(r.cells[c.i], { key: c.k, ...arcCell(c, s && s.k === c.k), "data-sort": typeof r.vals[c.i] === "number" ? String(r.vals[c.i]) : r.vals[c.i] || undefined }))),
              ...r.under.map((u, j) => cloneElement(u, { key: k + ":u" + j }))];
          })}
          {grow && shown.length < sorted.length && <tr ref={gref} data-lt-grow={sorted.length - shown.length} data-lt-n={shown.length} aria-hidden="true"><td colSpan={order.length} style={{ padding: 0, border: 0 }} /></tr>}
          {tail.map((t, i) => cloneElement(t, { key: "tail" + i }))}
        </tbody>
        <tfoot data-list-foot=""><tr>{(() => {
          const out = []; let placed = false;
          for (let j = 0; j < order.length; j++) {
            const c = order[j];
            if (sumCols.includes(c)) { const t = r2(sorted.reduce((a, r) => a + (typeof r.vals[c.i] === "number" && !(skipSum && skipSum(r.tr)) ? r.vals[c.i] : 0), 0)); out.push(<td key={c.k} className={c.cls}><b>{c.fmt ? c.fmt(t) : money(t)}</b></td>); continue; }
            if (!placed && c.role !== "pick") { let k = j + 1; while (k < order.length && !sumCols.includes(order[k])) k++;
              out.push(<td key={c.k} colSpan={k - j} className="lt-count"><b>{sorted.length + " " + (sorted.length === 1 ? unit[0] : unit[1])}</b>{of != null && of !== sorted.length ? " of " + of : ""}</td>); placed = true; j = k - 1; continue; }
            out.push(<td key={c.k}></td>);
          }
          return out; })()}</tr></tfoot>
      </table>
    </ListWrap>
    {limit && sorted.length > shown.length ? more : null}
  </>;
}
