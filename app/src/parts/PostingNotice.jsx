// next-fix-conn-guarantee-1229: the posting line of lib/postingNotice.js, at the foot of every page for the person whose
// FinCom Bridge posts (or who queued it). "Got it" hides a stopped posting's line on this browser; a posting going on
// always shows.
import { useState } from "react";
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
      const hid = hidden();
      list = postingNotices(CloudJobs.list, { user: TCloud.me(), bridge: (ob && ob.id) || "" }, Date.now()).filter((x) => x.kind === "going" || !hid.includes(x.id));
    }
  } catch (e) { list = []; }
  if (!list.length) return null;
  const hide = (id) => { try { localStorage.setItem(HIDE, JSON.stringify(hidden().concat(id).slice(-50))); } catch (e) { /* */ } redo((n) => n + 1); };
  return <div className="posting-notice" role="status" data-posting-notice="" style={{ position: "fixed", left: 12, bottom: 12, maxWidth: 520, zIndex: 50, display: "grid", gap: 6 }}>
    {list.slice(0, 2).map((x) => <div key={x.id} className={"note " + (x.kind === "going" ? "ok" : "warn")} data-posting-notice-kind={x.kind}
      style={{ background: "var(--card, #fff)", border: "1px solid var(--line, #ddd)", borderRadius: 8, padding: "8px 12px", boxShadow: "0 2px 8px rgba(0,0,0,.12)" }}>
      {x.text}{x.kind === "stopped" && <> <button className="linkbtn" data-posting-notice-hide="" onClick={() => hide(x.id)}>Got it</button></>}
    </div>)}
  </div>;
}
