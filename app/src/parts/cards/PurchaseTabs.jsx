// Purchase's pages (the owner, 17-Dec-2026: "There should be separate tab in purchase"; 18-Dec-2026: "I can not see our
// purchase register and 2B upfront, and then redo of it and final credit to be taken .. purchase should have proper tab in
// which all these details should be there"): Bills · Purchase register · GSTR-2B · Reconciliation · Final ITC · Credit
// cards, the row over the page's states. Credit cards is the bank statements' page showing the client's credit cards
// (S.cardTab: parts/cards/Card.jsx, src/js/96-bank-card.js). The four GST pages are the books' "purch-…" pages
// (S.booksTab), drawn by screens/gst/PurchaseGst.jsx in the Books screen's file with the GST page's own parts (the input
// register, 2B, the 2B reconciliation, the final credit for 3B). Small, in the app's first file (Main.jsx), its style in
// src/css/app.css.
//
// Their address: #/c/<client>/books/purch-<tab>/<state code>/<YYYYMM>. Route (src/js/52-routes.js) is taught them here,
// not in legacy.js (its size budget): this file runs after legacy.js and before the first address is read.
export const PURCH_TABS = [["register", "Purchase register"], ["2b", "GSTR-2B"], ["reco", "Reconciliation"], ["itc", "Final ITC"]];
const R = typeof Route === "object" ? Route : null;
if (R && !R.purch) {
  R.purch = 1;
  R.BOOKS = new RegExp(R.BOOKS.source.replace("^(", "^(purch|"));
  const more = R.booksMore, apply = R.booksApply;
  R.booksMore = function () { return /^purch/.test(booksTab()) ? (S.gstReg && S.gstYm ? "/" + encodeURIComponent(S.gstReg) + "/" + encodeURIComponent(S.gstYm) : "") : more.call(this); };
  R.booksApply = function (tab, p) {
    if (!/^purch/.test(tab)) return apply.call(this, tab, p);
    if (/^\d{2}$/.test(p[0] || "") && /^\d{6}$/.test(p[1] || "")) { S.gstReg = p[0]; S.gstYm = p[1]; }
  };
}
// a Purchase page of GST: tab (register | 2b | reco | itc); for Reconciliation its view (supplier | bill)
export function purchGo(tab, view, ym, reg) {
  if (reg) S.gstReg = reg;
  if (ym && ym !== S.gstYm) { S.gstYm = ym; if (S.books) S.books.reco = null; }
  if (view) S.purchView = view;
  S.cardTab = false;
  goClient("books:purch-" + tab);
}
if (typeof window !== "undefined") window.purchGo = purchGo;

// Purchase: Bills · Purchase register · GSTR-2B · Reconciliation · Final ITC · Credit cards
export default function PurchaseTabs() {
  const bt = S.tab === "books" && typeof booksTab === "function" ? booksTab() : "";
  const cur = S.tab === "bank" && S.cardTab ? "cards" : /^purch-/.test(bt) ? bt.slice(6) : "bills";
  const go = (k) => () => {
    if (k === cur) return;
    const run = () => { if (k === "cards") { goClient("bank"); S.cardTab = true; render(); } else if (k === "bills") { S.cardTab = false; goClient("bills"); render(); } else purchGo(k); window.scrollTo(0, 0); };
    if (window.FinComNav) window.FinComNav.go(run); else run();
  };
  return <nav className="pc-tabs" aria-label="Purchase" data-purchase-tabs="">
    {[["bills", "Bills"]].concat(PURCH_TABS, [["cards", "Credit cards"]]).map(([k, w]) =>
      <button key={k} type="button" className="pc-tab" data-purchase-tab={k} aria-current={k === cur ? "page" : undefined} onClick={go(k)}>{w}</button>)}
  </nav>;
}
