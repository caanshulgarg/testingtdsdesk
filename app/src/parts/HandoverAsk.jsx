// next-handover, review of 8880c3ee6 (B1, B2): a posting stuck on the computer that started it is moved to another
// computer of the firm by itself only when that computer's FinCom Bridge is heard from and has said Tally closed (or the
// company not open) for 30 minutes on end, and the other computer reads the company from the same network folder. Any
// other case needs the owner's one word, asked here: the computer that started it not heard from (it may still be posting
// while off the internet), or FinCom cannot tell by itself that the other computer's Tally holds the same books (a copy or
// a restored backup of the company passes the check in Tally). The cloud asks (tally_post_jobs.timing.handoverNeed, with
// its words); one button gives the owner's word (tally-ingest "handover_ok": who and when kept on the posting); the books
// are still checked in Tally before anything goes. Never a computer or Windows user named. Its own file (nothing of it in
// legacy.js).
// next-any-computer (the owner, 18-Dec-2026: "Anyone opening Tally and FinCom can post that entry"; its review): the
// computer that started it on but Tally closed or the company not open: moved at once, nothing asked here. Asked here, once:
// that computer off ("silent": it could post its own copy if it comes back without the internet), a separate copy
// detected, or nothing that can prove the books ("place").
const H = { by: {}, at: {}, busy: {}, seen: {} };
if (typeof window === "object") window.FCHandoverAsk = H;
const redraw = () => { try { if (typeof render === "function") render(); } catch (e) { /* */ } };
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
// "17-Dec 10:00" in India time
function whenWords(iso) {
  const t = Date.parse(iso || "");
  if (!t) return "";
  const d = new Date(t + 19800000), p = (n) => String(n).padStart(2, "0");
  return p(d.getUTCDate()) + "-" + MON[d.getUTCMonth()] + " " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes());
}
// (re-review 1) an ask made before the posting was last taken is for a stall that ended: not shown
const whyOf = (j) => {
  const n = j && j.timing && typeof j.timing === "object" ? j.timing.handoverNeed : null;
  const w = n && Array.isArray(n.why) ? n.why.filter((x) => x === "silent" || x === "place") : [];
  const at = Date.parse((n && n.at) || ""), tk = Date.parse((j && j.taken_at) || "");
  return n && n.bridge && w.length && at && !(tk > at) ? { at: String(n.at), bridge: String(n.bridge), why: w } : null;
};
// (re-review 1) the owner's word holds for 2 hours from its time (the cloud's rule; handover.js HANDOVER_OK_MS)
const OK_MS = 2 * 3600000;
const okOf = (j, need) => {
  const k = j && j.timing && typeof j.timing === "object" ? j.timing.handoverOk : null;
  const at = Date.parse((k && k.at) || "");
  return k && k.by && need && at && Date.now() - at <= OK_MS && String(k.bridge || "") === need.bridge && need.why.every((w) => [].concat(k.why || []).includes(w)) ? k : null;
};
// what the owner is asked, and the button's words
export function handoverAskWords(co, why) {
  const silent = why.includes("silent"), place = why.includes("place");
  const ask = "Another computer of the firm has " + (co || "the company") + " open in Tally and can finish this posting, but "
    + (silent && place ? "the computer that started it has not been heard from, and FinCom cannot tell by itself that the other computer's Tally holds the same books."
      : silent ? "the computer that started it has not been heard from. It may still be posting while off the internet, so FinCom does not move the posting by itself."
      : "FinCom found signs that the other computer's Tally is a separate copy of the books (a copy or a backup of them: it reads the company from another place), not the same books.");
  const button = silent && place ? "That computer is no longer used, and the other computer has the same books: let it finish this posting"
    : silent ? "That computer is no longer used: let another computer of the firm finish this posting"
    : "That computer's Tally has the same books: let it finish this posting";
  return { ask, button };
}
// the client's waiting postings the cloud asks the owner about, read again when the list of postings changed or every 2 minutes
async function load(cid) {
  const key = typeof CloudJobs === "object" ? String(CloudJobs.at || 0) : "";
  if (H.busy[cid] || (H.seen[cid] === key && Date.now() - (H.at[cid] || 0) < 120000)) return;
  if (!(typeof TCloud === "object" && TCloud.on() && TCloud.has(cid))) return;
  H.busy[cid] = true; H.seen[cid] = key;
  let rows = [];
  try {
    rows = await TCloud.restAll("tally_post_jobs?select=id,company,timing,taken_at&client_id=eq." + encodeURIComponent(cid) + "&status=eq.waiting&taken_by=not.is.null&order=created_at.asc");
  } catch (e) { rows = []; }
  H.by[cid] = [].concat(rows || []).filter((j) => whyOf(j)); H.at[cid] = Date.now(); H.busy[cid] = false;
  redraw();
}
async function give(cid, j, need) {
  H.busy[j.id] = true; redraw();
  try {
    // (re-review 1) the time of the ask shown: the cloud takes the click only for the ask it makes now
    const r = await TCloudUp.post({ kind: "handover_ok", id: j.id, at: need.at }, { client: cid });
    if (r && r.ok === false) toast(r.error || "Nothing was changed.");
    else toast("Noted. Another computer of the firm finishes it once it has checked in Tally that it holds the same books.");
  } catch (e) { toast(String((e && e.message) || e)); }
  delete H.busy[j.id]; H.seen[cid] = ""; H.at[cid] = 0;
  if (typeof CloudJobs === "object") CloudJobs.load(true);
  load(cid);
}
export default function HandoverAsk({ co }) {
  const cid = co && co.id;
  if (!cid) return null;
  setTimeout(() => { load(cid); }, 0);
  const rows = H.by[cid] || [];
  if (!rows.length) return null;
  const owner = typeof postOwner === "function" && postOwner();
  const me = (typeof S === "object" && S.account && S.account.me && S.account.me.user_id) || "";
  return <>{rows.map((j) => {
    const need = whyOf(j), ok = okOf(j, need), w = handoverAskWords(j.company, need.why);
    if (ok) return <p key={j.id} className="note" data-handover-ok={j.id} style={{ margin: "0 0 8px" }}>
      {"Another computer of the firm may finish the posting for " + (j.company || "this company") + ": " + (ok.by === me ? "you" : (typeof postWhoSay === "function" && postWhoSay(ok.by)) || "the firm's owner")
        + " said so on " + whenWords(ok.at) + " (good for 2 hours). It goes once that computer has checked in Tally that it holds the same books; each entry is looked for in Tally first."}</p>;
    return <div key={j.id} className="bk-alert" data-handover-ask={j.id} style={{ margin: "0 0 8px" }}>
      <p style={{ margin: "0 0 6px" }}>{w.ask}</p>
      {owner ? <button className="btn small" data-handover-go="" disabled={!!H.busy[j.id]} onClick={() => give(cid, j, need)}>{w.button}</button>
        : <p className="note" style={{ margin: 0 }}>Only the firm's owner can let another computer finish it.</p>}
    </div>;
  })}</>;
}
