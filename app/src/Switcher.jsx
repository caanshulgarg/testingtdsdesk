// Select company (F3 or Ctrl+K): type to find a client, ↑↓ to move, Enter to open, Esc to close.
// Was renderSwitcher and its keys in src/js/27-firm-account.js; the list order is switcherList() there.
import { useEffect, useLayoutEffect, useReducer, useRef, useSyncExternalStore } from "react";
import { subscribeSw, swSnapshot } from "./store.js";
import { createPortal, flushSync } from "react-dom";
import Button from "./parts/Button.jsx";
import { useDismiss } from "./parts/dismiss.js";
import { afterPaint } from "./nav.js";

// Ctrl+K, then a question: the switcher's last line asks FinCom Assistant (src/js/75-assistant.js)
// the last line asks FinCom Assistant: only while the firm has it on (on by default: migration 82; off only if the owner switched it off)
const askOn = () => !!(S.switcher && S.switcher.q) && typeof ASST === "object" && ASST.on();
function askFromSwitcher() { const q = S.switcher && S.switcher.q; closeSwitcher(); if (q && typeof ASST === "object") { ASST.open(q); ASST.ask(q); } }

// next-fix-open-layout: only the lines in view are drawn, OVER more each side (a firm's every client drawn at once made the
// click's frame 400 ms at 2,000 clients, CPU 4x: the browser laid out and painted every line). The list is still every
// client, in the same order: the lines above and below the drawn ones stand as an empty line each, as tall as they would
// be (H, measured from the lines drawn once the browser has laid them out), so the scrollbar is the full list's
const OVER = 20, H = 58, VH = 600;

const k1 = (ev) => ev.key && ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey;

export default function Switcher() {
  // drawn by itself when only the switcher changed (renderSwitcher: FinComReact.sw, store.js), with the page otherwise
  useSyncExternalStore(subscribeSw, swSnapshot);
  const modal = document.getElementById("modal"), sw = S.switcher;
  const input = useRef(null), selected = useRef(null), box = useRef(null), ul = useRef(null);
  // the list's scroll (top), a line's height (h) and the list's own (vh), measured; the lines drawn (a..b)
  const view = useRef({ top: 0, h: 0, vh: 0, a: 0, b: 0 }), [, redraw] = useReducer((x) => x + 1, 0);
  // a click on the dark area, Esc and (a phone) Back close it (parts/dismiss.js)
  useDismiss(!!sw, box, () => closeSwitcher());
  useLayoutEffect(() => { modal.classList.toggle("hidden", !sw); });
  const open = !!sw;
  // the focus in the box once the browser has laid out and painted the switcher itself (afterPaint, nav.js). In the click's
  // own task (FINCOM-APP-STAGING-K, staging 08-Dec-2026: 2,043 ms, 2,037 of it layout forced by React's click handler, the
  // sidebar's client card in a client) the focus laid the whole page out there and then, with every client listed
  useEffect(() => { if (!open) return undefined; return afterPaint(() => { if (S.switcher && input.current && document.activeElement !== input.current) input.current.focus(); }); }, [open]);
  // The list's height and a line's measured by a ResizeObserver (its call comes once the browser has laid the list out:
  // nothing forced), at the first frame and again whenever the list's height changes (the window made larger or smaller
  // while the switcher is open: more or fewer lines in view, a page for PageDown as tall as the list)
  useEffect(() => {
    const u = ul.current;
    if (!open || !u || typeof ResizeObserver !== "function") return undefined;
    const ro = new ResizeObserver(() => {
      const v = view.current, li = u.querySelectorAll("li[role=option]:not([data-sw-ask])");
      const h = li.length > 1 ? (li[li.length - 1].getBoundingClientRect().bottom - li[0].getBoundingClientRect().top) / li.length : v.h, vh = u.clientHeight;
      if ((h > 0 && Math.abs(h - v.h) > 0.5) || vh !== v.vh) { v.h = h > 0 ? h : v.h; v.vh = vh; redraw(); }
    });
    ro.observe(u);
    return () => ro.disconnect();
  }, [open]);
  // a click on the dark area around the box closes it
  useEffect(() => {
    const out = (e) => { if (e.target === modal) closeSwitcher(); };
    modal.addEventListener("click", out);
    return () => modal.removeEventListener("click", out);
  }, [modal]);
  // the line chosen kept in view when the choice moves (↑↓, or back to the first on typing); not at every letter: each
  // scrollIntoView laid out the whole page under the box (35 ms a letter on a large client's Sales)
  const was = useRef(0), idx = sw ? sw.idx : 0;
  // (the line chosen is always drawn when the choice moves, wherever the list was scrolled: below)
  useEffect(() => { if (idx !== was.current && selected.current && selected.current.scrollIntoView) selected.current.scrollIntoView({ block: "nearest" }); was.current = idx; });
  // the keys belong to the switcher while it is open (before the rest of the page sees them)
  useEffect(() => {
    if (!open) return;
    const keys = (ev) => {
      if (!S.switcher) return;   // taken away by a page change (closeSwitcher(true)) that has not drawn yet
      // a letter typed before the box has the focus (the frame after the click) still goes into the box
      if (input.current && k1(ev) && !(box.current && box.current.contains(document.activeElement))) input.current.focus();
      const list = switcherList(), k = ev.key;
      if (k === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeSwitcher(); }   // Esc closes the switcher only, not the client too
      else if (k === "ArrowDown") { ev.preventDefault(); S.switcher.idx = Math.min(list.length - (askOn() ? 0 : 1), S.switcher.idx + 1); renderSwitcher(); }
      else if (k === "ArrowUp") { ev.preventDefault(); S.switcher.idx = Math.max(0, S.switcher.idx - 1); renderSwitcher(); }
      // a page of lines down or up, or (Ctrl+Home, Ctrl+End) the first or last client; Home and End alone move in the box
      else if (k === "PageDown" || k === "PageUp" || ((k === "Home" || k === "End") && (ev.ctrlKey || ev.metaKey) && !ev.shiftKey)) {
        ev.preventDefault();
        const v = view.current, page = Math.max(1, Math.floor((v.vh || VH) / (v.h || H)) - 1), last = list.length - (askOn() ? 0 : 1);
        S.switcher.idx = k === "Home" ? 0 : k === "End" ? last : Math.max(0, Math.min(last, S.switcher.idx + (k === "PageDown" ? page : -page)));
        renderSwitcher();
      }
      else if (k === "Enter") { ev.preventDefault(); if (list[S.switcher.idx]) openCompany(list[S.switcher.idx].id); else if (askOn()) askFromSwitcher(); }
      else if (k === "F3") ev.preventDefault();
    };
    document.addEventListener("keydown", keys, true);
    return () => document.removeEventListener("keydown", keys, true);
  }, [open]);
  if (!sw) { view.current.top = 0; return null; }

  const list = switcherList(), rec = recentIds(), ask = askOn();
  sw.idx = Math.max(0, Math.min(sw.idx, list.length - (ask ? 0 : 1)));
  // the lines drawn: those in view and OVER more each side; the line chosen when the choice has just moved (its
  // scrollIntoView, above, then brings the list to it). n: every line, the last asking FinCom Assistant when it is on
  const v = view.current, h = v.h || H, see = Math.ceil((v.vh || VH) / h), n = list.length + (ask ? 1 : 0);
  let first = Math.min(Math.floor(v.top / h), Math.max(0, n - see));
  if (sw.idx !== was.current && (sw.idx < first || sw.idx >= first + see)) first = Math.max(0, Math.min(sw.idx - (sw.idx < first ? 0 : see - 1), n - see));
  const a = Math.max(0, first - OVER), b = Math.min(n, first + see + OVER);
  v.a = a; v.b = b;
  // scrolled: drawn again (at once, before this frame is painted) once the lines in view come near either end of those drawn
  const onScroll = (e) => {
    const u = e.currentTarget; v.top = u.scrollTop; v.vh = u.clientHeight;
    const f = Math.floor(v.top / (v.h || H)), s = Math.ceil((v.vh || VH) / (v.h || H));
    if ((v.a > 0 && f - OVER / 2 < v.a) || (v.b < n && f + s + OVER / 2 > v.b)) flushSync(redraw);
  };
  const rows = [];
  for (let i = a; i < Math.min(b, list.length); i++) rows.push(list[i]);
  return createPortal(
      <div ref={box} className="sw" role="dialog" aria-modal="true" aria-label="Select company">
        <div className="swhead"><b>Select company</b><span className="note">↑↓ to move, Enter to open, Esc to close</span></div>
        <input ref={input} type="text" placeholder="Type a client name or GSTIN" autoComplete="off" value={sw.q || ""}
          onChange={(e) => { if (!S.switcher) return; S.switcher.q = e.target.value; S.switcher.idx = 0; renderSwitcher(); }} />
        <ul ref={ul} className="swlist" role="listbox" aria-label="Clients" onScroll={onScroll}>
          {a > 0 && <li aria-hidden="true" role="presentation" data-sw-pad="" style={{ height: a * h, padding: 0 }} />}
          {list.length ? rows.map((c, j) => {
            const i = a + j, st = c.stats || {}, on = i === sw.idx, recent = !sw.q && rec.indexOf(c.id) >= 0 && rec.indexOf(c.id) < 5;
            return (
              <li key={c.id} role="option" aria-selected={on} aria-setsize={n} aria-posinset={i + 1} ref={on ? selected : null} onClick={() => openCompany(c.id)}>
                <span>
                  <b>{c.name}</b>{c.id === S.coId && <> <span className="tag stamp">Open</span></>}{recent && <> <span className="note">recent</span></>}
                  <br /><span className="note">{c.gstin || "No GSTIN"}</span>
                </span>
                <span>{st.drafts ? <span className="tag warn">{st.drafts} to review</span> : null}</span>
              </li>
            );
          }) : <li className="note">No client matches.</li>}
          {/* FinCom Assistant: what was typed, asked (Enter on this line) */}
          {b < n && <li aria-hidden="true" role="presentation" data-sw-pad="" style={{ height: (n - b) * h, padding: 0 }} />}
          {ask && b === n ? <li role="option" aria-selected={sw.idx === list.length} aria-setsize={n} aria-posinset={n} ref={sw.idx === list.length ? selected : null} data-sw-ask="" onClick={askFromSwitcher}>
            <span><b>Ask FinCom Assistant</b><br /><span className="note">“{sw.q}”{S.view === "company" && CO() ? " · about " + CO().name : ""}</span></span></li> : null}
        </ul>
        <div className="swfoot">
          <Button className="btn small" onClick={() => doAct("swHome")}>All clients</Button>
          <Button className="btn small" onClick={() => doAct("swAdd")}>Add client</Button>
        </div>
      </div>, modal);
}
