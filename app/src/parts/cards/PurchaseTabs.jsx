// Purchase's two pages (the owner, 17-Dec-2026: "There should be separate tab in purchase"): Bills and Credit cards, the
// row over the page's states. Credit cards is the bank statements' page showing the client's credit cards (S.cardTab:
// parts/cards/Card.jsx, src/js/96-bank-card.js). Small, in the app's first file (Main.jsx), its style in src/css/app.css

// Purchase: Bills · Credit cards (the bills' pages, or the cards')
export default function PurchaseTabs() {
  const on = S.tab === "bank" && !!S.cardTab;
  const go = (card) => () => {
    if (card === on) return;
    const run = () => { if (card) { goClient("bank"); S.cardTab = true; } else { S.cardTab = false; goClient("bills"); } render(); window.scrollTo(0, 0); };
    if (window.FinComNav) window.FinComNav.go(run); else run();
  };
  return <nav className="pc-tabs" aria-label="Purchase" data-purchase-tabs="">
    <button type="button" className="pc-tab" data-purchase-tab="bills" aria-current={on ? undefined : "page"} onClick={go(false)}>Bills</button>
    <button type="button" className="pc-tab" data-purchase-tab="cards" aria-current={on ? "page" : undefined} onClick={go(true)}>Credit cards</button>
  </nav>;
}

