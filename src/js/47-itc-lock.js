/* @react-lazy: begin 47-itc-lock.js (the React app loads this file with the credit of GSTR-3B table 4: app/src/lib/itcFinal.js, in the file app/src/lib/gstr1Fix.js brings; build.py react_parts) */
// (next-zero-exceptions, size) out of src/js/47-closed-periods.js and legacy.js: only app/src/lib/itcFinal.js calls it
// The ITC side's (app/src/lib/itcFinal.js):
//  toYm: the month a decision puts the credit in. Take now (or though not in 2B): the month on screen M, as always; Take now
//        viewed from a month before the line's 2B month (on the 2B basis), the 2B month: never before it (Take now though
//        not in 2B is the person's choice to take it before 2B: its month as before)
//  w:    the words when the change from the line's decision in force to s1 moves a filed month's credit (GSTLock.itc,
//        src/js/47-gst-lock-checks.js, with the GST screens); the check not loaded and a month filed: refused, try again
//  decide: a decision on lines (ITCF.decide): set(keys, month) for those that may take it; {ok, refused, lock (the words of
//        the first refused for a filed month), ahead (Take now went to a month after M: the screen says so)}
const ITCLock = {
  toYm(reg, r, code, ym, M){
    return code === "later" ? ym || "" : code !== "now" && code !== "booksnow" ? "" :
      code === "now" && r.tm && (!M || M < r.tm) && (((S.books || {}).itcBasis || {})[reg || ""] || "2b") === "2b" ? r.tm : M || r.tm || r.bm || "";
  },
  w(reg, r, s1){ return typeof GSTLock !== "object" || !r || r.fixed || !GSTLock.any(reg) ? "" : GSTLock.itc ? GSTLock.itc(reg, r, s1) : GSTLock.NOT; },
  decide(reg, rows, code, ym, M, set){
    const by = {}, refused = []; let lock = "", ahead = "";
    rows.forEach(r => {
      if (code && !(r.allow || []).includes(code)) { refused.push(r); return; }
      const to = this.toYm(reg, r, code, ym, M), w = this.w(reg, r, Object.assign({}, r.s || {}, {d: code, ym: to}));
      if (w){ lock = lock || w; refused.push(r); return; }
      (by[to] = by[to] || []).push(r.key);
      if (code === "now" && to > M) ahead = to;
    });
    Object.keys(by).forEach(to => set(by[to], to));
    return {ok: rows.length - refused.length, refused, lock, ahead};
  }
};
if (typeof globalThis === "object") globalThis.ITCLock = ITCLock;
/* @react-lazy: end */
