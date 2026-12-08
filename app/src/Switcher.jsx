// Select company (F3 or Ctrl+K): type to find a client, ↑↓ to move, Enter to open, Esc to close.
// Was renderSwitcher and its keys in src/js/27-firm-account.js; the list order is switcherList() there.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { subscribeSw, swSnapshot } from "./store.js";
import { createPortal } from "react-dom";
import Button from "./parts/Button.jsx";
import { useDismiss } from "./parts/dismiss.js";
import { afterPaint } from "./nav.js";

// Ctrl+K, then a question: the switcher's last line asks FinCom Assistant (src/js/75-assistant.js)
// the last line asks FinCom Assistant: only while the firm has it on (off by default)
const askOn = () => !!(S.switcher && S.switcher.q) && typeof ASST === "object" && ASST.on();
function askFromSwitcher() { const q = S.switcher && S.switcher.q; closeSwitcher(); if (q && typeof ASST === "object") { ASST.open(q); ASST.ask(q); } }

const k1 = (ev) => ev.key && ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey;

export default function Switcher() {
  // drawn by itself when only the switcher changed (renderSwitcher: FinComReact.sw, store.js), with the page otherwise
  useSyncExternalStore(subscribeSw, swSnapshot);
  const modal = document.getElementById("modal"), sw = S.switcher;
  const input = useRef(null), selected = useRef(null), box = useRef(null);
  // a click on the dark area, Esc and (a phone) Back close it (parts/dismiss.js)
  useDismiss(!!sw, box, () => closeSwitcher());
  useLayoutEffect(() => { modal.classList.toggle("hidden", !sw); });
  const open = !!sw;
  // the focus in the box once the browser has laid out and painted the switcher itself (afterPaint, nav.js). In the click's
  // own task (FINCOM-APP-STAGING-K, staging 08-Dec-2026: 2,043 ms, 2,037 of it layout forced by React's click handler, the
  // sidebar's client card in a client) the focus laid the whole page out there and then, with every client listed
  useEffect(() => { if (!open) return undefined; return afterPaint(() => { if (S.switcher && input.current && document.activeElement !== input.current) input.current.focus(); }); }, [open]);
  // a click on the dark area around the box closes it
  useEffect(() => {
    const out = (e) => { if (e.target === modal) closeSwitcher(); };
    modal.addEventListener("click", out);
    return () => modal.removeEventListener("click", out);
  }, [modal]);
  // the line chosen kept in view when the choice moves (↑↓, or back to the first on typing); not at every letter: each
  // scrollIntoView laid out the whole page under the box (35 ms a letter on a large client's Sales)
  const was = useRef(0), idx = sw ? sw.idx : 0;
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
      else if (k === "Enter") { ev.preventDefault(); if (list[S.switcher.idx]) openCompany(list[S.switcher.idx].id); else if (askOn()) askFromSwitcher(); }
      else if (k === "F3") ev.preventDefault();
    };
    document.addEventListener("keydown", keys, true);
    return () => document.removeEventListener("keydown", keys, true);
  }, [open]);
  if (!sw) return null;

  const list = switcherList(), rec = recentIds();
  sw.idx = Math.max(0, Math.min(sw.idx, list.length - (askOn() ? 0 : 1)));
  return createPortal(
      <div ref={box} className="sw" role="dialog" aria-modal="true" aria-label="Select company">
        <div className="swhead"><b>Select company</b><span className="note">↑↓ to move, Enter to open, Esc to close</span></div>
        <input ref={input} type="text" placeholder="Type a client name or GSTIN" autoComplete="off" value={sw.q || ""}
          onChange={(e) => { if (!S.switcher) return; S.switcher.q = e.target.value; S.switcher.idx = 0; renderSwitcher(); }} />
        <ul className="swlist" role="listbox">
          {list.length ? list.map((c, i) => {
            const st = c.stats || {}, on = i === sw.idx, recent = !sw.q && rec.indexOf(c.id) >= 0 && rec.indexOf(c.id) < 5;
            return (
              <li key={c.id} role="option" aria-selected={on} ref={on ? selected : null} onClick={() => openCompany(c.id)}>
                <span>
                  <b>{c.name}</b>{c.id === S.coId && <> <span className="tag stamp">Open</span></>}{recent && <> <span className="note">recent</span></>}
                  <br /><span className="note">{c.gstin || "No GSTIN"}</span>
                </span>
                <span>{st.drafts ? <span className="tag warn">{st.drafts} to review</span> : null}</span>
              </li>
            );
          }) : <li className="note">No client matches.</li>}
          {/* FinCom Assistant: what was typed, asked (Enter on this line) */}
          {askOn() ? <li role="option" aria-selected={sw.idx === list.length} ref={sw.idx === list.length ? selected : null} data-sw-ask="" onClick={askFromSwitcher}>
            <span><b>Ask FinCom Assistant</b><br /><span className="note">“{sw.q}”{S.view === "company" && CO() ? " · about " + CO().name : ""}</span></span></li> : null}
        </ul>
        <div className="swfoot">
          <Button className="btn small" onClick={() => doAct("swHome")}>All clients</Button>
          <Button className="btn small" onClick={() => doAct("swAdd")}>Add client</Button>
        </div>
      </div>, modal);
}
