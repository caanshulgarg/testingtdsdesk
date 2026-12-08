// next-fix-cloud3 (migration 228; the owner: "Yes, it should ask..ideally it should not stop"). A posting still waiting
// 12 hours after it was made, never handed to a FinCom Bridge, is not taken by the bridge until a person says so here:
// one plain line a posting, "Waiting since 23-Nov 14:10 — post it now?", with Post now (it goes in its turn) and Cancel
// (cancelled; its entries are ready to post again). The postings after it keep going meanwhile.
// The rule is the cloud's own (228's tally_post_take_for): status waiting, made more than 12 hours ago, no taken_by,
// taken_at or first_taken_at, no attempts, not confirmed. A cloud without 228 (no confirmed_at): nothing is shown.
const A = { by: {}, at: {}, busy: {}, seen: {} };
if (typeof window === "object") window.FCOldPostAsk = A;
const HOLD_MS = 12 * 3600 * 1000;
const redraw = () => { try { if (typeof render === "function") render(); } catch (e) { /* */ } };
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
// "23-Nov 14:10" in India time
export function sinceWords(iso) {
  const t = Date.parse(iso || "");
  if (!t) return "";
  const d = new Date(t + 19800000), p = (n) => String(n).padStart(2, "0");
  return p(d.getUTCDate()) + "-" + MON[d.getUTCMonth()] + " " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes());
}
// the client's held postings, read again when the list of postings changed (Live) or every 5 minutes
async function load(cid) {
  const key = typeof CloudJobs === "object" ? String(CloudJobs.at || 0) : "";
  if (A.busy[cid] || (A.seen[cid] === key && Date.now() - (A.at[cid] || 0) < 300000)) return;
  if (!(typeof TCloud === "object" && TCloud.on() && TCloud.has(cid))) return;
  A.busy[cid] = true; A.seen[cid] = key;
  let rows = [];
  try {
    const before = new Date(Date.now() - HOLD_MS).toISOString();
    rows = await TCloud.restAll("tally_post_jobs?select=id,created_at&client_id=eq." + encodeURIComponent(cid) + "&status=eq.waiting&confirmed_at=is.null"
      + "&taken_by=is.null&taken_at=is.null&first_taken_at=is.null&or=(attempts.is.null,attempts.eq.0)&created_at=lt." + encodeURIComponent(before) + "&order=created_at.asc");
  } catch (e) { rows = []; }
  A.by[cid] = [].concat(rows || []); A.at[cid] = Date.now(); A.busy[cid] = false;
  redraw();
}
async function choose(cid, id, go) {
  A.busy[id] = true; redraw();
  try {
    const r = await TCloud.rpc("tally_post_confirm_old", { p_job: id, p_go: go });
    if (r && r.ok === false) toast(postCloudSay(plainMsg(r.error || "Nothing was changed.")));
    else toast(go ? "It goes to Tally when the Tally computer takes it." : "Cancelled; nothing is sent to Tally. Its entries are ready to post again.");
  } catch (e) { toast(postCloudSay(String((e && e.message) || e))); }
  delete A.busy[id]; A.by[cid] = (A.by[cid] || []).filter((j) => j.id !== id); A.seen[cid] = "";
  if (typeof CloudJobs === "object") CloudJobs.load(true);
  redraw();
}
export default function OldPostAsk({ co }) {
  const cid = co && co.id;
  if (!cid) return null;
  setTimeout(() => { load(cid); }, 0);
  const rows = A.by[cid] || [];
  if (!rows.length) return null;
  return <>{rows.map((j) => <p key={j.id} className="bk-alert" data-old-post={j.id} style={{ margin: "0 0 8px" }}>
    <span>{"Waiting since " + sinceWords(j.created_at) + " — post it now?"}</span>{" "}
    <button className="btn small" data-old-post-go="" disabled={!!A.busy[j.id]} onClick={() => choose(cid, j.id, true)}>Post now</button>{" "}
    <button className="btn small" data-old-post-cancel="" disabled={!!A.busy[j.id]} onClick={() => choose(cid, j.id, false)}>Cancel</button>
  </p>)}</>;
}
