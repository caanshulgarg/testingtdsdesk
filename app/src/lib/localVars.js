// (speed, 6,000-line statements) a size the bank page measures (--bk-fill, --bk-top, --bk-dr-h: the table's box and the
// line's panel; --toast-lift: the message above the Bank bar) was set on <html>, and a custom property there is inherited
// by every element: each change had the browser work out the style of the whole page again (146,000 elements and 1.5 s,
// twice, when a line was ticked with 3,100 lines drawn). They are registered as not inherited (@property, localVars.css)
// and given to the few elements that use them by one style rule of their own, so a change restyles those elements only.
// <html> still carries each value (it is only that element's own now): what reads it there reads it as before.
const USERS = {
  "--bk-fill": "#app .bk-space .bk-tablewrap, .bsp-drawer",
  "--bk-top": ".bsp-drawer",
  "--bk-dr-h": ".bsp-drawer",
  "--toast-lift": "#toast",
  // speed part 2: the header's height (TopBar.jsx), for what stays in view under it
  "--head-h": "#app .sbar-band, .tally-pop, #app .tpg-dl-head, #app .bk-smart .bk-tablewrap, #app .bk-smart table.bk-table > tbody > tr, .bsp-drawer",
};
let sheet = null, rules = {};
function rule(k) {
  // (review) its <style> taken out of the page: made again
  if (sheet && !(sheet.ownerNode && sheet.ownerNode.isConnected)) { sheet = null; rules = {}; }
  if (rules[k]) return rules[k];
  if (!sheet) { const el = document.createElement("style"); el.setAttribute("data-local-vars", ""); document.head.appendChild(el); sheet = el.sheet; }
  sheet.insertRule(USERS[k] + " {}", sheet.cssRules.length);
  return (rules[k] = sheet.cssRules[sheet.cssRules.length - 1]);
}
// v "" or null: taken away
export function setLocalVar(k, v) {
  const hs = document.documentElement.style, x = v == null ? "" : String(v);
  if (hs.getPropertyValue(k) !== x) { if (x) hs.setProperty(k, x); else hs.removeProperty(k); }
  if (!USERS[k]) return;
  // (review) the rule's own value compared, so a write that once failed is made the next time
  try { const r = rule(k); if (r.style.getPropertyValue(k) !== x) { if (x) r.style.setProperty(k, x); else r.style.removeProperty(k); } } catch (e) { /* the root's value stays */ }
}
