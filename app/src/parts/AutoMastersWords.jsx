// next-fix-auto-masters: where a client's ledger list's date is shown, its quiet refresh from Tally in plain words
// (lib/autoMasters.js): "Ledgers from Tally: updating…", then "Ledgers from Tally: updated 20:15", or why not and when
// FinCom asks again. Nothing when nothing was asked in this page. (lead: words put before it, as " · ")
export const autoMastersText = (cid) => (cid && globalThis.FCAutoMasters ? globalThis.FCAutoMasters.words(cid) : null);
export default function AutoMastersWords({ cid, lead, block }) {
  const w = autoMastersText(cid);
  if (!w) return null;
  const T = block ? "div" : "span";
  return <T className={block ? "led-status-line" : "muted"} data-auto-masters={w.ph} role="status">{lead || ""}{w.text}</T>;
}
