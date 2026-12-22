// #/get-bridge?t=<token> (tally-connect W3, F1's "Tally on another computer? Get the download link"): no sign-in, FinCom
// itself not started. The same setup as Download FinCom Bridge, named with the one-time install token so the bridge links
// itself to the firm (FinCom's cloud honours the token once, within 10 minutes of its making).
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { clearBoot } from "../boot.js";
import { okToken, tokenFile } from "../lib/connectStatus.js";

const tokenOf = () => { const m = /[?&]t=([^&]*)/.exec(String(location.hash || "")); return m ? decodeURIComponent(m[1]).toLowerCase() : ""; };
function GetBridge() {
  const [t] = useState(tokenOf), [set, setSet] = useState(undefined);
  useEffect(() => { fetch("assets/bridge-go/latest.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((m) => setSet(m && m.setup ? m.setup : null)).catch(() => setSet(null)); }, []);
  const file = set ? set.url.split("/").pop() : "", href = set ? "assets/bridge-go/" + file + "?v=" + String(set.sha256 || "").slice(0, 12) : "";
  const go = () => { const a = document.createElement("a"); a.href = href; a.download = tokenFile(file, t); document.body.appendChild(a); a.click(); a.remove(); };
  // (the token leaves the address once the download starts: not kept in history or shared on by a copy of the address)
  useEffect(() => { if (set && okToken(t)) { go(); try { history.replaceState(null, "", location.pathname + location.search + "#/get-bridge"); } catch (e) { /* the address as it is */ } } }, [set]);
  return <main style={{ maxWidth: 560, margin: "12vh auto", padding: "0 16px" }} data-get-bridge="">
    <h1 style={{ fontSize: 24 }}>FinCom Bridge</h1>
    {!okToken(t) ? <p data-get-bridge-bad="">This download link is not complete. Ask for a new link from the Tally page in FinCom.</p>
      : set === undefined ? <p>Getting the download…</p>
      : !set ? <p>The download is not on this site yet.</p>
      : <><p>Your download has started. Open it on this computer, the one that has Tally: it connects your clients by itself.</p>
        <button type="button" className="btn primary" onClick={go} data-get-bridge-dl="">Download again</button>
        <p className="note">The link works once, for 10 minutes. Windows 10 or 11.</p></>}
  </main>;
}
export function mountGetBridge() {
  clearBoot();
  const el = document.createElement("div"); el.id = "fincom-get-bridge"; document.body.appendChild(el);
  createRoot(el).render(<GetBridge />);
}
