// next-bank-hint-row (the reviews of 01-Dec-2026: a hint in the flow moved the lines under a click; one floating under
// the box covered the next line's controls): on a computer's table the "New ledger: … Create" hint is one line inside
// its own line's height, over that line's Balance and Status, its right edge just left of the ledger box (newled.css).
// Here its width is set: those two columns, or from Deposit on when they are too narrow for it; never over Particulars
// unless the room after it is too short for the name, and never over the frozen columns.
// It takes no clicks but its button's (pointer-events), and a press on its words neither moves focus nor opens the line.
let shown = null;
export function nlPlace(tr) {
  const h = tr && tr.querySelector && tr.querySelector("td.lg .nl-hint");
  if (!h) return;
  h.style.maxWidth = "";
  h.classList.remove("nl-short");
  if (!h.offsetWidth || getComputedStyle(h).position !== "absolute") return; // hidden, or a phone's card (in the flow)
  const td = h.closest("td"), st = td.previousElementSibling, bal = st && st.previousElementSibling, dep = bal && bal.previousElementSibling;
  if (!bal) return;
  const right = td.getBoundingClientRect().left - 4;
  let w = right - bal.getBoundingClientRect().left - 4;
  if (w < 200 && dep) w = right - dep.getBoundingClientRect().left - 4;
  // the classic look keeps that (sixth review M8); the rules below are the new look's table only (.lt-fit)
  const tb = td.closest("table");
  if (tb && tb.classList.contains("lt-fit")) {
    // (fifth review L2) the hard left edge: the frozen columns' right and the box's left; and Particulars' right while
    // there is room after it (the line's details open hide columns: their cells are no measure then)
    const wb = tr.closest(".bk-tablewrap"), pt = tr.querySelector("td.pt");
    let hard = wb ? wb.getBoundingClientRect().left : -1e6;
    tr.querySelectorAll("td[data-frz]").forEach((f) => { hard = Math.max(hard, f.getBoundingClientRect().right); });
    const soft = pt && pt !== td && pt.offsetWidth ? Math.max(hard, pt.getBoundingClientRect().right) : hard;
    // (fourth review M1) the compact table (.lt-tight: Status a dot of 30 px) or one that scrolls sideways: from
    // Particulars' right on, so the name can be read
    if (w < 260 && /\blt-(tight|scroll)\b/.test(tb.className)) w = Math.max(w, right - soft - 4);
    w = Math.min(w, right - soft - 4);
    // (fifth review M1, M2) still too short for the name (a small window, the menu open, a Ledger kept wide and pinned at
    // the right): over Particulars too (the hint shows only while its box has focus), never over the frozen columns
    if (w < 170) w = Math.max(w, right - hard - 4);
  }
  h.style.maxWidth = Math.max(80, Math.floor(w)) + "px";
  // and the name before the words: "New ledger:" and the group give way (the hint's title and name still say them)
  const b = tb && tb.classList.contains("lt-fit") && h.querySelector("b"), tx = b && b.parentElement;
  if (b && (b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > tx.getBoundingClientRect().right + 1)) h.classList.add("nl-short");
  shown = h;
  nlFit(h);
}
// its line partly under the table's sticky header or totals: the hint hidden (they are over it, z-index; this keeps a
// sliver of it from showing at their edge), shown again once the line is wholly between them
function nlFit(h) {
  const tr = h.closest("tr"), wrap = tr && tr.closest(".bk-tablewrap");
  if (!wrap) return;
  const r = tr.getBoundingClientRect(), wb = wrap.getBoundingClientRect(), th = wrap.querySelector("thead th"), ft = wrap.querySelector("tfoot td");
  const top = th ? Math.max(wb.top, th.getBoundingClientRect().bottom) : wb.top, bot = ft ? Math.min(wb.bottom, ft.getBoundingClientRect().top) : wb.bottom;
  h.classList.toggle("nl-off", r.top < top - 1 || r.bottom > bot + 1);
}
// (review 4) the keys go to the hint's button only when it can take focus: its line brought wholly between the header and
// the totals first; false when it still cannot show (the browser's own Tab then goes on, never stuck)
function nlReveal(h) {
  const tr = h.closest("tr"), wrap = tr && tr.closest(".bk-tablewrap");
  if (wrap) {
    const r = tr.getBoundingClientRect(), wb = wrap.getBoundingClientRect(), th = wrap.querySelector("thead th"), ft = wrap.querySelector("tfoot td");
    const top = th ? Math.max(wb.top, th.getBoundingClientRect().bottom) : wb.top, bot = ft ? Math.min(wb.bottom, ft.getBoundingClientRect().top) : wb.bottom;
    if (r.top < top) wrap.scrollTop -= Math.ceil(top - r.top) + 2; else if (r.bottom > bot) wrap.scrollTop += Math.ceil(r.bottom - bot) + 2;
    nlFit(h);
  }
  return !h.classList.contains("nl-off");
}
const showing = (h) => { const a = document.activeElement; return !!h && h.isConnected && (h.classList.contains("nl-keep") || (a && (h.parentElement.contains(a) || (a.classList && a.classList.contains("kb-live"))))); };
// a press on the hint's words (not its button): the box keeps focus, so the hint stays; nothing under it opens
export function nlOnHint(ev) {
  const h = shown;
  // shown only with focus in its cell or the keys on its line: no layout read on a press otherwise
  if (!showing(h) || !h.offsetWidth || h.classList.contains("nl-off")) return false;
  const q = h.getBoundingClientRect();
  return ev.clientX >= q.left && ev.clientX <= q.right && ev.clientY >= q.top && ev.clientY <= q.bottom;
}
if (typeof document === "object" && !window.__nlPlaceOn) {
  window.__nlPlaceOn = true;
  document.addEventListener("focusin", (ev) => {
    const t = ev.target, td = t && t.closest && t.closest("td.lg");
    if (td && td.querySelector(".nl-hint")) nlPlace(td.closest("tr"));
  }, true);
  document.addEventListener("mousedown", (ev) => {
    if (!(ev.target.closest && ev.target.closest(".nl-hint button")) && nlOnHint(ev)) ev.preventDefault();
  }, true);
  // Tab in the box: to the hint's button (Create, or Use it); the hint shows only while the box has focus, so the browser,
  // leaving the box first, would find the button gone. A name Tally has, typed in full, sets the ledger as the box is left
  // and the hint goes with it: then to the line's voucher type
  // the window's width changed while a hint shows: its width again
  window.addEventListener("resize", () => { if (showing(shown) && shown.offsetWidth) nlPlace(shown.closest("tr")); });
  document.addEventListener("scroll", () => { if (showing(shown)) nlFit(shown); }, true);
  // Shift+Tab from the line's voucher type: back to the hint's button, then the box (the button shows only while focus
  // is in the box or on it, so the browser would pass it by)
  document.addEventListener("keydown", (ev) => {
    const t = ev.target;
    if (ev.key !== "Tab" || !ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey || !t || !t.dataset || t.dataset.vt === undefined) return;
    const tr = t.closest("tr"), h = tr && tr.querySelector("td.lg .nl-hint"), btn = h && h.querySelector("button");
    if (!btn || getComputedStyle(h).position === "static" || !nlReveal(h)) return;
    ev.preventDefault();
    h.classList.add("nl-keep");
    nlPlace(tr);
    btn.focus();
    if (document.activeElement !== btn) { h.classList.remove("nl-keep"); const box = tr.querySelector("[data-bled]"); if (box) box.focus(); }
  }, true);
  document.addEventListener("keydown", (ev) => {
    const t = ev.target;
    if (ev.key !== "Tab" || ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey || !t || !t.dataset || t.dataset.bled === undefined) return;
    const td = t.closest("td.lg"), h = td && td.querySelector(".nl-hint"), btn = h && h.offsetWidth ? h.querySelector("button") : null;
    if (!btn) return;
    const tr = td.closest("tr"), vt = tr && tr.querySelector("[data-vt]");
    if (t.value.trim() && typeof exactLedger === "function" && exactLedger(t.value)) {
      if (vt) { ev.preventDefault(); vt.focus(); }
      return;
    }
    if (!nlReveal(h)) return;
    ev.preventDefault();
    // kept shown while focus moves (newled.css .nl-keep)
    h.classList.add("nl-keep");
    btn.focus();
    if (document.activeElement !== btn) { h.classList.remove("nl-keep"); if (vt) vt.focus(); }
  }, true);
  document.addEventListener("focusout", (ev) => {
    const h = ev.target && ev.target.closest && ev.target.closest(".nl-hint.nl-keep");
    if (h) setTimeout(() => { if (!h.contains(document.activeElement)) h.classList.remove("nl-keep"); }, 0);
  }, true);
}
