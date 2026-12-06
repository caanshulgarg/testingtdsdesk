// The browser's leave to reach FinCom Bridge on this computer (next-fix-local-allow, 04-Dec-2026; the owner, on a shared
// Windows server where the bridge and Tally were fine and only Chrome's site permission was missing: plain words, said
// once, one obvious next step). Chrome 142+ asks before a site may reach 127.0.0.1 (Local Network Access); in Site settings
// Chrome 145+ calls it "Apps on device" (permission "loopback-network"), 142-144 "Local network access" (one permission,
// "local-network-access"): the labels of chromium's components/site_settings_strings.grdp, as lib/ownBridge.js BLOCKED.
//   AllowSteps  the numbered steps (card: with "Come back here and press Check again", and a small picture)
//   AllowOpt    one quiet optional line, with Show me how, for a browser whose own bridge FinCom's cloud hears anyway
import { useEffect, useState } from "react";

// what the setting is called (review of round 0, L3: the name differs by browser version; nothing said of other browsers)
export const allowLabel = () => "“Local network access” or “Apps on device” (the name differs by browser version)";
export function allowSteps(card) {
  const s = ["Click the icon at the left of the address bar.", "Click Site settings.", "Next to " + allowLabel() + ", choose Allow."];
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
// (review of round 0, M2: what does not work until then, plainly; S.allowHow: "Show me how" of a message, src/js/24 BLOCKED)
export const OPT = "Until you allow this site to reach apps on this computer, a few Tally actions from this browser will not work: removing an entry from Tally, the FVU check, reading ledgers straight from Tally. ";
// (review of round 1: the browser not asked yet, "prompt": Allow asks it here too (onAllow); the steps by hand once it
// showed no box (noBox)); review of round 2 (3): the person's Hide wins over noBox until the browser is asked again
export function AllowOpt({ onAllow, busy = false, noBox = false }) {
  const [open, setOpen] = useState(() => { const v = typeof S === "object" && !!S.allowHow; if (v) S.allowHow = 0; return v; });
  const [hid, setHid] = useState(false);
  useEffect(() => { if (noBox) setHid(false); }, [noBox]);
  const shown = open || (noBox && !hid);
  return <div className="tsm-note" data-tsm-allow-opt="">{OPT}
    {onAllow && <button type="button" className="btn tpt-btn" data-tsm-allow-go="" disabled={busy} onClick={onAllow}>{busy ? "Asking…" : "Allow"}</button>}{onAllow && " "}
    <button type="button" className="linkbtn" data-tsm-allow-how="" aria-expanded={shown ? "true" : "false"} onClick={() => { setOpen(!shown); setHid(shown); }}>{shown ? "Hide" : "Show me how"}</button>
    {shown && <AllowSteps />}</div>;
}
