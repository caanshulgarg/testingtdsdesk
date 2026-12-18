// next-zero-exceptions (third review, M1): GSTR-3B is never worked out before its table-4 credit is on it. The credit
// (lib/itcFinal.js, wrapping GSTR.threeBm) comes in a file of its own with lib/gstr1Fix.js, fetched at once by main.jsx
// (the app's first file is at its size budget). Until it is in, every 3B of the page (MIS, My MIS, Reports, the exports,
// the GST API's compare, the Assistant: every caller goes through GSTR.threeBm) throws "not ready" instead of giving a
// figure without the credit: the MIS says "Working out GST…" (src/js/07-mis.js gstOk, compliance's gstWait) and keeps
// nothing worked out without it. That file not coming even after FinCom's one refresh (staleChunk.js): reported to
// Sentry, a banner says so, and GST figures stay paused (never worked out without the credit).
export const GST_WAIT = "Working out GST\u2026";
export const GST_PAUSED = "Part of FinCom could not load \u2014 GST figures are paused. Reload to try again.";
export const gstSay = () => (typeof window === "object" && window.FCGstPaused ? GST_PAUSED : GST_WAIT);

export function guardGst(G) {
  if (!G || typeof G.threeBm !== "function" || G.threeBm.itcFinal || G.threeBm.gstGuard) return false;
  const raw = G.threeBm;
  G.threeBm = function (ym, reg) {
    if (!G.threeBm.itcFinal) { const e = new Error(gstSay()); e.gstWait = true; throw e; }
    return raw.call(this, ym, reg);
  };
  G.threeBm.gstGuard = true;
  return true;
}

// the file with the credit did not come, after the refresh too: told to Sentry (as an error, not only a breadcrumb), a
// banner, and the page drawn again (the MIS then says the GST figures are paused)
export function gstPaused(e) {
  if (typeof window !== "object" || window.FCGstPaused) return;
  window.FCGstPaused = true;
  const err = e instanceof Error ? e : new Error(String((e && e.message) || e || "the GST credit file did not load"));
  try { if (typeof window.__fincomReport === "function") window.__fincomReport(err, "gst-credit-file"); else if (Array.isArray(window.__fincomEarly)) window.__fincomEarly.push(err); } catch (x) { /* never in the way */ }
  try {
    if (!document.querySelector("[data-gst-paused]")) {
      const d = document.createElement("div");
      d.setAttribute("data-gst-paused", ""); d.setAttribute("role", "alert"); d.className = "stale-reload";
      d.appendChild(document.createTextNode(GST_PAUSED + " "));
      const b = document.createElement("button"); b.type = "button"; b.className = "linkbtn"; b.textContent = "Reload";
      b.onclick = () => { try { location.reload(); } catch (x) { /* */ } };
      d.appendChild(b);
      (document.body || document.documentElement).appendChild(d);
    }
  } catch (x) { /* the MIS still says it */ }
  try { if (typeof render === "function") render(); } catch (x) { /* drawn later */ }
}
