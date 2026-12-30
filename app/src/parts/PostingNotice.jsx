// next-fix-conn-guarantee-1229: the posting line of lib/postingNotice.js, at the foot of every page for the person whose
// FinCom Bridge posts (or who queued it); a posting going on always shows. A stopped posting's line only on its own
// client's pages; "Got it" or x closes it on this browser for good (next-fix-stop-toast-1230: it comes back only when
// that posting stops again with other entries left).
import { useState } from "react";
import { X } from "lucide-react";
import { postingNotices } from "../lib/postingNotice.js";

const HIDE = "tdsdesk:postnotice-hidden";
const hidden = () => { try { return JSON.parse(localStorage.getItem(HIDE) || "[]"); } catch (e) { return []; } };

export default function PostingNotice() {
  const [, redo] = useState(0);
  let list = [];
  try {
    if (typeof CloudJobs === "object" && typeof TCloud === "object" && TCloud.on()) {
      if (!CloudJobs.list && !CloudJobs.at) CloudJobs.load(false); // once: kept fresh by the live connection (CloudJobs.changed)
      const ob = globalThis.FCOwn && FCOwn.bridge && FCOwn.bridge();
      const client = S.view === "company" ? S.coId || "" : "";
      list = postingNotices(CloudJobs.list, { user: TCloud.me(), bridge: (ob && ob.id) || "", client, hidden: hidden() }, Date.now());
    }
  } catch (e) { list = []; }
  if (!list.length) return null;
  const hide = (key) => { try { localStorage.setItem(HIDE, JSON.stringify(hidden().concat(key).slice(-50))); } catch (e) { /* */ } redo((n) => n + 1); };
  return <div className="posting-notice" data-posting-notice="" style={{ position: "fixed", left: 12, right: 12, bottom: "calc(var(--bottom-banner-h, 0px) + 12px)", maxWidth: 520, zIndex: 50, display: "grid", gap: 6 }}>
    {list.slice(0, 2).map((x) => <div key={x.key} className={"note " + (x.kind === "going" ? "ok" : "warn")} data-posting-notice-kind={x.kind}
      style={{ background: "var(--card, #fff)", border: "1px solid var(--line, #ddd)", borderRadius: 8, padding: x.kind === "stopped" ? "8px 36px 8px 12px" : "8px 12px", boxShadow: "0 2px 8px rgba(0,0,0,.12)", position: "relative" }}>
      <span role="status">{x.text}</span>{x.kind === "stopped" && <> <button className="linkbtn" data-posting-notice-hide="" onClick={() => hide(x.key)}>Got it</button>
      <button type="button" data-posting-notice-close="" aria-label={"Close the note about " + x.co} title="Close" onClick={() => hide(x.key)}
        style={{ position: "absolute", top: 4, right: 4, width: 28, height: 28, display: "grid", placeItems: "center", background: "none", border: 0, cursor: "pointer", color: "var(--muted, #666)" }}><X size={16} aria-hidden="true" /></button></>}
    </div>)}
  </div>;
}
