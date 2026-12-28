/* ================================================================== */
/* Post to Tally: why an entry is where it is, in the owner's words   */
/* ================================================================== */
// The owner's spec of 04-Oct-2026 (Post to Tally page):
//  A. one fixed layout per entry (bill or bank line), the same in every tab: line 1 status · bill no. · party · amount ·
//     bill date · voucher type; line 2 when, who, company, Tally id, voucher date in Tally (and the FY sentence); line 3,
//     only when not posted: reason · what to do · the button;
//  B. Tally's reply in one sentence (postReplySentence), never the bare counts;
//  C. exactly ten statuses, one pure function: postStatus(entry, job, ids, marks) -> {code, words, todo, action, tab};
//  D. the reasons table (POST_REASONS): the bridge's or Tally's message -> plain reason -> how to fix -> post again or not.
//     The same table is in docs/post-reasons-table.md for the owner to review. A message the table does not know is said
//     "Tally said: <message>" and logged (console and the firm's activity log, once a message);
//  J. Hide (for this user) and Remove (for everyone, soft, with Restore): PostFlags, migration 49. A flag only changes
//     what the list shows: it never touches a posting, its FinCom id or its marks.

// ---------- D. the reasons table. Patterns are the real words of FinCom Bridge (bridge-go/post.go, jobs.go,
// posting_status.go, config.go, allowlist.go, dupcheck.go), tally-ingest (server/tally-cloud/index.ts posts_update), the
// cloud's posting functions (migration 24, 36b) and this app (src/js/59, 24). First match wins, so the narrow ones come
// first. kind: refused (Tally said no: status 7), stopped (nothing reached Tally: status 8), review (Tally may have it:
// status 6). again: Post again is safe once the fix is made.
const POST_REASONS = [
  // the cloud's own words for a posting meant for another Tally computer (migration 54 tally_post_reroute and
  // tally_post_stranded_words, 174, 185): plain, never a computer, a Windows user or a bridge named, never "Tally said".
  // Also once scrubbed (pcScrub, d90762b1e: the "(computer · user)" taken out, so "it was for has no / is set to")
  {id: "elsewhere", kind: "stopped", again: true,
    re: /^Not (?:posted into|queued again for) .+?: the (?:computer|FinCom Bridge) it was for (?:\(|has no FinCom Bridge|is set to Changes only)|^Moved to .+? \(the same Windows user, the same computer\)|^Queued: posts by itself when .+ is opened in Tally on |^This posting was meant for another Tally computer/i,
    seen: "Not posted into X: the computer it was for (…) has no FinCom Bridge that may post · the FinCom Bridge it was for (…) is set to Changes only … · Moved to … · Queued: posts by itself when X is opened in Tally on …",
    reason: "This posting was meant for another Tally computer",
    fix: "Post it again: it goes from the computer where this company is open in Tally."},
  {id: "startedelsewhere", kind: "stopped", again: false,
    re: /^(?:Not (?:posted into|queued again for) .+?: )?Started on .+?, and that FinCom Bridge can no longer post|^Held: .+? was posting this and can no longer post|^This posting was started on another Tally computer/i,
    seen: "Started on …, and that FinCom Bridge can no longer post · Held: … was posting this and can no longer post",
    reason: "This posting was started on another Tally computer, which can no longer post; part of it may be in Tally",
    fix: "Check Tally first: mark posted what is there, then post the rest again; it goes from the computer where this company is open in Tally."},
  {id: "nolink", kind: "stopped", again: true,
    re: /^Not (?:posted into|queued again for) .+?: the link of this client no longer says where|^FinCom no longer knows where this company is kept/i,
    seen: "Not posted into X: the link of this client no longer says where X is kept in Tally …",
    reason: "FinCom no longer knows where this company is kept in Tally",
    fix: "Open the company in Tally on a computer with FinCom Bridge and check the client's link on the Tally page, then post again."},
  {id: "duplicate", kind: "stopped", again: false,
    re: /FinCom id is taken|already sent from this computer on|^Already in Tally \(voucher no\.|Held as posted|is not sent to Tally again: Tally accepted|Held as duplicate|already (?:being )?posted to Tally in another posting/i,
    seen: "its FinCom id is taken · already sent from this computer on … · Already in Tally (voucher no. …) · Held as posted …",
    reason: "This bill is already posted (FinCom holds it as posted)",
    fix: "Nothing to post again. If it is really not in Tally, an owner undoes the posted mark first (More → This entry is not in Tally)."},
  {id: "ledger", kind: "refused", again: true,
    re: /ledger\s*['‘’“”"]([^'‘’“”"]+)['‘’“”"]\s*(?:does\s*not\s*exist|is\s*not\s*in\s*Tally)/i,
    seen: "Ledger 'X' does not exist · Failed: ledger 'X' is not in Tally — create it · Ledger “X” is not in Tally",
    reason: m => "The ledger “" + m[1] + "” is not in Tally",
    fix: m => "Create the ledger “" + m[1] + "” in Tally, or choose Tally's own ledger in the bill, then post again."},
  {id: "vchtype", kind: "refused", again: true,
    re: /voucher\s*type\s*['‘’“”"]([^'‘’“”"]+)['‘’“”"]\s*(?:does\s*not\s*exist|is\s*not\s*in\s*Tally)/i,
    seen: "Voucher type 'X' does not exist · Failed: voucher type 'X' is not in Tally — create it",
    reason: m => "The voucher type “" + m[1] + "” is not in Tally",
    fix: m => "Create the voucher type “" + m[1] + "” in Tally, or choose another one in Client setup → Tally, then post again."},
  {id: "period", kind: "refused", again: true,
    re: /out of (?:the )?period|outside the (?:period|financial year)|not within the company's books|before the books|beginning of books|date is not within|outside the allowed period/i,
    seen: "Voucher date is outside the period of the company · Failed: the entry's date is not within the company's books in Tally",
    reason: "The bill's date is outside the financial year or the period allowed in Tally",
    fix: "In Tally, open the year that holds the bill's date (or allow that period), or correct the bill's date, then post again."},
  {id: "postonly", kind: "stopped", again: true,
    re: /\(PostOnly\)|posts only to .* refused|allow-list of requests|AllowImport|Posting to Tally is switched off|is the main bridge on this computer now|this one reads only and does not post|in test mode does not post/i,
    seen: "This computer posts only to X (PostOnly); posting to Y refused · not on the bridge's allow-list · Posting to Tally is switched off (AllowImport) · Another bridge is the main bridge",
    reason: "This computer may not post to that company",
    fix: "An owner allows posting to this company on that computer (FinCom → Tally page → the computer's posting settings), then post again."},
  {id: "wrongco", kind: "stopped", again: true,
    re: /created it in .* instead|may post only to|Choose the Tally company|Confirm the Tally company|books in FinCom's cloud come from|is linked to another client|not linked to a FinCom client|wrong company/i,
    seen: "X may post only to Y, but its books in FinCom's cloud come from Z · Choose the Tally company … · Tally created it in X instead",
    reason: "The Tally company is not the one this client posts to",
    fix: "Choose or confirm the Tally company in Client setup → Tally (and open that company in Tally), then post again."},
  {id: "many", kind: "stopped", again: true,
    re: /open in more than one Tally/i,
    seen: "Waiting for Tally: X is open in more than one Tally",
    reason: "The company is open in more than one Tally",
    fix: "Close it in all but one Tally, then post again."},
  {id: "notopen", kind: "stopped", again: true,
    re: /is not open — open it in TallyPrime|did not show .* for two minutes|company is not open|Open .* in Tally(?:Prime)?\b|no company (?:is )?open|No company given/i,
    seen: "Waiting for Tally: X is not open — open it in TallyPrime · Tally did not show X for two minutes. Open it in TallyPrime and post again.",
    reason: "The company is not open in Tally",
    fix: "Open the company in TallyPrime on the Tally computer, then post again."},
  {id: "tallydown", kind: "stopped", again: true,
    re: /TallyPrime is not open|Tally is not answering on its port|FinCom Bridge (?:on .* )?is not (?:running|answering)|Tally not open on|No Tally computer keeps|connection refused|ECONNREFUSED/i,
    seen: "Waiting for Tally: TallyPrime is not open · Tally is not answering on its port · FinCom Bridge on X is not running",
    reason: "Tally is not running on the Tally computer",
    fix: "Start TallyPrime (and FinCom Bridge) on the Tally computer, then post again."},
  {id: "busy", kind: "stopped", again: true,
    re: /another posting to this Tally is going on|is being posted in another posting|already waiting to be posted|Tally is busy/i,
    seen: "Waiting for Tally: another posting to this Tally is going on · Some of these entries are already waiting to be posted · Tally is busy (a report, a pop-up …)",
    reason: "Another posting is going on",
    fix: "Wait for that posting to finish (close any open report or pop-up in Tally); this one can be posted after it."},
  {id: "checkfailed", kind: "stopped", again: true,
    re: /^Could not check Tally|^Waiting for Tally\b/i,
    seen: "Could not check Tally, not posted. Try again. · Waiting for Tally: …",
    reason: "Tally could not be checked first, so nothing was sent",
    fix: "Make sure Tally is open on the Tally computer, then post again."},
  {id: "notapproved", kind: "stopped", again: false,
    re: /not approved|Choose a bill that is ready|no valid date|incomplete|Nothing (?:is waiting )?to (?:be )?post|Only VOUCHER, LEDGER|no Tally identity|deleted in FinCom/i,
    seen: "Nothing to post · Choose a bill that is ready to post · The entry has no valid date · Retry not possible: this bill was deleted in FinCom",
    reason: "The bill is not approved, or its details are incomplete",
    fix: "Open the bill, complete it and approve it (restore it first if it was deleted), then post."},
  {id: "noanswer", kind: "review", again: false,
    re: /no answer came|not known whether|Checking whether it reached Tally|did not answer|no answer|timed out|could not confirm/i,
    seen: "Sent to Tally, but no answer came · not known whether Tally got it · Checking whether it reached Tally · Tally did not answer",
    reason: "No answer from Tally: it may or may not be in Tally",
    fix: "Look in Tally's Day Book for the bill's date before anything else. If it is there: mark posted with its Tally id. If not: press Not in Tally – post again (the FinCom Bridge looks in Tally first)."},
  // next-fix-payroll-flow (the owner, 09-Dec-2026): a reply that created nothing and carries Tally's exception text is
  // Tally's refusal in its own words, never "reply incomplete"
  {id: "tallyrefused", kind: "refused", again: true,
    // (review) errors as well as exceptions; never with altered or created above nought (those are not refusals)
    // (next-fix-payroll-xml) with no reason at all ("created 0 of 1, exceptions 1") it is Tally's refusal too, said so
    re: /^Tally's reply: created 0 of \d+(?=, (?:errors|exceptions) [1-9])(?:, errors \d+)?(?:, exceptions \d+)?(?:, ignored \d+)?(?:: (.+))?$/i,
    seen: "Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'X' does not exist! · Tally's reply: created 0 of 1, exceptions 1",
    reason: m => m[1] && m[1].trim() ? "Tally refused it: " + m[1].trim() : "Tally refused it: it created nothing and gave no reason",
    fix: "Put right what Tally says (in Tally, or in the entry), then post again."},
  {id: "incomplete", kind: "review", again: false,
    re: /replied 'created'|cannot be found in|not found yet in|reply needs a look|^Tally's reply: |<RESPONSE>|Tally did not confirm|Tally took it; not read back|not yet read back|not confirmed by Tally yet|accepted it.*being checked/i,
    seen: "Tally replied 'created', but the entry cannot be found … · Tally's reply: … · Tally did not confirm it · not yet read back",
    reason: "Tally's reply was incomplete: it said it took the entry, but FinCom could not find it in Tally",
    fix: "Look in Tally's Day Book for the bill's date. If it is there: mark posted with its Tally id. If not: press Not in Tally – post again (the FinCom Bridge looks in Tally first)."},
  {id: "exception", kind: "refused", again: true,
    re: /Tally reported an exception|already exists!?$|Voucher Number .* already exists/i,
    seen: "Tally reported an exception. Check the ledger names and the voucher type. · Voucher Number 'X' already exists!",
    reason: "Tally found a problem in the entry (an exception)",
    fix: "Check the ledger names, the voucher type and the voucher number in Tally, then post again."},
  {id: "ignored", kind: "refused", again: false,
    re: /Tally ignored it/i,
    seen: "Tally ignored it (it may already exist).",
    reason: "Tally ignored it: an entry with the same details already exists",
    fix: "Look for the entry in Tally; if it is there, an owner marks this one posted with its Tally id."},
  {id: "restarted", kind: "stopped", again: true,
    re: /stopped part-way|was restarted/i,
    seen: "The posting stopped part-way (the computer or the bridge was restarted).",
    reason: "The posting stopped part-way (the Tally computer or the bridge was restarted)",
    fix: "Post again; what is already in Tally is not sent twice."},
  // migration 174: cancelled after its bridge had it (tally_post_cancel's warn): no plain Post again, Tally is checked first
  {id: "cancelledlate", kind: "stopped", again: false,
    re: /^Cancelled after the Tally computer had started it/i,
    seen: "Cancelled after the Tally computer had started it: part of it may be in Tally.",
    reason: "Cancelled after it may have reached Tally",
    fix: "Check Tally first: mark posted what is there; for what is not, Not in Tally – post again (the FinCom Bridge looks first)."},
  {id: "cancelled", kind: "stopped", again: true,
    re: /^Cancelled\b|cancelled in FinCom|posting was cancelled/i,
    seen: "Cancelled before the Tally computer took it · Cancelled in FinCom; nothing more is sent to Tally",
    reason: "The posting was cancelled before it reached Tally",
    fix: "Post again when you want it in Tally."},
  {id: "notcreated", kind: "refused", again: true,
    re: /Tally did not create it|Tally did not take it|^Failed: Tally refused it/i,
    seen: "Tally did not create it. · Failed: Tally refused it (…) — correct it",
    reason: "Tally did not create the entry",
    fix: "Open the bill, check its ledgers and date, then post again."},
  {id: "notsent", kind: "stopped", again: true,
    re: /^The posting stopped before anything was sent|^Not sent\b|Nothing was sent/i,
    seen: "The posting stopped before anything was sent.",
    reason: "The posting stopped before anything was sent",
    fix: "Put right what the message says, then post again."}
];
// a refusal of FinCom's cloud (a Retry, a posting, Cancel, Dismiss), for a toast or the row: never a computer or a Windows
// user named (review of b3a99b3a8). Its words for another Tally computer (migrations 54, 174, 185: "Not queued again for X:
// the FinCom Bridge it was for (PC · user) …", "…: Started on PC · user …", the link): the plain reason; "Nobody can post
// into X …" (tally_post_nobody_words, tally_post_own_words) without the bridges listed; any other naming a computer the
// app knows: plain (postWaitMsg)
function postCloudSay(m){
  const s = postReasonText(m), r = POST_REASONS.find(x => /^(elsewhere|startedelsewhere|nolink)$/.test(x.id) && x.re.test(s));
  if (r) return r.reason + ". " + r.fix;
  const t = s.replace(/(that (?:has|have) it open|a computer that may post|your FinCom Bridge) \([^)]*\)/g, "$1");
  return postNameScrub(t) || "FinCom\u2019s cloud did not do it. Open the company in Tally on a computer with FinCom Bridge, then try again.";
}
// the firm's computers' and Windows users' names (the computer keys, TLight and the Tally page's beats), whole words only,
// never a common word ("Admin", "Tally", "PC", …, which ordinary posting words also use): {name (lower case): "pc"|"user"}
const POST_COMMON = new Set(("admin administrator tally user users owner pc desktop laptop office accounts account guest server home default public computer system staff fincom bridge windows the and for not you your this that with from"
  // (accounting words, which Tally's own words use: "Voucher type Sales does not exist", next-posting-followups)
  + " sales sale purchase purchases gst igst cgst sgst tds tcs audit billing bill bills accounting finance tax ledger ledgers voucher vouchers invoice invoices bank cash payment receipt journal contra credit debit note stock payroll books ca").split(" "));
function postNamesKnown(devs){
  const out = new Map(), one = (x, k) => { const t = String(x || "").trim().toLowerCase(); if (t.length >= 3 && !POST_COMMON.has(t) && !out.has(t)) out.set(t, k); };
  const add = (x, k) => { const s = String(x || ""); one(s, k); s.split(" \u00b7 ").forEach((p, i) => { one(p, i ? "user" : k); if (p.includes("\\")) one(p.split("\\").pop(), "user"); }); };
  (devs || [].concat((typeof TLight === "object" && TLight.st && TLight.st.devs) || [], (typeof TCloud === "object" && TCloud.pane && TCloud.pane.devices) || [])).forEach(d => {
    if (!d) return; const i = d.info || {}; add(d.name, "pc"); add(i.computer, "pc"); add(i.user, "user");
    Object.values(i.bridges || {}).forEach(b => { add(b && b.computer, "pc"); add(b && b.user, "user"); }); });
  return out;
}
// a message with no computer or Windows user named in it, the rest of its words kept (review of bb00ebcee): a bracket
// naming one ("(PC · DOMAIN\\user)", "(D:\\TallyData)") left out, a name the app knows said "the Tally computer" or "the
// Windows user". The companies' own names (keep, and the firm's clients) are never cut, even when a computer is called so
function postNameScrub(m, keep, devs){
  let s = String(m == null ? "" : m); if (!s) return "";
  const names = postNamesKnown(devs), lc = () => s.toLowerCase(), w = c => /[\p{L}\p{N}_]/u.test(c || ""), hold = [];
  const cos = [].concat(keep || [], Object.values((typeof S === "object" && S && S.companies) || {}).flatMap(c => [c && c.name, c && c.tallyName])).map(x => String(x || "").trim()).filter(x => x.length >= 3).sort((a, b) => b.length - a.length);
  // (each name put in a mark first, so no word put in is looked at again)
  const mark = t => { hold.push(t); return "\u0001" + (hold.length - 1) + "\u0002"; };
  cos.forEach(c => { for (let i = lc().indexOf(c.toLowerCase()); i >= 0; i = lc().indexOf(c.toLowerCase(), i + 1)){ const k = mark(s.slice(i, i + c.length)); s = s.slice(0, i) + k + s.slice(i + c.length); } });
  // a quoted ledger, party or voucher type ("Ledger \u201cOutput GST 18%\u201d", 'Sales UP') kept as it is, as a company's name;
  // an apostrophe ("the firm's") opens no quote (next-posting-followups): refused after a letter, digit or _ and looked
  // for again from the next character (a look-behind did this; Safari before 16.4 has none)
  for (let re = /\u201c[^\u201c\u201d]{1,120}\u201d|"[^"]{1,120}"|(['\u2018])[^'\u2018\u2019\n]{1,120}['\u2019](?![\p{L}\p{N}_])/gu, q; (q = re.exec(s)); ){
    if (q[1] && w([...s.slice(Math.max(0, q.index - 2), q.index)].pop())){ re.lastIndex = q.index + 1; continue; }
    const k = mark(q[0]); s = s.slice(0, q.index) + k + s.slice(q.index + q[0].length); re.lastIndex = q.index + k.length;
  }
  const has = (t, n, f) => { const l = t.toLowerCase(); for (let i = l.indexOf(n, f || 0); i >= 0; i = l.indexOf(n, i + 1)) if (!w(l[i - 1]) && !w(l[i + n.length])) return i; return -1; };
  s = s.replace(/ ?\(([^()]*)\)/g, (a, x) => / \u00b7 |\\|[A-Z]:\\/.test(x) || [...names.keys()].some(n => has(x, n) >= 0) ? "" : a);
  [...names.keys()].sort((a, b) => b.length - a.length).forEach(n => { for (let i = has(s, n); i >= 0; i = has(s, n, i + 1)){ const k = mark(names.get(n) === "user" ? "the Windows user" : "the Tally computer"); s = s.slice(0, i) + k + s.slice(i + n.length); } });
  // (a quote may hold a company's mark: put back until none is left)
  for (let k = 0; k < 3 && /\u0001\d+\u0002/.test(s); k++) s = s.replace(/\u0001(\d+)\u0002/g, (a, i) => hold[+i]);
  return s.replace(/\s+([,.;:])/g, "$1").replace(/\s{2,}/g, " ").trim();
}
// HTML entities in a message (the bridge's XML words) without the page (plainMsg needs a document)
function postReasonText(m){
  return String(m == null ? "" : m).replace(/&#13;|&#10;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim()
    // the bridge's own prefix and its "then press Retry in FinCom" tail say nothing the reason does not
    .replace(/^Failed:\s*/i, "").replace(/,? then press Retry in FinCom\.?$/i, "");
}
const PostReasonLog = {said: new Set()};
// {id, kind, again, reason, fix, said}: said is the message as it came. An empty message: null. A message the table does
// not know: "Tally said: <message>", not safe to post again until a person has read it; logged once a message
function postReasonFor(msg, cid){
  const said = postReasonText(msg);
  if (!said) return null;
  for (const r of POST_REASONS){
    const m = said.match(r.re);
    if (!m) continue;
    const v = x => typeof x === "function" ? x(m) : x;
    return {id: r.id, kind: r.kind, again: r.again, reason: v(r.reason), fix: v(r.fix), said};
  }
  if (!PostReasonLog.said.has(said)){
    PostReasonLog.said.add(said);
    try { console.warn("Post to Tally: a message the reasons table does not know:", said); } catch (e){}
    try { if (typeof auditEvent === "function") auditEvent("Post: unknown Tally message", said, cid || ""); } catch (e){}
  }
  return {id: "unmapped", kind: "refused", again: false, reason: "Tally said: " + said, fix: "Read Tally's words, put right the bill or Tally, then post again. If it is not clear, send this line to FinCom support.", said};
}

// ---------- B. Tally's reply in one sentence (never the bare counts, never zeros)
const POST_REPLY_KEPT_FROM = "2026-10-04";
function postReplySentence(r, at){
  const cnt = k => r && r[k] != null && r[k] !== "" ? num(r[k]) : 0;
  const any = !!r && ["created", "altered", "ignored", "exceptions", "errors"].some(k => cnt(k) > 0);
  // an entry Tally may have (accepted, no answer, a reply that needs a look): line 3 says it, not this sentence
  if (r && r.ok === false && (r.accepted === true || r.outcomeUnknown === true || r.needsReview === true) && !(cnt("exceptions") > 0 || cnt("errors") > 0)) return "";
  if (!any){
    if (r && r.ok === false && r.message){ const why = postReasonFor(r.message); return why.kind === "refused" ? "Tally refused it: " + lcFirst(why.reason) + "." : ""; }
    const t = String(at || "").slice(0, 10);
    return t && t < POST_REPLY_KEPT_FROM ? "Posted before 04-Oct; Tally's reply was not kept." : "Tally's reply was not kept.";
  }
  if (cnt("exceptions") > 0 || cnt("errors") > 0){
    const why = postReasonFor(postLineWords(r) || r.message || "Tally reported an exception");
    return "Tally refused it: " + lcFirst(why.reason) + ".";
  }
  if (cnt("ignored") > 0) return "Tally ignored it: an entry with the same details already exists.";
  if (cnt("altered") > 0) return "Tally updated an existing entry instead of adding a new one.";
  return "Tally accepted it.";
}
function lcFirst(s){ s = String(s || ""); return /^Tally\b|^FinCom\b|^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1); }
function postLineWords(r){ const l = r && r.lineError, a = Array.isArray(l) ? l : l ? [l] : []; return a.map(x => postReasonText(x)).filter(Boolean).join(" "); }
// ---------- the financial year (April to March): "2023-24"
function postFyOf(iso){
  const m = String(iso || "").match(/^(\d{4})-(\d{2})/);
  if (!m) return "";
  const y = +m[1] - (+m[2] < 4 ? 1 : 0);
  return y + "-" + String(y + 1).slice(2);
}
function postFyNow(now){ const d = new Date(now || Date.now()); return postFyOf(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")); }
// ---------- the Tally id of an entry. Tally's own number (the voucher's master id), never the bill number:
//   a correction an owner recorded (tally_post_marks 'posted' with digits) > the bridge's exact id (vchId) > the batch's
//   end (batchEnd, batchN > 1: "in batch ending Tally id N") > the ids the cloud kept (reply_vch, batch_end) > the
//   read-back's master id (before bridge 2.1.8) > the mark kept on the bill > what an owner typed, when it is digits and
//   not the bill number. An owner's typed value that is the bill number (or not digits) is set aside for Tally's last id
//   (lastVchId) and called suspect: "Correct the Tally id".
// {vch} | {batchEnd, batchN} | {} with typed, suspect, ids (every Tally id named, for an entry Tally may have twice)
function postTallyIdOf(e, r, ids, marks, job){
  const digits = s => /^0*[1-9]\d*$/.test(String(s == null ? "" : s).trim());
  const s = v => String(v == null ? "" : v).trim();
  const billNo = s(e && e.x && e.x.invoiceNo);
  const posted = [].concat(marks || []).filter(m => m && m.action === "posted");
  const last = posted[posted.length - 1];
  const typed = s(last && last.vch) || (r && (r.byOwner || (r.message && /^Marked posted by the owner/.test(r.message))) ? s(r.vchNumber) : "");
  const t = e && e.tally ? e.tally : {};
  const out = {typed, suspect: false, ids: []};
  const known = [];
  [r && r.lastVchId, ids && ids.accepted_vch, ids && ids.reply_vch].forEach(v => { if (digits(v) && !known.includes(s(v))) known.push(s(v)); });
  // the cloud's own words naming Tally's ids ("voucher 26298, then 26299 on a second send")
  String((job && job.message) || "").replace(/(?:voucher(?: id)?|Tally id|LASTVCHID>?)\s*(\d{3,})/gi, (a, n) => { if (!known.includes(n)) known.push(n); return a; });
  out.ids = known.sort((a, b) => +a - +b);
  const pick = (o) => Object.assign(out, o);
  // (as 96-bank-sent-heal) a batch Tally answered with some entries altered (FinCom's REMOTEID sent again) is not a run of
  // new ids one after another: its last id and count say nothing of this entry's id, so they are not shown as one
  const mixed = num(r && r.altered) > 0 || num(ids && ids.altered) > 0 || num(t.altered) > 0;
  if (last && digits(last.vch) && s(last.vch) !== billNo) return pick({vch: s(last.vch), how: "mark"});
  if (r && digits(r.vchId)) return pick({vch: s(r.vchId)});
  if (!mixed && r && digits(r.batchEnd)) return num(r.batchN) > 1 ? pick({batchEnd: s(r.batchEnd), batchN: num(r.batchN)}) : pick({vch: s(r.batchEnd)});
  if (ids && digits(ids.reply_vch)) return pick({vch: s(ids.reply_vch)});
  if (!mixed && ids && digits(ids.batch_end)) return num(ids.batch_n) > 1 ? pick({batchEnd: s(ids.batch_end), batchN: num(ids.batch_n)}) : pick({vch: s(ids.batch_end)});
  if (r && digits(r.masterId) && r.ok) return pick({vch: s(r.masterId)});
  if (digits(t.vch)) return pick({vch: s(t.vch)});
  if (!mixed && digits(t.batchEnd)) return num(t.batchN) > 1 ? pick({batchEnd: s(t.batchEnd), batchN: num(t.batchN)}) : pick({vch: s(t.batchEnd)});
  if (digits(t.masterId)) return pick({vch: s(t.masterId)});
  if (typed && (!digits(typed) || typed === billNo)){
    if (r && digits(r.lastVchId)) return pick({vch: s(r.lastVchId), suspect: true});
    return pick({suspect: true});
  }
  if (digits(typed)) return pick({vch: typed});
  if (ids && digits(ids.accepted_vch) && s(ids.accepted_vch) !== billNo) return pick({vch: s(ids.accepted_vch), fromReply: true});
  if (r && digits(r.lastVchId)) return pick({vch: s(r.lastVchId), fromReply: true});
  return out;
}

// ---------- C. the ten statuses
const POST_STATUS = {
  1: {words: "Posted to Tally", tab: "posted"},
  2: {words: "Posted, matched with Tally", tab: "posted"},
  3: {words: "Posted, marked by you", tab: "posted"},
  4: {words: "Waiting to post", tab: "topost"},
  5: {words: "Posting now", tab: "topost"},
  6: {words: "Needs review", tab: "errors"},
  7: {words: "Not posted: Tally refused it", tab: "errors"},
  8: {words: "Not posted: stopped before sending", tab: "errors"},
  9: {words: "Cancelled", tab: "errors"},
  10: {words: "Bill deleted in FinCom but entry is in Tally", tab: "posted"}
};
const postWhenSay = t => (typeof fmtIST === "function" ? fmtIST(t) : String(t || "")) || "";
const postWhoSay = u => !u ? "" : typeof memberName === "function" ? memberName(u) : String(u);
// entry: the bill (or bank line) here, a stub {id} when FinCom has no record of it, or null; job: the newest posting of
// FinCom's cloud naming it (tally_post_jobs), or null; ids: its tally_post_ids row for that posting, or null; marks: the
// tally_post_marks rows of that posting and entry, oldest first. ctx (optional): {now, me (user id), queue (1-based place
// among the waiting postings), missing (FinCom has no record of the bill), ledger (a ledger Tally lacks), held (the id is
// still held: false / true / null)}.
// -> {code, words, todo, action: {kind, label} | null, tab, reason, id: Tally id, posted (the moment), by} or null when
// the entry is not for this page (ready to post, or back in review)
function postStatus(entry, job, ids, marks, ctx){
  ctx = ctx || {};
  const e = entry || null, id = String((e && e.id) || ctx.id || "");
  const ix = job ? CloudJobs.idx(job) : null, r = ix && ix.res.get(id) || null, it = ix && ix.it.get(id) || null;
  const bill = !!(e && e.x);
  const gone = !!(e && e.goneFromTally);
  const deleted = (bill && e.status === "deleted") || ctx.missing === true;
  const mk = (code, todo, action, more) => Object.assign({code, words: POST_STATUS[code].words, todo: todo || "", action: action || null, tab: POST_STATUS[code].tab}, more || {});
  const tid = postTallyIdOf(e, r, ids, marks, job);
  const idSay = tid.vch ? "Tally id " + tid.vch : tid.batchEnd ? "in batch ending Tally id " + tid.batchEnd : "";
  const again = {kind: "postAgain", label: "Post again"};
  const backInReview = bill && !["approved", "deleted"].includes(e.status);
  if (job){
    if (ctx.reg && typeof postRegStatus === "function"){ const z = postRegStatus(ctx.reg, e, job, mk, tid, ctx); if (z !== undefined) return z; }     // migration 111 (src/js/98)
    const live = ["waiting", "taken", "running"].includes(job.status) || !!job.checking;
    const ownerMark = !!((r && r.byOwner) || (it && it.byOwner));
    const releasedByOwner = !!((ids && ids.released_by === "owner" && ids.released_at) || (ownerMark && ((r && r.state === "notfound") || (it && it.state === "notfound"))));
    const okR = !releasedByOwner && !!((r && (r.ok === true || postAlready(r))) || (it && ["in_tally", "posted"].includes(it.state)));
    const at = (r && r.sentAt) || job.updated_at || job.created_at || "";
    if (releasedByOwner){
      if (bill && e.status === "approved" && !e.exportedAt) return null;              // back in Ready to post
      const why = (ids && ids.released_why) || (r && r.reason) || "";
      // decision B (migration 55): who said so and when (tally_post_marks 'released'; any member who may post), and that
      // the FinCom Bridge looked in Tally first
      const rm = [].concat(marks || []).filter(x => x && x.action === "released").slice(-1)[0];
      const rwho = rm && rm.by_user ? (ctx.me && rm.by_user === ctx.me ? "You" : postWhoSay(rm.by_user)) : (r && r.by) || (it && it.by) || "";
      const rwhen = (rm && rm.at) || (r && r.byOwnerAt) || (it && it.byOwnerAt) || "";
      const wt = postReasonText(why), wm = /^Not in Tally: released by [^(]* on [^(]*\(([\s\S]*)\)$/.exec(wt);
      return mk(8, (rwho ? rwho + " said it is not in Tally" + (rwhen ? " on " + postWhenSay(rwhen) : "") : "Marked not in Tally") + (why ? " (" + (wm ? wm[1] : wt) + ")" : "") + ". It can be posted again.", deleted || !bill ? null : again, {reason: {id: "released", reason: "Not in Tally: released", fix: "It can be posted again."}, released: true, markedBy: rm && rm.by_user, markedAt: rwhen});
    }
    if (okR){
      if (gone) return mk(6, "FinCom's copy of Tally did not show it on " + (typeof fmtDate === "function" ? fmtDate(String(e.goneFromTally).slice(0, 10)) : String(e.goneFromTally).slice(0, 10)) + ". Look in Tally's Day Book for " + (bill ? (typeof fmtDate === "function" ? fmtDate(e.x.invoiceDate) : e.x.invoiceDate) : "the bill's date") + ": if it is there, mark it posted; if not, press Not in Tally – post again (the FinCom Bridge looks in Tally first).",
        {kind: "settle", label: "It is in Tally: mark posted (Tally id)"}, {reason: {id: "notseen", reason: "FinCom's copy of Tally did not show it", fix: "Look in Tally's Day Book."}, id: tid, posted: at});
      if (deleted) return mk(10, (idSay ? idSay + ". " : "") + (ctx.missing ? "The bill is no longer in FinCom, so there is nothing to restore. The entry stays in Tally." : "Restore the bill in FinCom to keep its record with the entry in Tally."),
        ctx.missing ? null : {kind: "restore", label: "Restore the bill"}, {id: tid, posted: at});
      if (ownerMark || [].concat(marks || []).some(m => m && m.action === "posted")){
        const m = [].concat(marks || []).filter(x => x && x.action === "posted").slice(-1)[0];
        const who = m && m.by_user ? m.by_user : job.created_by, when = (m && m.at) || (r && r.byOwnerAt) || (it && it.byOwnerAt) || "";
        const you = ctx.me && who === ctx.me;
        return Object.assign(mk(3, "Marked posted by " + (you ? "you" : postWhoSay(who) || "an owner") + (when ? " on " + postWhenSay(when) : "") + (tid.typed ? "; Tally id typed: " + tid.typed : "") + "." + (tid.suspect ? " The Tally id typed is the bill number, not Tally's id" + (tid.vch ? "; Tally's reply said " + tid.vch : "") + ": correct it." : ""),
          tid.suspect ? {kind: "correctId", label: "Correct the Tally id"} : null, {id: tid, posted: at, markedBy: who, markedAt: when}), {words: "Posted, marked by " + (you ? "you" : postWhoSay(who) || "an owner")});
      }
      if (ids && ids.matched_at) return mk(2, "Nothing to do. FinCom found it in Tally" + (ids.matched_vch ? " (Tally id " + ids.matched_vch + ")" : "") + " on " + postWhenSay(ids.matched_at) + ".", null, {id: tid, posted: at, since: ids.matched_at});
      return mk(1, (idSay ? idSay + ". " : "") + "Nothing to do.", tid.suspect ? {kind: "correctId", label: "Correct the Tally id"} : null, {id: tid, posted: at});
    }
    // Tally may have it: its reply needs a look, no answer came, it said CREATED and FinCom could not find it, or the
    // cloud holds the id as accepted (Tally gave it an id) while the posting says it failed
    const failMsg = (r && (postLineWords(r) || r.message)) || (it && it.reason) || "";
    const heldAccepted = !!(ids && ids.accepted_at && ids.live && !ids.released_at);
    const review = (r && postNeedsReview(r)) || (it && ["needs_review", "unknown"].includes(it.state)) || (r && r.outcomeUnknown === true) || (r && r.ok === false && r.accepted === true)
      || (!live && (heldAccepted || (failMsg && (postReasonFor(failMsg, job.client_id) || {}).kind === "review")));
    if (review){
      const msg = failMsg || pcScrub(job.message, "/jobs") || "";
      const why = postReasonFor(msg, job.client_id) || {id: "noanswer", reason: "No answer from Tally: it may or may not be in Tally", fix: ""};
      const two = tid.ids.length > 1;
      const reason = two ? {id: "twice", reason: "Tally may have this entry twice (Tally ids " + tid.ids.join(" and ") + ")", fix: "Look in Tally's Day Book" + (bill ? " for " + (typeof fmtDate === "function" ? fmtDate(e.x.invoiceDate) : e.x.invoiceDate) : "") + ": keep one entry and delete the other in Tally, then mark this one posted with the Tally id you kept."} : why;
      const acc = (r && r.accepted === true) || (ids && ids.accepted_at);
      // decision B (migration 55): "Not in Tally - post again" asked: the FinCom Bridge looks in Tally first; until it has,
      // the row says so in plain words (who asked, when, why, what the bridge said last); nothing is sent meanwhile
      const ck = ctx.check && ctx.check.state === "waiting" ? ctx.check : null;
      // final review: a check given up (10 tries or 24 hours) or withdrawn says so; the person looks in Tally and settles it
      const ckDone = ctx.check && ctx.check.state === "given_up" ? (postReasonText(ctx.check.words) || "FinCom stopped looking in Tally for this entry by itself. Look in Tally: use Mark posted if it is there, or press Not in Tally \u2013 post again only after checking.") + " "
        : ctx.check && ctx.check.state === "withdrawn" ? "The check was withdrawn by " + (ctx.me && ctx.check.withdrawn_by === ctx.me ? "you" : postWhoSay(ctx.check.withdrawn_by) || "a member") + (ctx.check.withdrawn_at ? " on " + postWhenSay(ctx.check.withdrawn_at) : "") + (ctx.check.withdrawn_why ? " (" + ctx.check.withdrawn_why + ")" : "") + "; nothing was released or sent. " : "";
      // the owner's rule: the bridge did not see it on that day ("notseen"): nothing is sent; a person looks in Tally and
      // confirms "not there" (the only way it is sent again), or marks it posted
      const ns = ctx.check && ctx.check.state === "notseen" ? ctx.check : null;
      if (ns) return mk(6, (postReasonText(ns.words) || "Tally has no such voucher on that day. FinCom cannot see other dates, so a person must confirm: look in Tally (Day Book, or search the narration TDSDesk:" + String(e.id) + "); if it is not there, press \u2018I looked in Tally: not there \u2013 post again\u2019 (reason required).")
          + (ns.checked_at ? " (The FinCom Bridge looked on " + postWhenSay(ns.checked_at) + ".)" : ""),
        {kind: "settle", label: "It is in Tally: mark posted (Tally id)"}, {reason, id: tid, posted: at, accepted: !!acc, checking: live, notSeen: ns});
      if (ck) return mk(6, "Checking Tally before it is sent again: " + (postReasonText(ck.last_words) || "waiting for the FinCom Bridge to look in Tally") + ". Asked by " + (ctx.me && ck.asked_by === ctx.me ? "you" : postWhoSay(ck.asked_by) || "a member") + (ck.asked_at ? " on " + postWhenSay(ck.asked_at) : "") + (ck.why ? " (" + ck.why + ")" : "") + ". It is looked in again by itself; nothing is sent until the bridge finds it is not there.",
        {kind: "settle", label: "It is in Tally: mark posted (Tally id)"}, {reason, id: tid, posted: at, accepted: !!acc, checking: live, check: ck});
      return mk(6, ckDone + (ctx.differs ? ctx.differs + " " : "") + reason.reason + (tid.ids.length === 1 ? " (Tally id " + tid.ids[0] + ")" : "") + ". " + (reason.fix || "Look in Tally's Day Book: if it is there, mark it posted; if not, press Not in Tally – post again (the FinCom Bridge looks in Tally first).") + (deleted ? " The bill is " + (ctx.missing ? "no longer in FinCom." : "deleted in FinCom.") : ""),
        live && !acc ? null : {kind: "settle", label: "It is in Tally: mark posted (Tally id)"}, {reason, id: tid, posted: at, accepted: !!acc, checking: live});
    }
    if (live){
      // next-posting-never-stuck: what its bridge said last (Tally closed, the company not open, the Tally computer off:
      // "Tally is closed. Open Tally and <company>", no computer or Windows user named; app/src/lib/postWait.js), first
      // (review of 76d6c030e: Tally busy is no stop: a running posting is still being taken; the posting's own words
      // without a computer or Windows user named in them, postWaitMsg)
      const wait = typeof postWaitWhy === "function" ? postWaitWhy(job) : "", busy = /^Tally is busy/.test(wait), msg = typeof postWaitMsg === "function" ? postWaitMsg(job) : pcScrub(job.message, "/jobs");
      if (job.status === "waiting" || (it && it.state === "waiting" && job.status !== "running")) return mk(4, (ctx.queue ? "Number " + ctx.queue + " in the queue" : "In the queue") + ": " + (wait || (postReasonText(msg) || "waiting for the Tally computer to take it").replace(/\.?$/, ".")), job.status === "waiting" ? {kind: "cancel", label: "Cancel"} : null);
      if (wait && !busy) return mk(5, "Stopped part-way: " + wait, null);
      return mk(5, "Tally is taking it now" + (msg && !/^Taken by|^Posting$/i.test(msg) ? " (" + postReasonText(msg) + ")" : "") + ". Nothing to do.", null);
    }
    if (backInReview) return null;
    if (job.status === "cancelled"){
      // (the cloud's words for another Tally computer, migration 54 and after: said plainly, no computer or user named)
      const why0 = postReasonText(pcScrub(job.message, "/jobs")) || "cancelled", rr = postReasonFor(why0), why = rr && /^(elsewhere|startedelsewhere|nolink)$/.test(rr.id) ? rr.reason + ". " + rr.fix.replace(/\.$/, "") : why0;
      const cr0 = rr || null, late0 = cr0 && cr0.again === false;
      // migration 174 (sixth review): of a posting cancelled after it may have reached Tally, an entry whose id the cancel
      // freed (Tally clearly refused it) is posted again as any cancelled entry; only one whose id stays live is settled
      // (no id row known: settled, the safe side). The register's word comes first (seventh review): needs_review is
      // settled whatever the id says; released is free. Freed but held live by another posting: being posted there
      const rs = ctx.reg && ctx.reg.state;
      const freed = late0 && rs !== "needs_review" && (rs === "released" || !!(ids && (!ids.live || ids.released_at))), late = late0 && !freed, ck = late && ctx.check, cs = ck && ck.state;
      const elsewhere = freed && ctx.held === true;
      const cr = freed ? postReasonFor("Cancelled before the Tally computer took it") || cr0 : cr0;
      return mk(9, "Cancelled on " + postWhenSay(job.updated_at || job.created_at) + (job.created_by ? " (posted by " + postWhoSay(job.created_by) + ")" : "") + ": " + why + "." + (late ? " " + (cs === "waiting" ? "Checking Tally: " + (postReasonText(ck.last_words) || "waiting for the FinCom Bridge to look in Tally") + "." : cs === "notseen" ? postReasonText(ck.words) || "" : cr.fix) : elsewhere ? " Being posted in another posting." : freed ? " This entry is not in Tally (Tally refused it): post it again." : ""),
        deleted || !bill || elsewhere ? null : late ? {kind: "settle", label: "It is in Tally: mark posted (Tally id)"} : again, {reason: cr, accepted: !!late, check: cs === "waiting" ? ck : null, notSeen: cs === "notseen" ? ck : null});
    }
    if ((r && r.ok === false) || (it && it.state === "failed") || job.status === "failed" || (job.status === "done" && !okR)){
      const msg = (r && (postLineWords(r) || r.message)) || (it && it.reason) || pcScrub(job.message, "/jobs") || "Tally did not answer for this entry";
      const why = postReasonFor(msg, job.client_id);
      const stopped = why.kind === "stopped" || (r && r.checkFailed === true) || (!r && !it && job.status === "failed");
      const realDel = bill && e.status === "deleted";
      const safe = why.again && !(r && r.alreadySent) && !realDel && !(bill && e.exportedAt) && (bill || job.status === "failed");
      const fix = realDel ? "The bill was deleted in FinCom" + (e.deleted && e.deleted.at ? " on " + (typeof fmtDate === "function" ? fmtDate(String(e.deleted.at).slice(0, 10)) : String(e.deleted.at).slice(0, 10)) : "") + (e.deleted && e.deleted.reason ? " (" + e.deleted.reason + ")" : "") + ": restore it first." : why.fix;
      return mk(stopped ? 8 : 7, why.reason + ". " + fix, realDel ? {kind: "restore", label: "Restore the bill"} : safe ? again : null, {reason: why, alreadySent: !!(r && r.alreadySent)});
    }
    return null;
  }
  // no posting of the cloud names it: what the bill itself says
  if (!bill) return null;
  if (backInReview) return null;
  if (e.postCheckFailed){ const why = postReasonFor(e.postCheckFailed.message || "Could not check Tally, not posted. Try again."); return mk(8, why.reason + ". " + why.fix, again, {reason: why}); }
  const at = (e.tally && e.tally.at) || e.exportedAt || "";
  if (e.exportedAt && gone) return mk(6, "FinCom's copy of Tally did not show it on " + (typeof fmtDate === "function" ? fmtDate(String(e.goneFromTally).slice(0, 10)) : String(e.goneFromTally).slice(0, 10)) + ". Look in Tally's Day Book for " + (typeof fmtDate === "function" ? fmtDate(e.x.invoiceDate) : e.x.invoiceDate) + ": if it is there, mark it posted; if not, post it again.",
    {kind: "settle", label: "It is in Tally: mark posted (Tally id)"}, {reason: {id: "notseen", reason: "FinCom's copy of Tally did not show it", fix: "Look in Tally's Day Book."}, id: tid, posted: at});
  if (typeof billInTally === "function" ? billInTally(e) : (e.exportedAt && (e.postVerified || e.postByReply))){
    if (deleted) return mk(10, (idSay ? idSay + ". " : "") + "Restore the bill in FinCom to keep its record with the entry in Tally.", {kind: "restore", label: "Restore the bill"}, {id: tid, posted: at});
    if (e.tally && e.tally.byOwner) return Object.assign(mk(3, "Marked posted by " + (ctx.me && e.tally.byOwnerId === ctx.me ? "you" : e.tally.byOwner) + (e.tally.byOwnerAt ? " on " + postWhenSay(e.tally.byOwnerAt) : "") + (tid.typed || e.tally.vch ? "; Tally id typed: " + (tid.typed || e.tally.vch) : "") + ".", null, {id: tid, posted: at}),
      {words: "Posted, marked by " + (ctx.me && e.tally.byOwnerId === ctx.me ? "you" : e.tally.byOwner)});
    return mk(1, (idSay ? idSay + ". " : "") + "Nothing to do.", null, {id: tid, posted: at});
  }
  if (e.status !== "approved") return null;
  if (e.exportedAt) return mk(6, (e.postedVia === "bridge" ? "Posted" : "In a Tally file") + ", not confirmed in Tally. Look in Tally's Day Book for " + (typeof fmtDate === "function" ? fmtDate(e.x.invoiceDate) : e.x.invoiceDate) + ": if it is there, mark it posted; if not, post it again.",
    {kind: "settle", label: "It is in Tally: mark posted (Tally id)"}, {reason: {id: "unconfirmed", reason: "Not confirmed in Tally", fix: "Look in Tally's Day Book."}, id: tid, posted: at});
  if (e.postUnconfirmed) return e.postUnconfirmed.pending ? mk(5, "Tally is taking it now. Nothing to do.") : mk(6, "Sent, not confirmed in Tally. Look in Tally's Day Book before posting it again.", {kind: "settle", label: "It is in Tally: mark posted (Tally id)"}, {reason: postReasonFor("Tally did not confirm it")});
  if (ctx.ledger){ const why = postReasonFor("Ledger '" + ctx.ledger + "' does not exist"); return mk(8, why.reason + ". " + why.fix, {kind: "ledger", label: "Choose the Tally ledger"}, {reason: why}); }
  if (e.postError){ const why = postReasonFor(e.postError); return mk(why.kind === "stopped" ? 8 : 7, why.reason + ". " + why.fix, why.again ? again : null, {reason: why}); }
  return null;
}

// ---------- the rows of the page: one per entry, from the postings of FinCom's cloud (the newest naming it) and the
// bills here no posting names (posted straight to a bridge, a Tally file, a check that failed, a ledger Tally lacks)
// {key, id, kind: bill | bank | other, e (the bill, the bank line, or null), job, r, it, ids, marks, st (postStatus),
//  d: {no, party, amount, date, vchType, found, docPath, fileName, docKey}}
const PostMarks = {
  by: {}, readable: null, busy: {},
  async load(cid, force){
    if (!cid || typeof TCloud !== "object" || !TCloud.on() || this.readable === false || this.busy[cid]) return;
    const key = typeof PostIds === "object" ? PostIds.jobsKey(cid) : "", s = this.by[cid];
    if (!key || (!force && s && s.key === key && Date.now() - s.at < 60000)) return;
    this.busy[cid] = true;
    try {
      const rows = await TCloud.restAll("tally_post_marks?select=job_id,entry_id,action,vch,note,by_user,at&job_id=in.(" + key + ")&order=at.asc");
      const m = new Map();
      [].concat(rows || []).forEach(x => { const k = x.job_id + "|" + x.entry_id; if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
      const sig = JSON.stringify([...m.entries()]);
      const changed = !s || s.sig !== sig;
      this.by[cid] = {at: Date.now(), key, m, sig}; this.readable = true;
      if (changed && typeof render === "function") render();
    } catch (e){ this.readable = false; this.by[cid] = {at: Date.now(), key, m: new Map(), sig: ""}; }
    finally { delete this.busy[cid]; }
  },
  of(cid, jobId, id){ const s = this.by[cid]; return (s && s.m && s.m.get(jobId + "|" + id)) || []; }
};
// decision B (05-Oct-2026, migration 55): the checks "Not in Tally - post again" asked of the FinCom Bridge
// (tally_post_checks), the newest per posting and entry: waiting (the bridge has not looked yet, or Tally could not be
// asked: last_words), found, notfound; superseded (a Mark posted closed it), withdrawn (by the asker or an owner) and
// given_up (10 tries or 24 hours, in words): the final review of 2.3.0. A cloud without 55: none
const PostChecks = {
  by: {}, readable: null, busy: {},
  async load(cid, force){
    if (!cid || typeof TCloud !== "object" || !TCloud.on() || this.readable === false || this.busy[cid]) return;
    const key = typeof PostIds === "object" ? PostIds.jobsKey(cid) : "", s = this.by[cid];
    if (!key || (!force && s && s.key === key && Date.now() - s.at < 20000)) return;
    this.busy[cid] = true;
    try {
      const rows = await TCloud.restAll("tally_post_checks?select=*&job_id=in.(" + key + ")&order=id.asc");
      const m = new Map();
      [].concat(rows || []).forEach(x => { if (x && x.job_id) m.set(x.job_id + "|" + x.entry_id, x); });
      const sig = JSON.stringify([...m.entries()]);
      const changed = !s || s.sig !== sig;
      this.by[cid] = {at: Date.now(), key, m, sig}; this.readable = true;
      if (changed && typeof render === "function") render();
    } catch (e){ this.readable = false; this.by[cid] = {at: Date.now(), key, m: new Map(), sig: ""}; }
    finally { delete this.busy[cid]; }
  },
  of(cid, jobId, id){ const s = this.by[cid]; return (s && s.m && s.m.get(jobId + "|" + id)) || null; }
};
// the voucher a posting sent, for an entry FinCom has no record of (its bill deleted for good, or never kept): read from
// the posting's payload once, on demand
const PostPayloads = {
  by: {}, busy: false, asked: new Set(), readable: null,
  async load(jobIds){
    const want = jobIds.filter(j => j && !this.asked.has(j) && /^[0-9a-f-]{36}$/i.test(j));
    if (!want.length || this.busy || this.readable === false || typeof TCloud !== "object" || !TCloud.on()) return;
    this.busy = true; want.forEach(j => this.asked.add(j));
    try {
      const rows = await TCloud.restAll("tally_post_jobs?select=id,payload&id=in.(" + want.join(",") + ")");
      [].concat(rows || []).forEach(x => { if (x && x.id && x.payload) this.by[x.id] = x.payload; });
      this.readable = true;
      if (typeof render === "function") render();
    } catch (e){ this.readable = false; }
    finally { this.busy = false; }
  },
  voucher(jobId, id){
    const p = this.by[jobId], v = p && [].concat(p.vouchers || []).find(x => x && String(x.id) === String(id));
    return v && v.xml && typeof voucherPreview === "function" ? voucherPreview(v.xml) : null;
  }
};
function postDetailsOf(cid, id, e, kind, job, r){
  const co = (typeof S === "object" && S.companies && S.companies[cid]) || {};
  if (kind === "bill") return {no: e.x.invoiceNo || "", party: e.x.vendorName || "", amount: num(e.x.total), date: e.x.invoiceDate || "", vchType: (r && r.vchType) || (e.tally && e.tally.vchType) || (typeof vchTypeOf === "function" ? vchTypeOf(e, co) : ""),
    found: true, docKey: e.id, docPath: e.docPath || "", fileName: e.fileName || ""};
  if (kind === "bank") return {no: (e.dec && (e.dec.chq || e.dec.utr)) || e.ref || "", party: (e.dec && e.dec.name) || String(e.narr || "").slice(0, 40), amount: num(e.debit || e.credit), date: e.date || "",
    vchType: (r && r.vchType) || (e.credit ? co.receiptType || "Receipt" : co.paymentType || "Payment"), found: true};
  const v = job ? PostPayloads.voucher(job.id, id) : null;
  if (v && (v.party || v.ref || v.number || num(v.dr) || num(v.cr))) return {no: v.ref || v.number || (r && r.vchNumber) || "", party: v.party || "", amount: postVoucherAmount(v), date: v.date || "", vchType: v.type || (r && r.vchType) || "", found: true, fromPosting: true};
  return {no: "", party: "", amount: 0, date: "", vchType: (r && r.vchType) || "", found: false, need: !!job};
}
// the bill's amount in a voucher sent: the party's credit and the TDS taken from it (a round-off line is not the bill's)
function postVoucherAmount(v){
  const nm = x => String(x || "").trim().toLowerCase(), lines = (v && v.lines) || [];
  const party = lines.filter(l => !l.dr && nm(l.ledger) === nm(v.party));
  if (party.length) return r2(party.reduce((a, l) => a + num(l.amount), 0) + lines.filter(l => !l.dr && /\btds\b/i.test(l.ledger)).reduce((a, l) => a + num(l.amount), 0));
  return num(v && v.dr) || num(v && v.cr);
}
// what went to Tally (the posting's voucher) against the bill now: "" when they agree
function postDiffers(e, v){
  if (!e || !e.x || !v) return "";
  const out = [], fd = d => typeof fmtDate === "function" ? fmtDate(d) : d, mo = n => typeof money === "function" ? money(n) : String(n);
  const no = String(v.ref || v.number || "").trim(), bn = String(e.x.invoiceNo || "").trim();
  if (no !== bn) out.push("bill no. " + (no || "none") + " (the bill says " + (bn || "none") + ")");
  if (v.date && e.x.invoiceDate && v.date !== e.x.invoiceDate) out.push("date " + fd(v.date) + " (the bill says " + fd(e.x.invoiceDate) + ")");
  const amt = postVoucherAmount(v), tot = num(e.x.total);
  if (amt && tot && Math.abs(amt - tot) > 0.5) out.push("amount " + mo(amt) + " (the bill says " + mo(tot) + ")");
  return out.length ? "What went to Tally differs from the bill now: " + out.join(", ") + "." : "";
}
// (once a drawing, as postJobStates: postRev, src/js/59; the bank lines and sales by id, not looked for line by line)
function postEntryRows(cid){ return perRender(postEntryRows, postRev(cid), () => postEntryRowsNow(cid)); }
function postEntryRowsNow(cid){
  const d = typeof S === "object" && S.data ? S.data[cid] : null;
  if (!d || !d.loaded) return null;
  const jobs = postJobStates(cid), out = [], seen = new Set();
  const b = S.bank && S.bank.cid === cid && !S.bank.loading ? S.bank : null, bm = new Map();
  if (b) b.rows.forEach(q => { const k = String(q.id); if (!bm.has(k)) bm.set(k, q); });
  let sales = null;
  const pid = typeof PostIds === "object" ? PostIds.by[cid] : null;
  const me = (S.account && S.account.me && S.account.me.user_id) || "";
  const waiting = (typeof CloudJobs === "object" ? CloudJobs.list || [] : []).filter(j => j.status === "waiting").sort((x, y) => String(x.created_at || "").localeCompare(String(y.created_at || "")));
  const ledgers = postLedgerList(cid), needPay = [];
  const all = typeof CloudJobs === "object" ? CloudJobs.forClient(cid).slice().sort((x, y) => String(y.created_at || "").localeCompare(String(x.created_at || ""))) : [];
  jobs.forEach((js, id) => {
    let j = js.job;
    const e = d.entries[id] || null, bl = !e && b ? bm.get(id) : null;
    // a posting that stopped (failed, cancelled) for an entry put in Tally since, by an older or later posting or another
    // way: the entry is where it went in, not under the stopped one
    if (!js.reg && CloudJobs.stopped(j) && !CloudJobs.okIn(j).has(id)){
      const went = all.find(k => k !== j && CloudJobs.okIn(k).has(id));
      if (went) j = went;
      // in Tally another way, or marked as sent here after this posting (a Tally file, a bridge here): the bill's own state;
      // a bank line Tally has (bankMatched), the same
      else if (e && ((typeof billInTally === "function" && billInTally(e)) || (e.exportedAt && String(e.exportedAt) > String(j.created_at || "")))) return;
      else if (!e && bl && typeof bankMatched === "function" && bankMatched(bl)) return;
    }
    const kind = e ? "bill" : bl ? "bank" : "other";
    const ids = pid && pid.rows ? pid.rows.get(j.id + "|" + id) || null : null;
    const marks = PostMarks.of(cid, j.id, id);
    const ent = e || bl || {id};
    const held = typeof postIdReleased === "function" ? (postIdReleased(id, cid) === false ? true : postIdReleased(id, cid) === true ? false : null) : null;
    const missing = kind === "other" && !String(id).includes("-") && !(S.sales && (sales || (sales = new Set((S.sales.list || []).map(v => String(v.id))))).has(id));
    const c0 = {id, me, held, missing, queue: waiting.findIndex(w => w.id === j.id) + 1 || 0, check: typeof PostChecks === "object" ? PostChecks.of(cid, j.id, id) : null, reg: js.reg};
    let st = postStatus(kind === "bank" ? Object.assign({}, bl, {x: undefined}) : ent, j, ids, marks, c0);
    // C6 "what differs": an entry that needs review is set beside what the posting sent (its payload, read on demand)
    if (st && st.code === 6 && kind === "bill"){
      const v = PostPayloads.voucher(j.id, id);
      if (!v) needPay.push(j.id);
      else { const df = postDiffers(e, v); if (df) st = postStatus(ent, j, ids, marks, Object.assign({}, c0, {differs: df})); }
    }
    seen.add(id);
    if (!st) return;
    const ix = CloudJobs.idx(j), r = ix.res.get(id) || null, it = ix.it.get(id) || null;
    const det = postDetailsOf(cid, id, ent, kind, j, r);
    if (kind === "other" && !det.found) needPay.push(j.id);
    out.push({key: j.id + ":" + id, id, kind, e: kind === "other" ? null : ent, job: j, r, it, ids, marks, st, d: det, reg: js.reg});
  });
  Object.values(d.entries).forEach(e => {
    if (seen.has(String(e.id))) return;
    const miss = ledgers && e.status === "approved" && !e.exportedAt && !e.postUnconfirmed && !e.postCheckFailed ? postMissingLedgers(e) : [];
    let st = postStatus(e, null, null, [], {me, ledger: miss.length ? miss[0].ledger : ""});
    if (!st) return;
    // a bill sent and not confirmed: what the fresh read of Tally said (PostCheck, src/js/59), Post again only after a
    // read made after the posting found nothing
    if (st.code === 6 && typeof PostCheck === "object"){ const v = PostCheck.view(e); st = Object.assign({}, st, {todo: v.text + ". " + st.todo, check: v.state}); }
    out.push({key: "local:" + e.id, id: String(e.id), kind: "bill", e, job: null, r: null, it: null, ids: null, marks: [], st, d: postDetailsOf(cid, e.id, e, "bill", null, null), miss});
  });
  // 30-Oct-2026 (Fingate): a bank line posted straight to the bridge that no posting of the cloud names (no record kept),
  // not in Tally: on Errors with what Tally said, never only on the Bank page. Review (a batch Tally made only partly,
  // no answer) is 6; anything else Tally or the bridge refused is 7
  if (b) b.rows.forEach(r => {
    if (seen.has(String(r.id)) || r.state !== "ready" || !r.postError) return;
    const review = !!r.postReview || /already sent from this computer/.test(r.postError), held = review && typeof bankHeldFirm === "function" && bankHeldFirm(r);
    const st = Object.assign({code: review ? 6 : 7, words: POST_STATUS[review ? 6 : 7].words, tab: "errors", todo: r.postError,
      action: {kind: "bankLine", label: review && !held ? "Check with Tally" : "Open the bank line"}, reason: {id: held ? "held" : review ? "review" : "refused", reason: r.postError, fix: ""}},
      r.postReview ? {id: {ids: [], batchEnd: r.postReview.batchEnd || ""}, posted: r.postReview.at || ""} : {});
    out.push({key: "bank:" + r.id, id: String(r.id), kind: "bank", e: r, job: null, r: null, it: null, ids: null, marks: [], st, d: postDetailsOf(cid, r.id, r, "bank", null, null)});
  });
  if (needPay.length) setTimeout(() => PostPayloads.load([...new Set(needPay)]), 0);
  // newest first: the moment it was posted or sent, else the bill's date
  const when = x => String((x.st && x.st.posted) || (x.job && (x.job.updated_at || x.job.created_at)) || (x.e && x.e.exportedAt) || x.d.date || "");
  return out.sort((x, y) => when(y).localeCompare(when(x)));
}

// ---------- J. Hide (this user) and Remove (everyone, soft) of rows on Posted and Errors (migration 49)
// PostFlags.ok: null not read yet, true read, false the cloud has no tally_post_row_flags (the buttons are not shown).
// hide: Set of row keys hidden by this user; removed: Map row key -> {by, at, why}
const PostFlags = {
  ok: null, at: 0, busy: false, hide: new Set(), removed: new Map(), err: "",
  // review L6: only a missing function or table (migration 49 not installed) turns the buttons off; any other error
  // (permission denied, …) is said in its own words
  missing(m){ return /\b(42883|42P01|PGRST202|PGRST205)\b/.test(String(m || "")); },
  async load(force){
    if (this.busy || typeof TCloud !== "object" || !TCloud.on() || this.ok === false) return;
    if (!force && Date.now() - this.at < 60000) return;
    this.busy = true;
    try {
      const rows = await TCloud.restAll("tally_post_row_flags?select=row_key,kind,user_id,at,why,job_attempts&restored_at=is.null");
      const me = (S.account && S.account.me && S.account.me.user_id) || "";
      const hide = new Set(), removed = new Map();
      [].concat(rows || []).forEach(x => { if (!x) return; if (x.kind === "remove") removed.set(x.row_key, {by: x.user_id, at: x.at, why: x.why || "", attempts: x.job_attempts == null ? null : num(x.job_attempts)}); else if (x.kind === "hide" && (!me || !x.user_id || x.user_id === me)) hide.add(x.row_key); });
      const sig = JSON.stringify([[...hide].sort(), [...removed.keys()].sort()]), changed = sig !== this.sig;
      this.hide = hide; this.removed = removed; this.sig = sig; this.ok = true; this.at = Date.now();
      if (changed && typeof render === "function") render();
    } catch (e){
      const m = String((e && e.message) || e);
      if (this.missing(m)) this.ok = false; else this.err = m;
      this.at = Date.now();
    } finally { this.busy = false; }
  },
  isHidden(k){ return this.hide.has(k); },
  // review M1: a removal is void once the row's posting is going on again or was started again since (Retry under the same
  // job id: its attempts changed); the row is then listed where its state puts it
  removedNow(x){
    const f = x && this.removed.get(x.key);
    if (!f) return null;
    if (postRowRemoveBlock(x)) return null;
    if (x.job && f.attempts != null && num(x.job.attempts) !== f.attempts) return null;
    return f;
  },
  async call(fn, args, done, more){
    try {
      const r = await TCloud.rpc(fn, args);
      if (r && r.ok === false) throw new Error(r.error || "It was not done.");
      if (more) return true;
      if (done) toast(done);
      await this.load(true);
      return true;
    } catch (e){
      const m = String((e && e.message) || e);
      if (this.missing(m)){ this.ok = false; toast("FinCom's cloud is not ready for this yet (migration 49)."); }
      else toast(postCloudSay(m.replace(/^ERROR:\s*/i, "")));
      if (typeof render === "function") render();
      return false;
    }
  },
  // review L4: the cloud takes at most 500 rows a call: sent in batches of 500, the list read once at the end
  BATCH: 500,
  async batches(fn, keys, args, done){
    let ok = true;
    for (let i = 0; i < keys.length && ok; i += this.BATCH){
      const part = keys.slice(i, i + this.BATCH), last = i + this.BATCH >= keys.length;
      ok = await this.call(fn, Object.assign({p_keys: part}, args || {}), last ? done : null, !last);
    }
    return ok;
  },
  hideRows(keys, on){ return this.batches("tally_post_row_hide", keys, {p_on: on !== false}, on === false ? null : keys.length + (keys.length === 1 ? " row hidden" : " rows hidden") + " (for you only). Show hidden brings them back."); },
  restoreRows(keys){ return this.batches("tally_post_row_restore", keys, null, keys.length + (keys.length === 1 ? " row restored." : " rows restored.")); }
};
// a row that may not be removed: its posting is still going on (removing never cancels a posting)
function postRowRemoveBlock(x){
  const j = x && x.job;
  if (j && (["waiting", "taken", "running"].includes(j.status) || j.checking)) return "Cannot be removed: its posting is still going on. Wait for it to finish (or cancel it on To post).";
  if (x && x.st && (x.st.code === 4 || x.st.code === 5)) return "Cannot be removed: it is being posted.";
  // review L1: a bill posted straight to a bridge (no posting in the cloud): the queue here
  const e = x && !j && x.e && x.e.x ? x.e : null;
  if (e && ((e.postUnconfirmed && e.postUnconfirmed.pending) || (S.billPost && S.billPost.busy) || (typeof postSending === "function" && x.e && postSending(S.coId).has(String(e.id)))))
    return "Cannot be removed: it is being posted.";
  return "";
}
// Posted: an entry posted (1; 2, found in Tally: from when it was found; 3, marked posted by a person: from the mark) more
// than 24 hours ago is in Transactions only (postedOld); never one with an action to take (Correct the Tally id), nor a
// bill or bank line that still needs the person (billNeedsAction, bankNeedsAction: src/js/03)
function postRowOld(x){ return x.st.tab === "posted" && x.st.code <= 3 && !x.st.action && postedOld(x.st.since || (x.st.code === 3 && (x.st.markedAt || (x.e && x.e.tally && x.e.tally.byOwnerAt))) || x.st.posted)
  && !(x.e && (x.kind === "bill" ? billNeedsAction(x.e, x.job && x.job.client_id) : x.kind === "bank" && bankNeedsAction(x.e))); }
// the rows of a tab as the person sees them: {shown, hidden, removed} (search applied by the page)
function postTabRows(cid, tab){
  const all = postEntryRows(cid) || [];
  const old = postRowOld, mine = all.filter(x => x.st.tab === tab && !old(x));
  const gone = x => !!PostFlags.removedNow(x);
  return {shown: mine.filter(x => !PostFlags.isHidden(x.key) && !gone(x)), hidden: mine.filter(x => PostFlags.isHidden(x.key) && !gone(x)), removed: mine.filter(gone), old: tab === "posted" ? all.filter(old).length : 0};
}