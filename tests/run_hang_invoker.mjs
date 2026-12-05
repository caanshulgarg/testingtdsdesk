// node run_hang_invoker.mjs - hang-tally-sync (review of the "Page blocked" figures, FINCOM-APP-STAGING-G): what the hang
// reporter (app/src/hangWatch.js frameTags, invokerOf) sends of a long animation frame:
//   1. the invoker: an entry point's code name only (TimerHandler:setTimeout, DIV.onclick, IDBRequest.onsuccess); never
//      for a script file's own run (classic-script, module-script: its invoker is the file's address); an invoker that
//      carries an address (IFRAME[src=/review/client/<id>/...].onload, a URL) or an id (#...) is cut there or not sent;
//   2. render_ms: the rendering step without the scripts run in it (requestAnimationFrame callbacks from renderStart on),
//      which count in script_ms; other_ms the rest; nothing negative.
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { frameTags, invokerOf } = await import(path.join(HERE, "..", "app", "src", "hangWatch.js"));
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const inv = (invoker, invokerType = "event-listener") => invokerOf({ invoker, invokerType });

console.log("1. the invoker");
ok(inv("TimerHandler:setTimeout", "user-callback") === "TimerHandler:setTimeout" && inv("DIV.onclick") === "DIV.onclick" && inv("IDBRequest.onsuccess") === "IDBRequest.onsuccess", "code names kept");
ok(inv("https://staging.fincom.live/review/legacy.js", "classic-script") === "" && inv("https://staging.fincom.live/review/assets/index-x.js", "module-script") === "", "a script file's own run: no invoker");
ok(inv("IFRAME[src=/review/client/c000115838/books].onload") === "", "IFRAME[src=/review/client/<id>/...].onload: not sent (" + inv("IFRAME[src=/review/client/c000115838/books].onload") + ")");
ok(inv("DIV#zz-c000115838.onclick") === "", "an element's id: not sent (" + inv("DIV#zz-c000115838.onclick") + ")");
ok(inv("Window.fetch.then://x.example/c000115838") === "Window.fetch.then" || inv("Window.fetch.then://x.example/c000115838") === "", "an address after :// is cut off");
ok(inv("ALPHA TRADERS") === "" && inv("") === "" && invokerOf(null) === "", "words or nothing: not sent");
const t = frameTags([{ startTime: 1000, duration: 3000, renderStart: 3500, styleAndLayoutStart: 3800, scripts: [
  { startTime: 1000, duration: 2000, invoker: "IFRAME[src=/review/client/c000115838/books].onload", invokerType: "event-listener" },
  { startTime: 3500, duration: 200, invoker: "FrameRequestCallback", invokerType: "user-callback" }] }]);
ok(!("invoker" in t), "the longest script's invoker carries an address: no invoker tag (" + JSON.stringify(t) + ")");

console.log("2. the rendering step without its scripts");
ok(t.script_ms === "2200" && t.render_ms === "300" && t.style_ms === "200" && t.other_ms === "500", "script 2,200, render 300 (500 less the 200 ms rAF script), style 200, other 500: " + JSON.stringify(t));
const n = frameTags([{ startTime: 0, duration: 100, renderStart: 50, scripts: [{ startTime: 50, duration: 90 }] }]);
ok(Object.values(n).every((v) => !/^-/.test(v)), "nothing negative (" + JSON.stringify(n) + ")");

console.log("3. (next-fix-block2s) synchronous waits, unlisted time, the longest script, the app's own time");
const p = frameTags([{ startTime: 0, duration: 2048, scripts: [{ startTime: 1, duration: 2047, pauseDuration: 2006, forcedStyleAndLayoutDuration: 3, sourceCharPosition: 243597, invoker: "TimerHandler:setTimeout", invokerType: "user-callback" }] }]);
ok(p.pause_ms === "2006" && p.layout_ms === "3" && p.cause === "pause" && p.top_ms === "2047" && p.pos === "243597" && p.scripts === "1", "a 2 s synchronous wait inside the app's timer: cause pause (" + JSON.stringify(p) + ")");
const u = frameTags([{ startTime: 0, duration: 2014, scripts: [] }]);
ok(u.cause === "unlisted" && u.scripts === "0" && !("top_ms" in u) && u.other_ms === "2014", "no script named: cause unlisted (" + JSON.stringify(u) + ")");
const w = frameTags([{ startTime: 0, duration: 2100, renderStart: 2000, scripts: [{ startTime: 0, duration: 1990, sourceCharPosition: -1 }] }]);
ok(w.cause === "script" && w.pause_ms === "0" && !("pos" in w), "the scripts' own work: cause script, no place when the browser gives none (" + JSON.stringify(w) + ")");
const { ownIn } = await import(path.join(HERE, "..", "app", "src", "hangWatch.js"));
ok(ownIn({ startTime: 100, duration: 2000 }, [[50, 90], [120.4, 161.2]]) === "41" && ownIn({ startTime: 100, duration: 2000 }, [[50, 90]]) === "" && ownIn({ startTime: 0, duration: 10 }, null) === "", "own_ms: the runs of FinComNav.go's callback inside the frame only");

// review M1: only the fixed marks by their entry, everything else counted; the app's own attributes (data-trial) not at all
const { foreignOf } = await import(path.join(HERE, "..", "app", "src", "hangWatch.js"));
const el = (attrs, kids) => ({ attributes: attrs.map((name) => ({ name })), children: (kids || []).map((tagName) => ({ tagName })) });
const fo = foreignOf({ documentElement: el(["lang", "data-trial", "data-boot", "data-srv-tds01", "data-user-rakesh", "data-lt-installed", "data-new-gr-c-s-check-loaded", "data-gr-ext-installed"]),
  body: el(["class", "data-darkreader-mode"], ["DIV", "GRAMMARLY-DESKTOP-INTEGRATION", "TDS01-RAKESH-HELPER", "SCRIPT"]) });
ok(fo.foreign === "data-lt-,data-new-gr-,data-gr-,data-darkreader-,grammarly-" && fo.foreign_other === "3" && !/tds01|rakesh/.test(JSON.stringify(fo)), "foreign: the fixed marks only, the rest a count (" + JSON.stringify(fo) + ")");
const fl = foreignOf({ documentElement: el(Array.from({ length: 30 }, (_, i) => "data-x" + "y".repeat(60) + i)), body: null });
ok(!fl.foreign && fl.foreign_other === "30", "long unknown names: only counted (" + JSON.stringify(fl) + ")");
ok(JSON.stringify(foreignOf({ documentElement: el(["lang", "data-trial", "style"]), body: el(["class"]) })) === "{}", "only the app's own attributes: nothing sent");

console.log("4. (review of 07f485ee4) a page's own element name kept in its case is no invoker; the Sentry wrapper said so");
ok(inv("AlphaTraders.onclick") === "" && inv("ZzBillRow:onclick") === "" && inv("Bill.c") === "", "an invoker whose first part is not a browser's name: not sent (" + inv("AlphaTraders.onclick") + ")");
ok(inv("H2.onclick") === "H2.onclick" && inv("Window.requestIdleCallback") === "Window.requestIdleCallback", "a tag with a digit, Window: kept");
const sw = frameTags([{ startTime: 0, duration: 2300, scripts: [{ startTime: 0, duration: 2290, sourceURL: "https://staging.fincom.live/review/assets/sentry-C95xIUH-.js?x=1", sourceCharPosition: 1200, invoker: "BUTTON.onclick", invokerType: "event-listener" }] }]);
ok(sw.top_in === "sentry" && sw.pos === "1200", "the longest script in the Sentry chunk (a FinCom handler inside its wrapper): top_in sentry (" + JSON.stringify(sw) + ")");
const own = frameTags([{ startTime: 0, duration: 2300, scripts: [{ startTime: 0, duration: 2290, sourceURL: "https://staging.fincom.live/review/assets/index-DZTJppTC.js", sourceCharPosition: 1200 }] }]);
ok(!("top_in" in own), "the app's own file: no top_in (" + JSON.stringify(own) + ")");

console.log("5. (review of 2c14ce5cf, low 1) the script tag and the stack's function name use the filtered invoker");
const { scriptTag, framesOf } = await import(path.join(HERE, "..", "app", "src", "hangWatch.js"));
const leak = [{ sourceURL: "https://staging.fincom.live/review/assets/index-DZTJppTC.js", duration: 2100, invoker: "AlphaTraders.onclick", invokerType: "event-listener" }];
ok(typeof scriptTag === "function" && !/Alpha/.test(scriptTag(leak)) && scriptTag(leak) === "index-DZTJppTC.js:?", "script tag: no page's own element name (" + (scriptTag && scriptTag(leak)) + ")");
ok(typeof framesOf === "function" && !/Alpha/.test(JSON.stringify(framesOf(leak))), "stack frame function: no page's own element name (" + (framesOf && JSON.stringify(framesOf(leak))) + ")");
const fine2 = [{ sourceURL: "https://staging.fincom.live/review/assets/index-DZTJppTC.js", duration: 2100, invoker: "DIV.onclick", invokerType: "event-listener" }];
ok(scriptTag && scriptTag(fine2) === "index-DZTJppTC.js:DIV.onclick", "a browser's code name kept (" + (scriptTag && scriptTag(fine2)) + ")");

console.log("6. (review of 2c14ce5cf, low 5; of 9cdb9ce10, low 7) a dialog's time inside the frame taken off its figures (a dialog is not in pauseDuration in Chromium)");
const dlg = frameTags([{ startTime: 0, duration: 3300, scripts: [{ startTime: 0, duration: 3290, pauseDuration: 0 }] }], [[100, 900]]);
ok(dlg.script_ms === "2490" && dlg.pause_ms === "0" && dlg.cause === "script", "an 800 ms confirm() in a 3.3 s frame: script 2,490, pause 0, cause script (" + JSON.stringify(dlg) + ")");

console.log("7. (review of 942e79edb, lows 3 and 4) the invoker's member from a fixed list; the function name filtered as the scrubber does");
ok(inv("DIV.onRaviKumar") === "" && inv("TimerHandler:RaviKumar") === "" && inv("IDBRequest.onZzAlpha") === "" && inv("Window.fetch.RaviKumar") === "", "an invoker whose member is not a known event or callback: not sent (" + inv("DIV.onRaviKumar") + ")");
ok(inv("DIV.onclick") === "DIV.onclick" && inv("TimerHandler:setInterval") === "TimerHandler:setInterval" && inv("IDBOpenDBRequest.onupgradeneeded") === "IDBOpenDBRequest.onupgradeneeded" && inv("Response.json.then") === "Response.json.then" && inv("MessagePort.onmessage") === "MessagePort.onmessage", "known members kept");
const IX = "https://staging.fincom.live/review/assets/index-DZTJppTC.js";
const mem = [{ sourceURL: IX, duration: 2100, invoker: "DIV.onRaviKumar", invokerType: "event-listener" }];
ok(scriptTag(mem) === "index-DZTJppTC.js:?" && !/Ravi/.test(JSON.stringify(framesOf(mem))), "script tag and stack: no made-up name from the invoker's member (" + scriptTag(mem) + ", " + JSON.stringify(framesOf(mem)) + ")");
const sfn = [{ sourceURL: IX, duration: 2100, sourceFunctionName: "RaviKumar", invoker: "BUTTON.onclick", invokerType: "event-listener" }];
ok(scriptTag(sfn) === "index-DZTJppTC.js:BUTTON.onclick" && !/Ravi/.test(JSON.stringify(framesOf(sfn))), "a function name of the shape of a person's name (RaviKumar): not sent, the invoker instead (" + scriptTag(sfn) + ", " + JSON.stringify(framesOf(sfn)) + ")");
const sfn2 = [{ sourceURL: IX, duration: 2100, sourceFunctionName: "AlphaTraders.onclick" }];
ok(scriptTag(sfn2) === "index-DZTJppTC.js:?", "a function name of an invoker's shape is checked as an invoker (" + scriptTag(sfn2) + ")");
const code = [{ sourceURL: IX, duration: 2100, sourceFunctionName: "clientRow" }, { sourceURL: IX, duration: 50, sourceFunctionName: "r" }];
ok(scriptTag(code) === "index-DZTJppTC.js:clientRow" && JSON.stringify(framesOf(code)).includes('"function":"r"'), "code names (clientRow) and short minified names kept (" + scriptTag(code) + ")");

console.log("8. (review of 942e79edb, lows 5 and 9) top_ms without the dialog's time when the dialog lies in that script");
ok(dlg.top_ms === "2490", "an 800 ms confirm() in the longest script: top_ms 2,490 (" + dlg.top_ms + ")");
const two = frameTags([{ startTime: 0, duration: 4500, scripts: [{ startTime: 0, duration: 2350, pauseDuration: 0, sourceCharPosition: 111 }, { startTime: 2350, duration: 2100, sourceCharPosition: 222 }] }], [[40, 2340]]);
ok(two.top_ms === "2100" && two.pos === "222", "a dialog in one script and long work in another: the long work is the top script (" + JSON.stringify(two) + ")");

console.log("9. (review of 9cdb9ce10, low 7) a dialog in one script does not turn an outside wait in another into cause=script");
const mix = frameTags([{ startTime: 0, duration: 3000, scripts: [{ startTime: 0, duration: 1300, pauseDuration: 1200, sourceCharPosition: 11 }, { startTime: 1300, duration: 1600, pauseDuration: 0, sourceCharPosition: 22 }] }], [[1400, 2100]]);
ok(mix.cause === "pause" && mix.pause_ms === "1200" && mix.script_ms === "2200" && mix.top_ms === "1300" && mix.pos === "11", "a 1.2 s outside wait and a 0.7 s confirm(): pause 1,200, cause pause, top the waiting script (" + JSON.stringify(mix) + ")");
const far = frameTags([{ startTime: 0, duration: 2600, scripts: [{ startTime: 0, duration: 2500, pauseDuration: 0, sourceCharPosition: 33 }] }], [[5000, 7000]]);
ok(far.top_ms === "2500" && far.script_ms === "2500", "a dialog outside the frame changes nothing (" + JSON.stringify(far) + ")");

console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
