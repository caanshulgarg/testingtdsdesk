// next-bank-hint-row (the independent review, 01-Dec-2026: a click on a line below the active one was lost when the
// hint, in the flow, hid and the lines moved up between mouse down and up): on a computer's table the "New ledger: …
// Create" hint floats (newled.css), so showing or hiding it moves no line. Here it is put just under the line's ledger
// box, or just over it when under would leave the table's view (the totals row, the bar at the foot, the window's
// bottom), before the ledger list is drawn (src/js/23 acDraw opens the list beyond the hint, never over it).
export function nlPlace(tr) {
  const h = tr && tr.querySelector && tr.querySelector("td.lg .nl-hint");
  if (!h) return;
  h.style.top = ""; h.style.bottom = "";
  if (!h.offsetHeight || getComputedStyle(h).position !== "absolute") return; // hidden, or a phone's card (in the flow)
  const td = h.closest("td"), box = td && td.querySelector(".bs-led");
  if (!box) return;
  const tb = td.getBoundingClientRect(), bb = box.getBoundingClientRect();
  h.style.top = Math.round(bb.bottom - tb.top + 2) + "px";
  let lim = window.innerHeight;
  const wrap = tr.closest(".bk-tablewrap"), foot = wrap && wrap.querySelector("tfoot"), bar = document.querySelector(".bs-bankbar");
  [wrap && wrap.getBoundingClientRect().bottom, foot && foot.offsetHeight ? foot.getBoundingClientRect().top : 0, bar && bar.offsetHeight ? bar.getBoundingClientRect().top : 0]
    .forEach((y) => { if (y > 0) lim = Math.min(lim, y); });
  if (h.getBoundingClientRect().bottom > lim - 2) { h.style.top = "auto"; h.style.bottom = Math.round(tb.bottom - bb.top + 2) + "px"; }
}
// focus coming into a line's ledger box or its hint: placed before the box's own focus handlers draw the list
if (typeof document === "object" && !window.__nlPlaceOn) {
  window.__nlPlaceOn = true;
  document.addEventListener("focusin", (ev) => {
    const t = ev.target, td = t && t.closest && t.closest("td.lg");
    if (td && td.querySelector(".nl-hint")) nlPlace(td.closest("tr"));
  }, true);
  // Tab in the box goes to the hint's button (Create, or Use it): the hint shows only while the box has focus, so the
  // browser, leaving the box first, would find the button gone and drop focus on the page
  document.addEventListener("keydown", (ev) => {
    const t = ev.target;
    if (ev.key !== "Tab" || ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey || !t || !t.dataset || t.dataset.bled === undefined) return;
    const td = t.closest("td.lg"), h = td && td.querySelector(".nl-hint"), btn = h && h.offsetHeight ? h.querySelector("button") : null;
    if (!btn) return;
    ev.preventDefault();
    // kept shown while focus moves (newled.css .nl-keep): leaving the box would hide it before the button takes focus
    h.classList.add("nl-keep");
    btn.focus();
    if (document.activeElement !== btn) h.classList.remove("nl-keep");
  }, true);
  document.addEventListener("focusout", (ev) => {
    const h = ev.target && ev.target.closest && ev.target.closest(".nl-hint.nl-keep");
    if (h) setTimeout(() => { if (!h.contains(document.activeElement)) h.classList.remove("nl-keep"); }, 0);
  }, true);
}
