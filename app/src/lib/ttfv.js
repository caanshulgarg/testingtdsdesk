// Time to first value (next-ttfv, migration 264): ttfv.mark(step) tells FinCom a milestone only the app sees, for the
// signed-in person's own firm: 'firm_set_up' (the firm's details filled from its GSTIN), 'health_opened' (a client's health
// check opened, parts/Health.jsx; the server counts it only once the last 7 days are read; 'client_opened', a client's
// Overview opened, was its stand-in until the health check existed: next-health no longer sends it). Quiet: never waits, never fails a page. Once FinCom says it is
// kept, this page asks no more; until then at most once every 2 minutes a step (a cloud without 264: refused, ignored).
const kept = new Set(), tried = {};
export const ttfv = {
  mark(step) {
    if (kept.has(step) || Date.now() - (tried[step] || 0) < 120000) return;
    tried[step] = Date.now();
    try {
      if (typeof TCloud !== "object" || !TCloud.rpc) return;
      Promise.resolve(TCloud.rpc("ttfv_mark", { p_step: step })).then((r) => { if (r === true) kept.add(step); }, () => {});
    } catch (e) { /* not signed in to the cloud: nothing to tell */ }
  },
};
if (typeof globalThis === "object") globalThis.ttfv = ttfv;
