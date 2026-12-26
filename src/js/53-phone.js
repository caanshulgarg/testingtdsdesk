/* ================================================================== */
/* Phone (review item 38): at 600 px and less every table on the page */
/* is shown as cards, one card a row, each value with its column's    */
/* name beside it. The look is in app.css; this only names the cells. */
/* ================================================================== */
const PHONE = typeof matchMedia === "function" ? matchMedia("(max-width:600px)") : null;
// each cell gets data-label from its column's header (colspan counted); a table opts out with class "nocards"
function cardLabels(root){
  if (!PHONE || !PHONE.matches || typeof document === "undefined") return;
  (root || document.getElementById("app") || document).querySelectorAll("table").forEach(t => {
    // ui-tidy (13-Oct-2026): on the TDS, GST, MIS, Reports and Compliance pages a table keeps its columns and scrolls
    // sideways in its own box ([data-phone-scroll], app/src/styles/tidy.css)
    // next-design-phone (proposal): the TDS deductions and the GST tables join the one phone pattern (compact cards)
    const optIn = t.matches(CARDS_IN);
    if (t.classList.contains("nocards") || !t.tHead || !t.tHead.rows.length || (!optIn && t.closest("[data-phone-scroll]"))){ if (t.classList.contains("cards") && t.closest("[data-phone-scroll]")) t.classList.remove("cards"); return; }
    const heads = []; [...t.tHead.rows[t.tHead.rows.length - 1].cells].forEach(c => { const n = c.colSpan || 1, txt = (c.getAttribute("aria-label") || c.textContent || "").replace(/[▲▼⇅↑↓]/g, "").trim(); for (let i = 0; i < n; i++) heads.push(txt); });
    [...t.tBodies].forEach(b => [...b.rows].forEach(r => { let i = 0; [...r.cells].forEach(c => { const want = c.colSpan > 1 ? "" : (heads[i] || ""); if (c.getAttribute("data-label") !== want) c.setAttribute("data-label", want); i += c.colSpan || 1; }); cardKeys(r); }));
    if (!t.classList.contains("cards")) t.classList.add("cards");
  });
}
// next-design-phone (proposal, docs: scratchpad/design/TOKENS.md): a card row is compact, about 80 px: the key label on the
// left, the key amount on the right, two short facts under them; a tap opens every other cell (nothing is dropped)
const CARDS_IN = ".wd-table,.tg-fit", CARDS_OWN_TAP = ".bs-grid";
const NUM_RE = /^[-−+(]?\s*₹?\s*\d[\d,]*(\.\d+)?\)?\s*(Dr|Cr)?$/, DATE_RE = /^\d{1,2}[-/ ][A-Za-z0-9]{2,3}[-/ ]\d{2,4}$/;
function cardKeys(r){
  const cs = [...r.cells], txt = c => (c.textContent || "").replace(/\s+/g, " ").trim();
  if (cs.length < 3 || cs.some(c => c.colSpan > 1)){ r.removeAttribute("data-card"); return; }
  const k = new Map(), free = c => !k.has(c), ctl = c => !!c.querySelector("button,select,input,a,summary");
  cs.forEach(c => { if (!txt(c) && c.querySelector("input[type=checkbox]")) k.set(c, "chk"); });
  const lab = cs.find(c => free(c) && txt(c).length > 1 && !NUM_RE.test(txt(c)) && !DATE_RE.test(txt(c)) && !c.querySelector("select,input"));
  if (lab) k.set(lab, "label");
  const amt = cs.find(c => free(c) && NUM_RE.test(txt(c))); if (amt) k.set(amt, "amt");
  cs.filter(c => free(c) && txt(c) && txt(c) !== "—" && txt(c).length <= 30 && !c.querySelector("button,select,input,summary")).slice(0, 2)
    .forEach(c => k.set(c, NUM_RE.test(txt(c)) ? "subn" : "sub"));
  let more = 0; cs.forEach(c => { const v = k.get(c) || (more++, "more"); if (c.getAttribute("data-k") !== v) c.setAttribute("data-k", v); });
  r.setAttribute("data-card", more ? "more" : "");
  if (more && !r.hasAttribute("aria-expanded")) r.setAttribute("aria-expanded", "false");
}
// tab strips that run past a phone screen: a fade at the edge while more tabs wait (data-more)
function stripMore(n){ const m = n.scrollWidth - n.clientWidth - n.scrollLeft > 2; if (n.hasAttribute("data-more") !== m) n.toggleAttribute("data-more", m); }
const STRIPS = "#app nav.sbar:not([aria-label=Status]),#app [role=tablist]";
if (typeof document !== "undefined"){
  document.addEventListener("click", (ev) => {
    const r = PHONE && PHONE.matches && ev.target.closest && ev.target.closest("table.cards tr[data-card=more]");
    // a row that opens its own details on a tap (a bank line: the drawer) keeps that, not this
    if (!r || r.closest(CARDS_OWN_TAP) || ev.target.closest("button,a,input,select,label,summary,textarea,[role=button],[contenteditable]")) return;
    const open = !r.hasAttribute("data-open"); r.toggleAttribute("data-open", open); r.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("scroll", (ev) => { const n = ev.target; if (n && n.matches && n.matches(STRIPS)) stripMore(n); }, true);
}
function cardsOff(){ if (typeof document !== "undefined") document.querySelectorAll("#app table.cards").forEach(t => t.classList.remove("cards")); }
if (typeof document !== "undefined" && PHONE && typeof MutationObserver === "function"){
  let queued = false;
  const run = () => { queued = false; cardLabels(); document.querySelectorAll(STRIPS).forEach(stripMore); };
  const watch = () => { const app = document.getElementById("app"); if (!app) return setTimeout(watch, 300);
    new MutationObserver(() => { if (PHONE.matches && !queued){ queued = true; requestAnimationFrame(run); } }).observe(app, {childList: true, subtree: true}); run(); };
  watch();
  const flip = () => { if (PHONE.matches) cardLabels(); else cardsOff(); };
  if (PHONE.addEventListener) PHONE.addEventListener("change", flip); else if (PHONE.addListener) PHONE.addListener(flip);
}
