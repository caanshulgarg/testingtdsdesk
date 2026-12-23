// deno test server/tax-watch/itindia_test.ts (run by tests/run_tax_watch.py). The Income Tax Department's lists: the page
// (trimmed from what the probe fetched from Mumbai) gives the list's settings and its session token; the list itself is
// a search call the page's own script makes (read from that script, /o/etds-circular-notification/assets/index-*.js).
// The answer here is made up in the shape of Liferay's search answer.
import { isItList, itPageConfig, itSearchRequest, parseItSearch } from "./itindia.ts";

function assert(c: unknown, w: string): asserts c { if (!c) throw new Error(w); }
const eq = (a: unknown, b: unknown, w: string) => assert(JSON.stringify(a) === JSON.stringify(b), w + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));
const fx = (f: string) => Deno.readTextFileSync(new URL("./fixtures/" + f, import.meta.url));

Deno.test("which pages are Income Tax lists", () => {
  assert(isItList("https://www.incometaxindia.gov.in/notifications"), "notifications");
  assert(isItList("https://www.incometaxindia.gov.in/circulars"), "circulars");
  assert(!isItList("https://www.incometaxindia.gov.in/hi/notifications"), "another page");
  assert(!isItList("https://incometaxindia.gov.in.example.com/notifications"), "a look-alike");
});

Deno.test("the page's list settings and token", () => {
  eq(itPageConfig(fx("it-notifications-page.html")), { structureId: "36050", structureKey: "NOTIFICATION_KEY", authToken: "madeUpTk" }, "settings");
  eq(itPageConfig("<html>nothing</html>"), null, "a page without the list");
});

Deno.test("the search call, as the page's script makes it", () => {
  const r = itSearchRequest({ structureId: "36050", structureKey: "CIRCULAR_KEY", authToken: "t" }, 50);
  eq(r.url, "https://www.incometaxindia.gov.in/o/search/v1.0/search?nestedFields=embedded&page=1&pageSize=50&restrictFields=embedded.actions%2Cembedded.creator", "address");
  eq(r.body, { attributes: { "search.empty.search": true, "search.experiences.blueprint.external.reference.code": "CIRCULAR_NOTIFICATION_BP_ERC",
    "search.experiences.structure_id": "36050", "search.experiences.structure_key": "CIRCULAR_KEY" } }, "body");
});

Deno.test("the answer -> items", () => {
  const items = parseItSearch(JSON.parse(fx("it-search-made-up.json")));
  eq(items.map((i) => i.ref_no), ["167/2026", "165/2026", "2/2020"], "numbers; an item with no file is left out");
  eq(items.map((i) => i.issued_on), ["2026-12-14", "2026-12-12", null], "dates");
  eq(items[0].url, "https://www.incometaxindia.gov.in/documents/20117/0/notification-167-2026.pdf/abc?t=1", "the file, made absolute");
  assert(items[0].title.includes("Twelfth Amendment"), "the summary in the title: " + items[0].title);
  eq(items[2].url, "https://taxguru.in/x.pdf", "kept here; the run drops hosts not listed");
  let e = ""; try { parseItSearch({ status: "FORBIDDEN" }); } catch (x) { e = (x as Error).message; }
  eq(e, "the Income Tax search sent no items", "a refusal is an error");
});
