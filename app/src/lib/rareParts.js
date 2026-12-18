// next-size-room (the size budgets of legacy.js and of the first file: tests/run_legacy_room.py, run_page_speed.py): parts of
// the program seldom used, each in a file of its own fetched the first time it is needed. One loader for all of them:
//  - a file that did not come is asked for once more at once, at a new address (past the browser's kept failure and any
//    broken copy the service worker holds: as screens/lazy.js does for a screen's file);
//  - still not there: told to Sentry (a breadcrumb and the error itself); FinCom is not refreshed by itself (as it is for a
//    screen's file): a reading in the queue or the person's typing is never cut short by it;
//  - the promise is rejected with plain words, and the caller says them on the page with a way to try again (a later ask
//    starts afresh).
import { loaderFile } from "../screens/lazy.js";
import { failedFile, tellChunk, isStaleChunk } from "../staleChunk.js";

export function rarePart(load, what) {
  const at = loaderFile(load);
  let p = null, tries = 0;
  return () => p || (p = (tries++ && at && at.plain ? import(/* @vite-ignore */ at.url + (at.url.indexOf("?") < 0 ? "?" : "&") + "retry=" + Date.now()) : load())
    .catch((e) => {
      if (!isStaleChunk(e) || !at || !at.plain) throw e;
      tellChunk("retry", failedFile(e, at.url));
      return new Promise((ok) => setTimeout(ok, 300)).then(() => import(/* @vite-ignore */ at.url + (at.url.indexOf("?") < 0 ? "?" : "&") + "retry=" + Date.now()))
        .then((m) => { tellChunk("healed", failedFile(e, at.url)); return m; }, () => { throw e; });
    })
    .then((m) => m, (e) => {
      p = null;
      const err = new Error("FinCom could not load " + what + " (" + String((e && e.message) || e || "no answer").slice(0, 120) + ")");
      try { console.error("FinCom: a part of the program could not be loaded:", what, e); } catch (x) { /* */ }
      try { if (typeof window.__fincomReport === "function") window.__fincomReport(err, "part: " + what); else if (Array.isArray(window.__fincomEarly) && window.__fincomEarly.length < 10) window.__fincomEarly.push(err); } catch (x) { /* */ }
      tellChunk("failed", failedFile(e, at && at.url));
      throw err;
    }));
}

// the words of every guide (src/js/34-help-texts.js: Help.T, GUIDE.A), for "How this tab works" (Help.load, src/js/34);
// the Help screen imports the file itself
window.loadHelpTexts = rarePart(() => import("../../../src/js/34-help-texts.js"), "the guide's words");
// the parts of the program seldom used (src/js/22-rare-parts.js: the built-in OCR's engine, a ledger list's file, the bills'
// zip, two Excel files), for needRare (src/js/00-core.js)
window.loadRare = rarePart(() => import("../../../src/js/22-rare-parts.js"), "a part of the page");
