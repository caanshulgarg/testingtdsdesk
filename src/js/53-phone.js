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
    // next-design-phone: the TDS deductions, the GST tables and Payroll's employees join the one phone pattern (compact cards)
    const optIn = t.matches(CARDS_IN);
    if (t.classList.contains("nocards") || !t.tHead || !t.tHead.rows.length || (!optIn && t.closest("[data-phone-scroll]"))){ if (t.classList.contains("cards") && t.closest("[data-phone-scroll]")) t.classList.remove("cards"); return; }
    // a column under a group heading (3B 6.1: Tax paid through ITC) is named with it
    const grp = []; [...t.tHead.rows].slice(0, -1).forEach(row => { let i = 0; if (row.cells.length > 1) [...row.cells].forEach(c => { const n = c.colSpan || 1, g = c.textContent.trim(); for (let j = 0; j < n; j++) if (g) grp[i + j] = g; i += n; }); });
    const heads = []; [...t.tHead.rows[t.tHead.rows.length - 1].cells].forEach(c => { const n = c.colSpan || 1, txt = (c.getAttribute("aria-label") || c.textContent || "").replace(/[▲▼⇅↑↓]/g, "").trim(); for (let i = 0; i < n; i++) heads.push(grp[heads.length] ? grp[heads.length] + " · " + txt : txt); });
    // the foot's totals too (shell audit: the Clients total card was numbers with no names); an empty foot cell stays unnamed
    if (t.tFoot) [...t.tFoot.rows].forEach(r => { let i = 0; [...r.cells].forEach(c => { const want = c.colSpan > 1 || !c.textContent.trim() ? "" : (heads[i] || ""); if (c.getAttribute("data-label") !== want) c.setAttribute("data-label", want); i += c.colSpan || 1; }); });
    [...t.tBodies].forEach(b => [...b.rows].forEach(r => { let i = 0; [...r.cells].forEach(c => { const want = c.colSpan > 1 ? "" : (heads[i] || ""); if (c.getAttribute("data-label") !== want) c.setAttribute("data-label", want); i += c.colSpan || 1; }); cardKeys(r); }));
    if (!t.classList.contains("cards")) t.classList.add("cards");
  });
}
// next-design-phone (docs/design/phone-tokens.md): a card row is compact, about 80 px: the key label on the
// left, the key amount on the right, two short facts under them; a tap opens every other cell (nothing is dropped)
const CARDS_IN = ".wd-table,.tg-fit,#payEmpTable", CARDS_OWN_TAP = ".bs-grid";
const LABEL_HEAD = /^(particulars|party|name|supplier|customer|client|employee|deductee|description|vendor|ledger name)\b/i, FACT_HEAD = /\b(date|status)\b/i;
const WARN = ".bad,.wd-chip,.tag.warn,[data-pan-box]";
const NUM_RE = /^[-−+(]?\s*₹?\s*\d[\d,]*(\.\d+)?\)?\s*(Dr|Cr)?$/, DATE_RE = /^\d{1,2}[-/ ][A-Za-z0-9]{2,3}[-/ ]\d{2,4}$/;
function cardKeys(r){
  const cs = [...r.cells], txt = c => (c.textContent || "").replace(/\s+/g, " ").trim();
  if (cs.length < 3 || cs.some(c => c.colSpan > 1)){ r.removeAttribute("data-card"); return; }
  const k = new Map(), free = c => !k.has(c), ctl = c => !!c.querySelector("button,select,input,a,summary");
  // one tick in the tick's place, the row's own (Purchase's Book TDS lay over it: a tap to select dropped TDS); others open with their label
  const ck = cs.find(c => !txt(c) && c.querySelector("input[type=checkbox]")); if (ck) k.set(ck, "chk");
  // the key label: the column that names the row (Particulars, Supplier, Name…), else the first text that is no figure or date
  const head = c => c.getAttribute("data-label") || "", isDate = c => DATE_RE.test(txt(c)) || /\bdate\b/i.test(head(c));
  const can = c => free(c) && txt(c).length > 1 && !NUM_RE.test(txt(c)) && !isDate(c) && !c.querySelector("select,input");
  const lab = cs.find(c => can(c) && LABEL_HEAD.test(head(c))) || cs.find(can);
  if (lab) k.set(lab, "label");
  // a table names its key amount by its column heading (data-card-amt); otherwise the first figure in the row
  const want = (r.closest("table") || r).getAttribute("data-card-amt");
  const amt = cs.find(c => free(c) && (want ? c.getAttribute("data-label") === want : NUM_RE.test(txt(c)))); if (amt) k.set(amt, "amt");
  // a bank line's ledger: its live box on the card, once (no copy of its words beside it: a copy went stale and doubled the card)
  const led = r.closest(CARDS_OWN_TAP) && cs.find(c => free(c) && /^ledger$/i.test(head(c))), li = led && led.querySelector("input");
  if (li && li.value) k.set(led, "led");
  // a warning (a chip, a red figure, a missing PAN) never waits for the tap: a line of its own
  cs.forEach(c => { if (free(c) && (txt(c) || c.querySelector("[data-pan-box]")) && (c.matches(WARN) || c.querySelector(WARN))) k.set(c, "warn"); });
  // the two facts: the date and the status first, when the row has them
  // (a date that is a button, a bank line's, which opens the line: still a fact)
  const facts = cs.filter(c => free(c) && txt(c) && txt(c) !== "—" && txt(c).length <= 30 && (isDate(c) ? !c.querySelector("select,input") : !c.querySelector("button,select,input,summary")));
  facts.sort((x, y) => FACT_HEAD.test(head(y)) - FACT_HEAD.test(head(x))).slice(0, 2).sort((x, y) => cs.indexOf(x) - cs.indexOf(y))
    .forEach(c => k.set(c, NUM_RE.test(txt(c)) ? "subn" : "sub"));
  let more = 0; cs.forEach(c => { const v = k.get(c) || (more++, "more"); if (c.getAttribute("data-k") !== v) c.setAttribute("data-k", v); });
  r.setAttribute("data-card", more ? "more" : "");
  if (more && !r.hasAttribute("aria-expanded")) r.setAttribute("aria-expanded", "false");
}
// tab strips that run past a phone screen: a fade at the edge while more tabs wait (data-more)
function stripMore(n){ const m = n.scrollWidth - n.clientWidth - n.scrollLeft > 2; if (n.hasAttribute("data-more") !== m) n.toggleAttribute("data-more", m); }
const STRIPS = "#app nav.sbar:not([aria-label=Status]),#app [role=tablist],#app nav.nl-tabs,#app nav.pc-tabs";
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
    new MutationObserver(() => { if (PHONE.matches && !queued){ queued = true; requestAnimationFrame(run); } }).observe(app, {childList: true, subtree: true, attributes: true, attributeFilter: ["class"]}); run(); };  // class too: a card's keys follow the row's state (a ledger chosen, a warning), not only a re-render
  watch();
  const flip = () => { if (PHONE.matches) cardLabels(); else cardsOff(); };
  if (PHONE.addEventListener) PHONE.addEventListener("change", flip); else if (PHONE.addListener) PHONE.addListener(flip);
}
