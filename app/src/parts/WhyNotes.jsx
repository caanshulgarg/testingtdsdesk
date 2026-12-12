// Every disabled button says why (owner's spec K3, 04-Oct-2026): on hover (its title) AND beside it in plain sight. This
// part puts the button's title, in small grey words, just after each disabled button of the page (the old HTML pieces
// too), and takes the words away when the button is enabled again or goes. A button whose reason is already written
// beside it (an element marked data-why in the same row) gets nothing more.
import { useEffect } from "react";

const ROOTS = ["app", "cobar", "modal"];
function shown(el) { return !!(el && el.offsetParent !== null); }
// speed part 2 (WhyNotes ran in the frame that draws a page: Bank, Transactions): every size and text is read first, then
// every note put in, changed or taken out, so the browser lays the page out once for it, not again after each note. What
// a note put in, changed or taken out earlier in the same pass does to the words around a later button is counted as
// before (ed)
function said(b, why, ed) {
  for (let p = b.parentElement, up = 0; p && up < 2; p = p.parentElement, up++) {
    if (p.querySelector("[data-why]")) return true;
    let t = (p.innerText || "").replace(b.innerText || "", "");
    ed.gone.forEach((s) => { if (p.contains(s)) t = t.replace(s.textContent, ""); });
    ed.text.forEach((w, s) => { if (p.contains(s)) t = t.replace(s.textContent, w); });
    ed.add.forEach(([x, w]) => { if (p.contains(x)) t += "\n" + w; });
    if (why.length > 8 && t.includes(why.slice(0, 25))) return true;
  }
  return false;
}
export function whyPass() {
  const ed = { gone: new Set(), text: new Map(), add: [] }, stale = [];
  ROOTS.forEach((id) => {
    const root = document.getElementById(id);
    if (!root) return;
    root.querySelectorAll("button[disabled]").forEach((b) => {
      const why = (b.getAttribute("title") || "").trim(), next = b.nextElementSibling;
      const has = next && next.classList.contains("why-note");
      if (!why || !shown(b) || b.closest(".tsign-wrap, [data-no-why]") || (!has && said(b, why, ed))) { if (has) ed.gone.add(next); return; }
      if (has) { if (next.textContent !== why) ed.text.set(next, why); return; }
      ed.add.push([b, why]);
    });
    // a note whose button is gone, enabled or says something else (the page as it stands once the notes above are done)
    root.querySelectorAll(".why-note").forEach((s) => {
      if (ed.gone.has(s)) return;
      let b = s.previousElementSibling; while (b && ed.gone.has(b)) b = b.previousElementSibling;
      if (!b || b.tagName !== "BUTTON" || !b.disabled || (b.getAttribute("title") || "").trim() !== (ed.text.has(s) ? ed.text.get(s) : s.textContent)) stale.push(s);
    });
    // (taken out before the next root's buttons are looked at, as before)
    stale.splice(0).forEach((s) => ed.gone.add(s));
  });
  ed.gone.forEach((s) => s.remove());
  ed.text.forEach((w, s) => { s.textContent = w; });
  ed.add.forEach(([b, why]) => { const s = document.createElement("span"); s.className = "why-note"; s.textContent = why; s.dataset.whyFor = ""; b.after(s); });
}

export default function WhyNotes() {
  useEffect(() => {
    let raf = 0;
    const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; try { whyPass(); } catch (e) { /* never in the way of the page */ } }); };
    const mo = new MutationObserver((list) => { if (list.some((m) => !(m.target.classList && m.target.classList.contains("why-note")))) soon(); });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "title"] });
    soon();
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return null;
}
