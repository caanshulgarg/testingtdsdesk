// next-size-room (the size budgets of legacy.js and of the first file: tests/run_legacy_room.py, run_page_speed.py): parts of
// the program seldom used, each in a file of its own fetched the first time it is needed. One loader for all of them:
//  - a file that did not come is asked for once more at once, at a new address (past the browser's kept failure and any
//    broken copy the service worker holds: as screens/lazy.js does for a screen's file);
//  - still not there: told to Sentry once per file in this page (a breadcrumb and the error); FinCom is not refreshed by
//    itself (as it is for a screen's file): a reading in the queue or the person's typing is never cut short by it;
//  - the promise is rejected with an error the caller words plainly (rareSay, src/js/00-core.js: the file did not come, or
//    its code failed), with a way to try again; three failures in a row and it waits for the person's next click or key.
import { loaderFile } from "../screens/lazy.js";
import { fileName, tellChunk, isStaleChunk } from "../staleChunk.js";

// told to Sentry once per file and kind in this page (a file that cannot come is asked for at every use: one report, not
// one a use), by the file's name only (never its address: the ?retry= of a second ask made every report a new one)
const told = new Set();
function tell(key, err) {
  if (told.has(key)) return;
  told.add(key);
  try { console.error("FinCom:", err.message, err.cause || ""); } catch (x) { /* */ }
  try { if (typeof window.__fincomReport === "function") window.__fincomReport(err, "part"); else if (Array.isArray(window.__fincomEarly) && window.__fincomEarly.length < 10) window.__fincomEarly.push(err); } catch (x) { /* */ }
}
// the person's last click or key (a file that failed three times in a row is asked for again only after one)
let lastUser = 0;
if (typeof window === "object") ["pointerdown", "keydown"].forEach((k) => window.addEventListener(k, () => { lastUser = Date.now(); }, true));

// what a caller gets when it fails: e.partLoad true (the file did not come: "check the connection") or false (the file
// came and its code failed: something went wrong, told to Sentry); e.file its name
export function rarePart(load, what) {
  const at = loaderFile(load), url = (n) => at.url + (at.url.indexOf("?") < 0 ? "?" : "&") + "retry=" + n;
  let p = null, tries = 0, fails = 0, failedAt = 0;
  const fail = (partLoad, file) => { const e = new Error(partLoad ? "FinCom couldn't load " + what : "Something went wrong in FinCom"); e.partLoad = partLoad; e.file = file; return e; };
  return () => {
    if (p) return p;
    const name = (at && fileName(at.url)) || what;
    // three failures in a row: quiet (no fetch, no report) until the person clicks or types again
    if (fails >= 3 && lastUser <= failedAt) return Promise.reject(fail(true, name));
    return (p = (tries++ && at && at.plain ? import(/* @vite-ignore */ url(Date.now())) : load())
      .catch((e) => {
        if (!isStaleChunk(e) || !at || !at.plain) throw e;
        tellChunk("retry", name);
        return new Promise((ok) => setTimeout(ok, 300)).then(() => import(/* @vite-ignore */ url(Date.now())))
          .then((m) => { tellChunk("healed", name); return m; }, () => { throw e; });
      })
      .then((m) => { fails = 0; return m; }, (e) => {
        p = null; fails++; failedAt = Date.now();
        const partLoad = isStaleChunk(e), err = fail(partLoad, name);
        tellChunk("failed", name);
        const r = new Error(partLoad ? "FinCom part file not loaded: " + name : "FinCom part file failed: " + name + ": " + String((e && e.message) || e).slice(0, 160));
        r.cause = e;
        tell((partLoad ? "load:" : "code:") + name, r);
        throw err;
      }));
  };
}

// the words of every guide (src/js/34-help-texts.js: Help.T, GUIDE.A), for "How this tab works" (Help.load, src/js/34);
// the Help screen imports the file itself
window.loadHelpTexts = rarePart(() => import("../../../src/js/34-help-texts.js"), "the guide's words");
// the parts of the program seldom used (src/js/22-rare-parts.js: the built-in OCR's engine, a ledger list's file, the bills'
// zip, two Excel files), for needRare (src/js/00-core.js)
window.loadRare = rarePart(() => import("../../../src/js/22-rare-parts.js"), "a part of the page");
