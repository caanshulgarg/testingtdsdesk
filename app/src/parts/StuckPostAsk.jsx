// next-stuck-queue: every posting of this client still waiting in FinCom's cloud says why, since when, on which computer
// (its label only) and what to do; after 12 hours in the queue, a posting once taken asks "Send again when Tally is back"
// or "Take these back" (migration 228's tally_post_confirm_old; a posting never taken is never held for its age, migration 302). The rules and
// words are lib/postStuck.js. Its own file (nothing of it in legacy.js).
import { stuckOf, SEND_LATER, TAKE_BACK, TAKE_BACK_BODY, confirmedLine } from "../lib/postStuck.js";
import { tallyDevs } from "../lib/tallyState.js";
/* global TCloud, CloudJobs, PcName, askConfirm, toast, postCloudSay, plainMsg, render, esc */
const A = { by: {}, at: {}, busy: {}, seen: {} };
if (typeof window === "object") window.FCStuckPostAsk = A;
const redraw = () => { try { if (typeof render === "function") render(); } catch (e) { /* */ } };
const COLS = "id,client_id,company,status,n,done,created_at,updated_at,taken_at,first_taken_at,taken_by,target_bridge,device_id,attempts,confirmed_at,resend_only,items,results,stop_reason,dismissed_at";
// the client's waiting postings, read again when the list of postings changed (Live) or every 2 minutes
async function load(cid) {
  const key = typeof CloudJobs === "object" ? String(CloudJobs.at || 0) : "";
  if (A.busy[cid] || (A.seen[cid] === key && Date.now() - (A.at[cid] || 0) < 120000)) return;
  if (!(typeof TCloud === "object" && TCloud.on() && TCloud.has(cid))) return;
  A.busy[cid] = true; A.seen[cid] = key;
  let rows = null;
  try { rows = await TCloud.restAll("tally_post_jobs?select=" + COLS + "&client_id=eq." + encodeURIComponent(cid) + "&status=in.(waiting,taken,running)&order=created_at.asc"); }
  catch (e) {
    // a cloud without 228 (no confirmed_at): the same without it (the card then never shows "you said")
    try { rows = await TCloud.restAll("tally_post_jobs?select=" + COLS.replace(",confirmed_at", "") + "&client_id=eq." + encodeURIComponent(cid) + "&status=in.(waiting,taken,running)&order=created_at.asc"); } catch (e2) { rows = []; }
  }
  A.by[cid] = [].concat(rows || []); A.at[cid] = Date.now(); A.busy[cid] = false;
  redraw();
}
const label = (id) => { try { return id && typeof PcName === "object" && PcName.label ? PcName.label(id) : ""; } catch (e) { return ""; } };
async function choose(cid, x, go) {
  if (!go && typeof askConfirm === "function") {
    const e = typeof esc === "function" ? esc : (t) => String(t);
    if (!(await askConfirm({ title: "Take back " + x.entries + " entries for " + x.company + "?", ok: TAKE_BACK, body: "<p class='note'>" + e(TAKE_BACK_BODY) + "</p>" }))) return;
  }
  A.busy[x.id] = true; redraw();
  try {
    const r = await TCloud.rpc("tally_post_confirm_old", { p_job: x.id, p_go: go });
    if (r && r.ok === false) toast(postCloudSay(plainMsg(r.error || "Nothing was changed.")));
    else toast(go ? "Kept in the queue: they go to Tally by themselves when " + x.computer + " is back." : "Taken back; nothing more is sent to Tally. See To post and Needs your attention.");
  } catch (e) { toast(postCloudSay(String((e && e.message) || e))); }
  delete A.busy[x.id]; A.seen[cid] = ""; A.at[cid] = 0;
  if (typeof CloudJobs === "object") CloudJobs.load(true);
  load(cid);
}
export default function StuckPostAsk({ co }) {
  const cid = co && co.id;
  if (!cid) return null;
  setTimeout(() => { load(cid); }, 0);
  const now = Date.now(), devs = tallyDevs();
  const xs = (A.by[cid] || []).map((j) => stuckOf(j, devs, now, label)).filter((x) => x && x.why !== "sending" && x.why !== "cannot_take" && x.why !== "gone" && x.entries > 0);   // (those two: under Didn't go through, with Send again)
  if (!xs.length) return null;
  return <>{xs.map((x) => <div key={x.id} className={"bk-alert" + (x.ask ? "" : " calm")} data-stuck-post={x.id} data-stuck-why={x.why} style={{ margin: "0 0 8px" }}>
    <p style={{ margin: "0 0 6px" }}><b>{x.head}</b> {x.confirmed ? confirmedLine(x) : x.line}</p>
    {x.ask && <>
      <button className="btn small" data-stuck-later="" disabled={!!A.busy[x.id]} onClick={() => choose(cid, x, true)}>{SEND_LATER}</button>{" "}
      <button className="btn small" data-stuck-back="" disabled={!!A.busy[x.id]} onClick={() => choose(cid, x, false)}>{TAKE_BACK}</button>
    </>}
  </div>)}</>;
}
