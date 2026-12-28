// node run_stale_guard.mjs - the once-only refresh of src/staleChunk.js is once per FEW MINUTES of a build in a tab, not
// once for the build's whole life in that tab. 28-Dec-2026 (Sentry FINCOM-APP-STAGING-1, the owner's Safari 26.6.2, Bank):
// the review build had been out since 27-Dec; one refresh earlier in that tab had used up the guard, so when the Bank
// screen's shared file (99-screen-parts) did not load, FinCom did not clear its copies and refresh: it showed "This page
// could not be loaded (Importing a module script failed.)". A refresh seconds after the last one is still never repeated
// (no loop). Made-up state only; no browser.
import { fileURLToPath } from "node:url";
import path from "node:path";
const HERE = path.dirname(fileURLToPath(import.meta.url));
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

const store = new Map(), reloads = [];
globalThis.sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = { addEventListener() {} };
globalThis.document = { querySelector: () => null, createElement: () => ({ setAttribute() {} }), body: { appendChild() {} } };
globalThis.location = { href: "https://example.invalid/review/", reload: () => reloads.push(1) };
globalThis.performance = { getEntriesByType: () => [] };
let now = Date.UTC(2026, 11, 28, 10, 0, 0);
Date.now = () => now;

const { staleReload } = await import(path.join(HERE, "..", "app", "src", "staleChunk.js"));
const err = () => new TypeError("Importing a module script failed.");

ok(staleReload(err(), true, "Bank-x.js") === true, "first failure of a screen's file: FinCom clears its copies and refreshes");
now += 3000;
ok(staleReload(err(), true, "Bank-x.js") === false, "the same failure 3 s after that refresh: no second refresh (never a loop)");
now += 60 * 60 * 1000;
ok(staleReload(err(), true, "Bank-x.js") === true, "a failure an hour later in the same tab and build: refreshes again (the 28-Dec Bank page)");
now += 1000;
ok(staleReload(err(), true, "Bank-x.js") === false, "and again not twice in a row");
store.set("fincom:stale-reload", "dev");   // the value older builds wrote (the build id alone)
ok(staleReload(err(), true, "Bank-x.js") === true, "a tab marked by an older FinCom (build id only): refreshes");

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
