// The browser's leave to reach FinCom Bridge on this computer (next-fix-local-allow, 04-Dec-2026; the owner, on a shared
// Windows server where the bridge and Tally were fine and only Chrome's site permission was missing: plain words, said
// once, one obvious next step). Chrome 142+ asks before a site may reach 127.0.0.1 (Local Network Access); in Site settings
// Chrome 145+ calls it "Apps on device" (permission "loopback-network"), 142-144 "Local network access" (one permission,
// "local-network-access"): the labels of chromium's components/site_settings_strings.grdp, as lib/ownBridge.js BLOCKED.
//   AllowSteps  the numbered steps (card: with "Come back here and press Check again", and a small picture)
//   AllowOpt    one quiet optional line, with Show me how, for a browser whose own bridge FinCom's cloud hears anyway
import { useState } from "react";

// the browser's main version (0: not known)
export function chromeV() {
  try {
    const d = typeof navigator === "object" && navigator.userAgentData, b = d && [].concat(d.brands || []).find((x) => /Chrom|Edge/.test(x.brand));
    if (b && Number(b.version)) return Number(b.version);
    const m = /(?:Chrome|Edg)\/(\d+)/.exec((typeof navigator === "object" && navigator.userAgent) || "");
    return m ? Number(m[1]) : 0;
  } catch (e) { return 0; }
}
const edge = () => { try { return /Edg\//.test(navigator.userAgent || ""); } catch (e) { return false; } };
// what the setting is called in this browser, with the other name in case
export const allowLabel = (v = chromeV()) => v >= 145 || !v ? "“Apps on device” (some versions call it “Local network access”)" : "“Local network access” (newer versions call it “Apps on device”)";
export function allowSteps(card) {
  const s = ["Click the icon at the left of the address bar.", edge() ? "Click Permissions for this site (Chrome: Site settings)." : "Click Site settings.", "Next to " + allowLabel() + ", choose Allow."];
  return card ? s.concat("Come back here and press Check again.") : s;
}
// the address bar, its icon at the left marked (aria-hidden: the steps say it)
const PIC = <svg className="tsm-allow-pic" viewBox="0 0 220 34" width="220" height="34" aria-hidden="true">
  <rect x="1" y="5" width="218" height="24" rx="12" fill="none" stroke="currentColor" strokeOpacity=".35" />
  <circle cx="17" cy="17" r="9" fill="none" stroke="var(--accent, #2563eb)" strokeWidth="2" />
  <path d="M12.5 14.5h9M12.5 19.5h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  <rect x="34" y="13" width="90" height="8" rx="4" fill="currentColor" fillOpacity=".18" />
  <path d="M17 33l-4-4h8z" fill="var(--accent, #2563eb)" /></svg>;
export function AllowSteps({ card = false }) {
  return <div className="tsm-allow" data-tsm-allow={card ? "card" : "opt"}>
    {card && PIC}
    <ol className="tsm-allow-steps" data-tsm-allow-steps="">{allowSteps(card).map((t, i) => <li key={i}>{t}</li>)}</ol></div>;
}
export function AllowOpt() {
  const [open, setOpen] = useState(false);
  return <div className="tsm-note" data-tsm-allow-opt="">{"For faster updates, allow this site to reach apps on this computer. "}
    <button type="button" className="linkbtn" data-tsm-allow-how="" aria-expanded={open ? "true" : "false"} onClick={() => setOpen(!open)}>{open ? "Hide" : "Show me how"}</button>
    {open && <AllowSteps />}</div>;
}
