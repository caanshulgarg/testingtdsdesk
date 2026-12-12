// FinCom's cloud slow, down or busy (staging, 11-Dec-2026: the database stopped answering for about 3 hours, then for about
// 5 minutes Supabase answered 429, 401, 500, 503 and 522; pages said "Something went wrong on this page", the Payroll page
// stayed on "Saving the matching to FinCom's cloud…"). Every request to FinCom's cloud (Cloud.api, Cloud.fn, TCloud's
// lists, the token's refresh: all go through fetch) passes here, under the callers' own waits (Cloud.timed, src/js/27):
//   - a failure is put in plain words: no connection or no answer, busy (429), not answering (5xx, 522), the sign-in not
//     renewed; never the browser's "Failed to fetch" nor "Cloud error 522"
//   - a request that is safe to send twice (a read, a PUT or DELETE by key only, an insert-if-absent upsert, a read-only
//     rpc, a refresh of the token within 8 s of its first send) is tried again by itself, with a growing wait and jitter (Retry-After when the cloud gives one); a write that is not
//     safe to repeat (a posting, anything that queues a Tally job) is sent once, as before, and left to its own queue
//   - while the cloud is down, one quiet banner says FinCom works from this computer's copy; it goes when the cloud
//     answers again (FinCom asks it now and then by itself), and what waits to be sent is sent then
//   - the token's refresh: jittered after an outage, tried again with a growing wait, and held off for a while after the
//     cloud refused it as too many (429), so every request of every tab does not ask for it at once (one refresh at a time
//     across tabs: sessLock, src/js/43). The refresh token rotates: a re-send is made only within 8 s of the first (GoTrue's
//     reuse interval is 10 s), never once the session here changed, and a "refresh_token_already_used" met on a re-send is
//     never a sign-out (the session is read again by the caller); 40 s at most in all
//   - an edge function's own answer (its JSON, its 429 or 504) is left as it is; only a gateway's page or no answer is
//     the cloud's trouble
// main.jsx hands every cloud request here from the first one (start): this file is loaded at once, outside the first file
// window.FinComCloud: {net, words(kind)}
const W = window, now = () => Date.now();
const net = { state: "ok", kind: "", lastBad: 0, backAt: 0, retryAt: 0, down: 0 };
// no answer from the cloud's gateway (408 is its "request timeout"): not answering
const DOWN = new Set([408, 502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530]);
const KEPT = "Your work is kept on this computer.";
export function words(kind, secs) {
  if (kind === "busy") return "FinCom’s cloud is busy — trying again in " + Math.max(1, Math.round(secs || 20)) + " s. " + KEPT;
  if (kind === "auth") return "FinCom’s cloud could not renew your sign-in just now — trying again… " + KEPT;
  if (kind === "net") return "FinCom’s cloud isn’t answering right now (no network connection to it) — trying again… " + KEPT;
  return "FinCom’s cloud isn’t answering right now — trying again… " + KEPT;
}
const MINE = /FinCom’s cloud (isn’t answering|is busy|could not renew)/;
const base = () => { try { return String(Cloud.cfg().url || "").replace(/\/+$/, ""); } catch (e) { return ""; } };
const partOf = (url) => { const b = base(); if (!b || url.indexOf(b + "/") !== 0) return ""; const m = /^\/(rest|auth|functions|storage)\/v1\//.exec(url.slice(b.length)); return m ? m[1] : ""; };
const hdr = (h, k) => { try { if (!h) return ""; if (typeof h.get === "function") return h.get(k) || ""; if (Array.isArray(h)) { const x = h.find((p) => String(p[0]).toLowerCase() === k); return x ? x[1] : ""; }
  const n = Object.keys(h).find((x) => x.toLowerCase() === k); return n ? String(h[n]) : ""; } catch (e) { return ""; } };
// an rpc that only reads (by its name), never one that writes, queues or posts
const READ_RPC = /(^|_)(list|lists|status|info|get|read|count|counts|find|search|summary|days|mine|account|whoami|health|ping)($|_)/;
const WRITE_RPC = /(enqueue|queue|post|take|claim|create|insert|add|save|set|put|update|upsert|delete|remove|mark|send|make|retry|resume|cancel|withdraw|approve|release|charge|debit|credit|consume|use|redeem|log|record|write|move|merge|link|unlink|own)/;
// upserts tried again: an insert-if-absent (resolution=ignore-duplicates: a row already there is never overwritten; today
// tds_challan_allocations, src/js/79) on any table, and a merge (resolution=merge-duplicates) only on a table listed here,
// append-only or keyed so that a second send cannot overwrite newer data. None is listed: records and clients (src/js/27,
// 19, lib/gzUpload.js) are never sent again from here (a late copy would overwrite a newer one); their saves keep their
// own queue and resend
const MERGE_OK = new Set([]);
// a DELETE or PUT is sent again only when it names its rows by key alone (id, *_id, kind: eq. or in.); one with a
// condition (updated_at=eq.…, status, lt./gt. …) is not
const byKeyOnly = (path) => String(path.split("?")[1] || "").split("&").filter(Boolean).every((x) => { const i = x.indexOf("="), k = i < 0 ? x : x.slice(0, i), v = i < 0 ? "" : decodeURIComponent(x.slice(i + 1));
  return /^(select|on_conflict|columns)$/.test(k) || (/^(id|[a-z0-9_]+_id|kind)$/.test(k) && /^(eq|in)\./.test(v)); });
function safeToRepeat(part, method, path, init) {
  const h = init && init.headers;
  if (hdr(h, "idempotency-key")) return true;
  if (method === "GET" || method === "HEAD") return true;
  if (part !== "rest" && part !== "storage") return false;
  if (method === "PUT" || method === "DELETE") return part === "storage" || byKeyOnly(path);
  if (method !== "POST") return false;
  if (part === "storage") return /^true$/i.test(hdr(h, "x-upsert"));
  const pf = hdr(h, "prefer"), table = (/^\/rest\/v1\/([a-z0-9_]+)/i.exec(path) || [])[1] || "";
  if (/resolution=ignore-duplicates/.test(pf)) return true;
  if (/resolution=merge-duplicates/.test(pf)) return MERGE_OK.has(table);
  const m = /^\/rest\/v1\/rpc\/([a-z0-9_]+)/i.exec(path);
  return !!m && READ_RPC.test(m[1]) && !WRITE_RPC.test(m[1]);
}
const REFRESH = /^\/auth\/v1\/token\?grant_type=refresh_token/;
const hold = { until: 0, n: 0 };
const sleep = (ms, signal) => new Promise((ok, no) => {
  if (signal && signal.aborted) return no(signal.reason || new DOMException("Aborted", "AbortError"));
  const t = setTimeout(() => { if (signal) signal.removeEventListener("abort", stop); ok(); }, ms);
  const stop = () => { clearTimeout(t); no(signal.reason || new DOMException("Aborted", "AbortError")); };
  if (signal) signal.addEventListener("abort", stop, { once: true });
});
const jit = (ms) => Math.round(ms * (0.5 + Math.random() / 2));
// Retry-After, when the browser lets it be read (a cross-site answer may not show it): 0 when it cannot be, 5 minutes at most
const raw = (r) => { try { return (r && r.headers && r.headers.get("retry-after")) || ""; } catch (e) { return ""; } };
const afterSecs = (r) => { const v = raw(r); if (!v) return 0; const n = Number(v); if (isFinite(n)) return Math.min(300, Math.max(0, n)); const d = Date.parse(v); return isFinite(d) ? Math.min(300, Math.max(0, (d - now()) / 1000)) : 0; };
const reply = (status, body, r) => { const h = new Headers({ "Content-Type": "application/json" }); const ra = raw(r); if (ra) try { h.set("Retry-After", ra); } catch (e) { /* */ }
  return new Response(JSON.stringify(body), { status, headers: h }); };
const netErr = (why) => Object.assign(new TypeError(words(why)), { cloud: why });

// ---------- the banner and the cloud's state ----------
let bar = null, probeT = 0, tick = 0, probes = 0;
function draw() {
  if (net.state === "ok") { if (bar) bar.hidden = true; clearInterval(tick); tick = 0; return; }
  if (!document.body) return;
  if (!bar) {
    bar = document.createElement("div"); bar.setAttribute("data-cloud-banner", ""); bar.setAttribute("role", "status"); bar.setAttribute("aria-live", "polite");
    bar.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9000;max-width:min(620px,calc(100vw - 32px));padding:8px 14px;border-radius:8px;background:#1E2A25;color:#fff;font:13px/1.45 -apple-system,Segoe UI,Arial,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.18);pointer-events:none";
    document.body.appendChild(bar);
  }
  const signed = (() => { try { return !!Cloud.on(); } catch (e) { return false; } })();
  const off = typeof navigator === "object" && navigator.onLine === false;
  const t = net.state === "busy" ? words("busy", (net.retryAt - now()) / 1000)
    : off ? "Working offline — this computer has no internet." + (signed ? " Your changes are kept on this computer and sent when it is back." : "")
    : (signed ? "Working offline — " : "") + (net.kind === "auth" ? "FinCom’s cloud could not renew your sign-in yet" : "FinCom’s cloud isn’t answering right now") + "; trying again…"
      + (signed ? " Your changes are kept on this computer and sent when FinCom’s cloud is back." : "");
  if (bar.textContent !== t) bar.textContent = t;
  bar.hidden = false;
  if (net.state === "busy" && !tick) tick = setInterval(() => { if (net.state === "busy" && net.retryAt > now()) draw(); }, 1000);
}
function trouble(kind, secs) {
  net.lastBad = now(); net.kind = kind;
  if (net.state === "ok") net.down = now();
  net.state = kind === "busy" ? "busy" : "down";
  if (kind === "busy") net.retryAt = now() + Math.max(1, secs || 20) * 1000;
  draw(); probeSoon();
}
function back() {
  if (net.state === "ok") return;
  const long = now() - net.down > 15000;
  net.state = "ok"; net.kind = ""; net.backAt = now(); probes = 0; clearTimeout(probeT); probeT = 0; draw();
  // what waits to be sent goes now (after a jitter: every tab and computer came back at the same moment)
  if (long) setTimeout(() => { try { if (Cloud.on() && Cloud.st.firm && Cloud.cfg().auto !== false && typeof cloudSync === "function") cloudSync(false); } catch (e) { /* the next round sends it */ } }, jit(4000));
}
// while the cloud is down: asked now and then (5 s, 10 s, 20 s, then every 30 s, jittered), a cheap read of the database
function probeSoon(ms) {
  if (probeT || net.state === "ok") return;
  const wait = ms != null ? ms : net.state === "busy" ? Math.max(1000, net.retryAt - now()) : jit(Math.min(30000, 5000 * 2 ** Math.min(probes, 3)));
  probeT = setTimeout(probe, wait);
}
async function probe() {
  probeT = 0; probes++;
  const b = base(); let s = null; try { s = Cloud.sess(); } catch (e) { s = null; }
  if (!b || net.state === "ok") return;
  const key = (() => { try { return Cloud.cfg().key; } catch (e) { return ""; } })();
  const ac = typeof AbortController === "function" ? new AbortController() : null, t = setTimeout(() => { try { ac && ac.abort(); } catch (e) { /* */ } }, 15000);
  try {
    const r = await orig(s && s.access_token ? b + "/rest/v1/members?select=user_id&limit=1" : b + "/auth/v1/health",
      { headers: s && s.access_token ? { apikey: key, Authorization: "Bearer " + s.access_token } : { apikey: key }, signal: ac ? ac.signal : undefined, cache: "no-store" });
    try { r.body && r.body.cancel(); } catch (e) { /* */ }
    if (r.status === 429) trouble("busy", afterSecs(r) || 20);
    else if (r.status >= 500) trouble("down");
    else return back();
  } catch (e) { trouble("down"); }
  finally { clearTimeout(t); }
  probeSoon();
}

// ---------- fetch ----------
let orig = null;
const jsonOf = async (r) => { try { const t = await r.clone().text(); return t ? JSON.parse(t) : null; } catch (e) { return undefined; } };   // undefined: not JSON
export async function cloudFetch(input, init) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : "";
  const part = url && url.indexOf("/v1/") > 0 ? partOf(url) : "";       // (the bridge's frequent calls go straight on)
  if (!part) return orig(input, init);
  const path = url.slice(base().length), method = String((init && init.method) || "GET").toUpperCase();
  const body = init && init.body, signal = init && init.signal;
  const again = (body == null || typeof body === "string" || body instanceof Blob || body instanceof ArrayBuffer || ArrayBuffer.isView(body) || body instanceof URLSearchParams);
  const refresh = REFRESH.test(path) && method === "POST";
  const repeat = again && (refresh || safeToRepeat(part, method, path, init));
  // the token's refresh held off after a 429: answered here, nothing sent (the session stays: no refusal code)
  if (refresh && now() < hold.until) return reply(503, { msg: words("auth"), error_code: "" });
  const t0 = now(), deadline = t0 + 40000;
  // the refresh token sent, and whether the session here moved on since (another tab or request refreshed it)
  const sentTok = refresh ? (() => { try { return JSON.parse(body).refresh_token || ""; } catch (e) { return ""; } })() : "";
  const moved = () => { try { const x = Cloud.sess(); return !x || (!!sentTok && x.refresh_token !== sentTok); } catch (e) { return false; } };
  const authReply = () => reply(503, { msg: words("auth"), error_code: "" });
  if (refresh && (net.state !== "ok" || now() - net.backAt < 30000)) { await sleep(Math.round(Math.random() * 1500), signal); if (moved()) return authReply(); }
  const tries = refresh ? 5 : repeat ? 4 : 1;
  // a request with no wait of its own (the sign-in's calls, Cloud.authApi): given up after 30 s, as no answer; the
  // refresh: 40 s in all from its first send, whatever its caller's wait
  const own = typeof AbortController === "function" && (refresh || (!signal && (part === "rest" || part === "auth")));
  let first = 0;
  for (let n = 0; ; n++) {
    let r = null, err = null, ac = null, tm = 0, late = false;
    const sent = now(); if (!first) first = sent;
    if (own) {
      ac = new AbortController(); tm = setTimeout(() => { late = true; ac.abort(); }, refresh ? Math.max(0, deadline - now()) : 30000);
      if (signal) { if (signal.aborted) ac.abort(); else signal.addEventListener("abort", () => ac.abort(), { once: true }); }
    }
    try { r = await orig(input, own ? Object.assign({}, init, { signal: ac.signal }) : init); } catch (e) { err = e; }
    finally { clearTimeout(tm); }
    if (err && !late && ((signal && signal.aborted) || err.name === "AbortError")) {
      // stopped by the caller: by its wait (Cloud.timed) when the cloud kept it long, so the cloud is slow
      if (now() - sent > 10000) trouble("down");
      throw err;
    }
    let kind = "";
    if (err) kind = "net";
    else if (part === "functions") {
      // a function's own answer (its JSON, even a 429 or a 504 of its own) is its caller's; only a gateway's page is trouble
      if ((r.status === 429 || DOWN.has(r.status) || r.status === 500) && (await jsonOf(r)) === undefined) kind = r.status === 429 ? "busy" : "down";
    }
    else if (r.status === 429) kind = "busy";
    else if (DOWN.has(r.status)) kind = "down";
    else if (r.status === 500) {
      // a 500 with the database's own error (its code, not PostgREST's) is an answer, not an outage: no banner
      const j = await jsonOf(r);
      if (!(j && j.code && !/^PGRST/.test(String(j.code)))) kind = "down";
    }
    else if (refresh && r.status >= 400 && r.status < 500) {
      const j = await jsonOf(r), code = String((j && (j.error_code || j.error)) || "");
      // our own re-send met the rotation (the first send was taken after all): never a sign-out; the caller reads the
      // session again (another tab, or this one, holds the new token) and keeps it
      if (n > 0 && /already_used|not_found|invalid_grant/.test(code)) return authReply();
      // a 401 that is not the firm account's refusal (no refusal code): the outage's, tried again
      if ((r.status === 401 || r.status === 403) && !/refresh_token|session|invalid_grant|banned/.test(code)) kind = "auth";
    }
    if (!kind) {
      if (r.status < 500) { back(); if (refresh) { hold.n = 0; hold.until = 0; } }
      return r;
    }
    trouble(kind === "net" ? "down" : kind, afterSecs(r) || 20);
    const wait = Math.max(afterSecs(r) * 1000, jit((refresh ? 1000 : 800) * 2 ** n));
    // the refresh: re-sent only within 8 s of its first send (the old token is still taken then), before its deadline
    const over = refresh ? now() + wait - first > 8000 || now() + wait >= deadline : now() - t0 + wait > 15000;
    if (!repeat || n + 1 >= tries || over) {
      // a refresh refused as too many (429): no other is sent for a while (its Retry-After, else 5 s, 10 s … 30 s)
      if (refresh && kind === "busy") { hold.n++; hold.until = now() + Math.max(afterSecs(r) * 1000, jit(Math.min(30000, 5000 * 2 ** Math.min(hold.n - 1, 3)))); }
      if (err) throw netErr(refresh ? "auth" : late ? "down" : "net");
      return finalReply(r, part, kind);
    }
    if (r) { try { r.body && r.body.cancel(); } catch (e) { /* */ } }
    await sleep(wait, signal);
    if (refresh && moved()) return authReply();
  }
}
// the last answer, in plain words for the callers (Cloud.api reads message, Cloud.fn error, Cloud.authCall msg); a function's
// own JSON answer (its kind, its wait) is left as it is
function finalReply(r, part, kind) {
  try { r.body && r.body.cancel(); } catch (e) { /* */ }
  const w = words(kind, afterSecs(r) || 20);
  return reply(r.status, { message: w, msg: w, error: w, error_code: "", hint: "" }, r);
}

// ---------- plain words for a failed fetch ----------
// only an error that is itself a network failure (the browser's "Failed to fetch", "Load failed", "NetworkError", or a
// request stopped by our own timeout) is said as the cloud's; a program error is never re-worded, whatever the cloud's state
const NET = /^(TypeError: )?(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?|Network request failed)$/i;
function wrapPlain() {
  const pe = W.plainError;
  if (typeof pe !== "function") return false;
  if (pe.cloudWords) return true;
  const f = function (e) {
    const raw = String(e && e.message ? e.message : e == null ? "" : e).trim();
    if (MINE.test(raw)) return null;
    if (NET.test(raw) || (e && e.cloud)) return { text: words("net"), details: raw };
    return pe.apply(this, arguments);
  };
  f.cloudWords = true;
  W.plainError = f;
  return true;
}
// main.jsx: with the fetch as it was before (f0); gives the wrapper every cloud request goes through
export function start(f0) {
  if (W.FinComCloud) return W.FinComCloud.fetch;
  orig = f0;
  // plainError is legacy.js's (src/js/01): wrapped now, or once it is there
  if (!wrapPlain()) { let k = 0; const t = setInterval(() => { if (wrapPlain() || ++k > 60) clearInterval(t); }, 500); document.addEventListener("DOMContentLoaded", wrapPlain, { once: true }); }
  W.addEventListener("offline", () => trouble("net"));
  W.addEventListener("online", () => { if (net.state !== "ok") { clearTimeout(probeT); probeT = 0; probeSoon(jit(1500)); } });
  if (typeof navigator === "object" && navigator.onLine === false) trouble("net");
  W.FinComCloud = { net, words, fetch: cloudFetch };
  return cloudFetch;
}
