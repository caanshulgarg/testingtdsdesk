// deno test server/tax-watch/index_test.ts (run by tests/run_tax_watch.py). The tax law watcher with Supabase, the
// government pages and the Claude call all STUBBED (one fake fetch): the listing pages read into items, the gate that
// decides what may change by itself (both reads agree, the quoted sentence is in the document, the page is on a listed
// government host, the area is known, the value is a sane number, the date is near the issue date), the first run that
// only notes what is already listed, a failing source that does not stop the others, the 20-document bound and the
// 10 MB cap. Made-up data, except the saved GST Council page (public).
import { canon, citesCode, citesNumber, gate, handler, isOfficial, parseDate, parseListing, sane, summaryLine, type Change } from "./index.ts";
import { MPTAX_INTERMEDIATE_PEM } from "./pinned.ts";

function assert(c: unknown, w: string): asserts c { if (!c) throw new Error(w); }
const eq = (a: unknown, b: unknown, w: string) => assert(JSON.stringify(a) === JSON.stringify(b), w + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));
const here = (f: string) => new URL("./fixtures/" + f, import.meta.url);
const GC = Deno.readTextFileSync(here("gstcouncil-archive-press-release.html"));
const CBIC = Deno.readTextFileSync(here("cbic-style-listing.html"));
const DOC = Deno.readTextFileSync(here("notification-doc.html"));

Deno.test("dates in the shapes the listing pages use", () => {
  eq(parseDate("08-10-2026"), "2026-10-08", "dd-mm-yyyy");
  eq(parseDate("17.09.2025"), "2025-09-17", "dd.mm.yyyy");
  eq(parseDate("24th June, 2025"), "2025-06-24", "words");
  eq(parseDate("22 Sep 2025"), "2025-09-22", "short month");
  eq(parseDate("2025-09-22"), "2025-09-22", "iso");
  eq(parseDate("31-02-2025"), null, "no such day");
  eq(parseDate("2016"), null, "a year alone");
});

Deno.test("the GST Council's saved archive page", () => {
  const items = parseListing(GC, "https://gstcouncil.gov.in/archive-press-release");
  assert(items.length >= 5, "rows found: " + items.length);
  eq(items[0].issued_on, "2026-10-08", "first date");
  eq(items[0].url, "https://gstcouncil.gov.in/sites/default/files/2026-10/press_release.pdf", "first link");
  assert(/57th Meeting/.test(items[0].title), "first title: " + items[0].title);
  assert(!items.some((i) => /consti-amend-act|\/en\/|contact/i.test(i.url)), "no menu links: " + items.map((i) => i.url).join(" "));
  assert(items.every((i) => i.ref_no && i.issued_on), "every row has a ref and a date");
  eq(new Set(items.map((i) => i.ref_no)).size, items.length, "refs unique");
});

Deno.test("a notification table: numbers, dates and links", () => {
  const items = parseListing(CBIC, "https://cbic-gst.gov.in/list/notifications.html");
  eq(items.map((i) => i.ref_no), ["9/2025-Central Tax (Rate)", "15/2025-Central Tax (Rate)", "250/07/2025-GST"], "refs");
  eq(items.map((i) => i.issued_on), ["2025-09-17", "2025-09-17", "2025-06-24"], "dates");
  eq(items.map((i) => i.url), ["https://cbic-gst.gov.in/pdf/ct-rate-9-2025.pdf", "https://cbic-gst.gov.in/pdf/ct-rate-15-2025.pdf", "https://cbic-gst.gov.in/list/circ-250.pdf"], "links");
});

Deno.test("the e-filing portal's saved latest-news page", () => {
  const items = parseListing(Deno.readTextFileSync(here("incometax-latest-news.html")), "https://www.incometax.gov.in/iec/foportal/latest-news");
  const n167 = items.find((i) => i.ref_no === "167/2026");
  assert(n167, "Notification 167/2026 found among: " + items.slice(0, 8).map((i) => i.ref_no).join(" | "));
  eq(n167.issued_on, "2026-12-16", "its date (the row's own, not the one in its text)");
  eq(n167.url, "https://www.incometax.gov.in/iec/foportal/sites/default/files/2026-12/Notification-no-167-2026.pdf", "its link, without the trailing #");
  assert(items.every((i) => i.issued_on), "every item dated");
});

Deno.test("EPFO's circulars page (saved from Mumbai, trimmed)", () => {
  const items = parseListing(Deno.readTextFileSync(here("epfo-circulars.html")), "https://www.epfo.gov.in/circulars/");
  eq(items.length, 5, "the 5 circulars, no menu links");
  eq(items.map((i) => i.issued_on), ["2026-12-22", "2026-12-21", "2026-12-21", "2026-12-18", "2026-12-17"], "the listed date, not a date inside the title");
  assert(items[0].title.startsWith("Draft Seniority List of Joint Director (IS)"), "the heading is the title: " + items[0].title);
  assert(items.every((i) => !/view pdf/i.test(i.title)), "never the button's words");
  eq(items[0].url, "https://pmvbry-cdn.epfindia.gov.in/wp-content/uploads/2026/12/Circular-JDIS-Seniority.pdf", "the PDF");
  assert(items.every((i) => isOfficial(i.url)), "EPFO's file host is listed");
  eq(new Set(items.map((i) => i.ref_no)).size, 5, "refs unique");
});

Deno.test("only listed government hosts", () => {
  assert(isOfficial("https://cbic-gst.gov.in/pdf/x.pdf"), "cbic-gst");
  assert(isOfficial("https://www.incometaxindia.gov.in/a"), "www. of a listed host");
  assert(isOfficial("https://wm.incometaxindia.gov.in/w/tcs-rates") && !isOfficial("https://xx.incometaxindia.gov.in/a") && !isOfficial("https://wm.incometaxindia.gov.in.example.com/a"), "the department's wm. host exactly, no other subdomain");
  assert(!isOfficial("https://pib.gov.in/x"), "a government host that is not listed");
  assert(!isOfficial("https://cbic-gst.gov.in.evil.example/x"), "a look-alike");
  assert(!isOfficial("http://cbic-gst.gov.in/x"), "not https");
  assert(!isOfficial("https://taxguru.in/x"), "a private site");
});

Deno.test("the new number in the quoted sentence, however it is written", () => {
  assert(citesNumber("shall be levied at 5% on namkeens", 5, "gst", "rate_pct"), "5%");
  assert(citesNumber("at the rate of five per cent", 5, "gst", "rate_pct"), "five per cent");
  assert(citesNumber("at the rate of twenty-eight per cent", 28, "gst", "rate_pct"), "twenty-eight");
  assert(citesNumber("central tax at 2.5 per cent", 5, "gst", "rate_pct"), "GST: the central half");
  assert(citesNumber("shall be levied at 2.5 per cent Central Tax", 5, "gst", "rate_pct"), "2.5 per cent Central Tax backs 5%");
  assert(citesNumber("SGST at 9%", 18, "gst", "rate_pct"), "SGST half");
  assert(!citesNumber("6% IGST on the supply", 12, "gst", "rate_pct"), "6% IGST cannot back 12%");
  assert(!citesNumber("at the rate of 2.5 per cent", 5, "gst", "rate_pct"), "a half with no central or state tax named");
  assert(!citesNumber("vide Notification No. 5/2025 the rate shall apply", 5, "gst", "rate_pct"), "a notification number is not 5%");
  assert(!citesNumber("with effect from the 5th day of May, 2025", 5, "gst", "rate_pct"), "a date is not 5%");
  assert(!citesNumber("under section 194 of the Act, 50000 entries", 50000, "tds_tcs", "threshold_single_inr"), "a bare number");
  assert(citesNumber("the threshold of 50000 rupees", 50000, "tds_tcs", "threshold_single_inr"), "50000 rupees");
  assert(citesNumber("at 5 percent", 5, "tds_tcs", "rate_pct"), "percent");
  assert(!citesNumber("central tax at 2.5 per cent", 5, "tds_tcs", "rate_pct"), "the half only for GST");
  assert(citesNumber("exceeds ₹50,000 in a year", 50000, "tds_tcs", "threshold_single_inr"), "₹50,000");
  assert(citesNumber("exceeds Rs. 50000", 50000, "tds_tcs", "threshold_single_inr"), "50000");
  assert(citesNumber("exceeds fifty thousand rupees", 50000, "tds_tcs", "threshold_single_inr"), "fifty thousand");
  assert(citesNumber("exceeds rupees 50 lakh", 5000000, "tds_tcs", "threshold_aggregate_inr"), "50 lakh");
  assert(citesNumber("exceeds ₹1 crore", 10000000, "tds_tcs", "threshold_aggregate_inr"), "1 crore");
  assert(citesNumber("exceeds Rs. 1,00,00,000", 10000000, "tds_tcs", "threshold_aggregate_inr"), "Indian commas");
  assert(!citesNumber("at the rate of 12 per cent", 5, "gst", "rate_pct"), "another number");
  assert(!citesNumber("notification 15/2025 dated 5th", 1.5, "gst", "rate_pct"), "pieces of other numbers");
});

Deno.test("the code in the quoted sentence", () => {
  assert(citesCode("goods of heading 2106 (namkeens) at 5 per cent", { area: "gst", code: "2106" } as Change), "HSN");
  assert(citesCode("goods of tariff item 0101 21 00 at 5%", { area: "gst", code: "01012100" } as Change), "HSN printed with spaces");
  assert(citesCode("goods of tariff item 0101.21.00 at 5%", { area: "gst", code: "01012100" } as Change), "HSN printed with dots");
  assert(!citesCode("against S. No. 45, for 12% substitute 5%", { area: "gst", code: "2106" } as Change), "a serial number only");
  assert(!citesCode("heading 21069 at 5%", { area: "gst", code: "2106" } as Change), "a longer code is not this one");
  assert(citesCode("services of SAC 9967 under reverse charge", { area: "gst", code: "rcm:9967" } as Change), "reverse charge code");
  assert(citesCode("in section 194J, for 'thirty thousand rupees' substitute 'fifty thousand rupees'", { area: "tds_tcs", code: "194J" } as Change), "section");
  assert(!citesCode("in section 194JA, for 30000 rupees", { area: "tds_tcs", code: "194J" } as Change), "another section");
  assert(citesCode("under section 393(1) of the Act", { area: "tds_tcs", code: "393(1)" } as Change), "new-act section");
  assert(citesCode("Maharashtra professional tax at Rs 200", { area: "payroll", code: "pt:MH" } as Change), "the state for professional tax");
  assert(!citesCode("Karnataka professional tax at Rs 200", { area: "payroll", code: "pt:MH" } as Change), "another state");
});

Deno.test("sane values for each area", () => {
  assert(sane({ area: "gst", new_value: { rate_pct: 5 } } as unknown as Change) === "", "5% GST");
  assert(sane({ area: "gst", new_value: { rate_pct: 13 } } as unknown as Change) !== "", "13% is no GST slab");
  assert(sane({ area: "tds_tcs", new_value: { rate_pct: 2, threshold_single_inr: 30000 } } as unknown as Change) === "", "TDS 2%");
  assert(sane({ area: "tds_tcs", new_value: { rate_pct: 45 } } as unknown as Change) !== "", "TDS over 40%");
  assert(sane({ area: "tds_tcs", new_value: { threshold_single_inr: 0 } } as unknown as Change) !== "", "threshold 0");
  assert(sane({ area: "gst", new_value: { rate_pct: "5" } } as unknown as Change) !== "", "a number in words");
  assert(sane({ area: "gst", new_value: {} } as unknown as Change) !== "", "nothing known");
});

const T = canon({ rate_pct: 5 });
const passed = (g: Record<string, unknown>) => ["complete", "quote_in_doc", "code_in_quote", "number_in_quote", "official_host", "area_known", "sane", "date_ok"].every((k) => g[k] === true);
const A: Change = { area: "gst", code: "2106", item: "Namkeens", new_value: { rate_pct: 5 }, effective_from: "2025-09-22",
  citation: "goods of heading 2106 (namkeens) shall be levied at the rate of 5 per cent." };
const B: Change = { ...A, item: "Namkeen and bhujia", new_value: JSON.parse(T),
  citation: "This notification shall come into force on the 22nd day of September, 2025." };
const URL1 = "https://cbic-gst.gov.in/pdf/ct-rate-9-2025.pdf";
const ctx = { text: DOC.replace(/<[^>]+>/g, " "), url: URL1, issued_on: "2025-09-17", areas: new Set(["gst", "tds_tcs"]) };

Deno.test("the gate: agree, quoted, official, known, sane, near in time", () => {
  const ok = gate([A], [B], ctx);
  eq(ok.map((r) => r.status), ["proposed"], "all hold");
  const differ = gate([A], [{ ...B, new_value: { rate_pct: 18 } }], ctx);
  eq(differ.map((r) => r.status), ["needs_review"], "reads disagree on the value: ONE change, both readings");
  assert(/the two readings disagreed on the value \(5% vs 18%\)/.test(differ[0].reason), differ[0].reason);
  eq(differ[0].other?.new_value, { rate_pct: 18 }, "reading B kept with it");
  const onDate = gate([A], [{ ...B, effective_from: "2025-10-01" }], ctx);
  eq(onDate.map((r) => r.status), ["needs_review"], "reads disagree on the date: one change");
  assert(/disagreed on the start date \(2025-09-22 vs 2025-10-01\)/.test(onDate[0].reason), onDate[0].reason);
  const notQuoted = gate([{ ...A, citation: "shall be levied at the rate of 2.5 per cent on all namkeens" }], [B], ctx);
  eq(notQuoted.map((r) => r.status), ["needs_review"], "a quote not in the text");
  assert(/not found in the document/.test(notQuoted[0].reason), notQuoted[0].reason);
  const pib = gate([A], [B], { ...ctx, url: "https://pib.gov.in/PressReleasePage.aspx?PRID=1" });
  eq(pib.map((r) => r.status), ["needs_review"], "a host not listed");
  assert(/not on a listed government site/.test(pib[0].reason), pib[0].reason);
  eq(gate([{ ...A, area: "payroll" }], [{ ...B, area: "payroll" }], ctx).map((r) => r.status), ["needs_review"], "an area with no rules yet");
  eq(gate([{ ...A, new_value: { rate_pct: 13 } }], [{ ...B, new_value: { rate_pct: 13 } }], ctx).map((r) => r.status), ["needs_review"], "13% GST");
  eq(gate([{ ...A, effective_from: "2028-01-01" }], [{ ...B, effective_from: "2028-01-01" }], ctx).map((r) => r.status), ["needs_review"], "more than 2 years from the issue date");
  eq(gate([A], [B], { ...ctx, issued_on: null }).map((r) => r.status), ["needs_review"], "no issue date");
  eq(gate([], [], ctx), [], "no changes");
  eq(gate([A, A], [B], ctx).map((r) => r.status), ["proposed", "needs_review"], "a change only one read listed (twice in one)");
  eq(gate([{ ...A, effective_to: "2026-03-31" }], [B], ctx).map((r) => r.status), ["needs_review"], "reads disagree on the end date: one change");
  const noNum = gate([{ ...A, citation: "goods of heading 2106 (namkeens) shall be levied at the rate of 5 per cent." }], [{ ...B, citation: "This notification shall come into force on the 22nd day of September, 2025." }], { ...ctx, text: ctx.text });
  eq(noNum.map((r) => r.status), ["proposed"], "the number in one quote is enough");
  const lost = gate([{ ...A, citation: "This notification shall come into force on the 22nd day of September, 2025." }], [B], ctx);
  eq(lost.map((r) => r.status), ["needs_review"], "neither quote has the new number");
  assert(/does not state the new/.test(lost[0].reason), lost[0].reason);
  const serial = "In the said notification, in the Schedule, against S. No. 45, for the entry 12 per cent the entry 5 per cent shall be substituted.";
  const sctx = { ...ctx, text: ctx.text + " " + serial };
  const sn = gate([{ ...A, citation: serial }], [{ ...B, citation: serial }], sctx);
  eq(sn.map((r) => r.status), ["needs_review"], "an S. No.-only amendment");
  assert(sn[0].reason.includes("the notice changes a serial number; the code was not in the quoted sentence"), sn[0].reason);
  eq(gate([{ ...A, citation: serial, citations: [serial, A.citation] }], [{ ...B, citation: serial }], sctx).map((r) => r.status), ["proposed"],
    "a second quote naming the HSN with the new rate is enough");
  eq(gate([{ ...A, citation: "goods of heading 2106 (namkeens) shall be levied" }], [{ ...B, citation: "levied at the rate of 5 per cent." }], ctx).map((r) => r.status), ["needs_review"],
    "the code and the number in different quotes are not enough");
  // each reading's own evidence, kept as data (the owner may only ever choose a reading that passed every check)
  const ok18 = "goods of heading 2106 (namkeens) shall be levied at the rate of 18 per cent.";
  const both = gate([A], [{ ...B, new_value: { rate_pct: 18 }, citation: ok18 }], { ...ctx, text: ctx.text + " " + ok18 });
  eq(both.length, 1, "paired");
  const ga = both[0].change.gate!, gb = both[0].other!.gate!;
  eq(Object.keys(ga).sort(), ["area_known", "code_in_quote", "complete", "date_ok", "number_in_quote", "official_host", "quote_in_doc", "sane", "why"], "the gate's checks");
  assert(passed(ga) && passed(gb), "two valid readings that disagree: both pass on their own " + JSON.stringify([ga, gb]));
  const nq = gate([{ ...A, citation: "shall be levied at the rate of 2.5 per cent on all namkeens" }], [{ ...B, new_value: { rate_pct: 18 }, citation: ok18 }], { ...ctx, text: ctx.text + " " + ok18 });
  eq(nq.length, 1, "paired");
  assert(nq[0].change.gate!.quote_in_doc === false && !passed(nq[0].change.gate!) && passed(nq[0].other!.gate!), "reading A's quote is not in the notice; B's is");
  assert(/reading A: the quoted sentence was not found/.test(nq[0].reason), nq[0].reason);
  const off = gate([A], [{ ...B, effective_from: "2025-10-01" }], { ...ctx, url: "https://pib.gov.in/x" });
  assert(off[0].change.gate!.official_host === false && off[0].other!.gate!.official_host === false, "not an official site: neither passes");
  const ns = gate([{ ...A, new_value: { rate_pct: 13 } }], [B], ctx);
  assert(ns[0].change.gate!.sane === false, "13% GST is not sane");
  const lone = gate([A], [], ctx);
  assert(lone[0].reason === "only one read found this change" && passed(lone[0].change.gate!), "only one read: its own checks pass " + lone[0].reason);
  assert(gate([A], [B], ctx)[0].change.gate!.number_in_quote && !gate([A], [B], ctx)[0].other!.gate!.number_in_quote, "an agreeing pair keeps each reading's own checks");
  // whitespace in the quote does not matter
  eq(gate([{ ...A, citation: "goods   of heading 2106\n(namkeens) shall be levied at the rate of 5 per cent." }], [B], ctx).map((r) => r.status), ["proposed"], "spaces");
});

Deno.test("the plain-words line", () => {
  eq(summaryLine({ ...A, item: "Namkeens" }, { rate_pct: 12 }, "Notification 9/2025-Central Tax (Rate)"),
    "GST rate on Namkeens cut from 12% to 5% from 22 Sep 2025 (Notification 9/2025-Central Tax (Rate))", "a cut");
  eq(summaryLine({ ...A, area: "tds_tcs", code: "194J", item: "Fees for technical services", new_value: { threshold_single_inr: 50000 } }, { threshold_single_inr: 30000 }, "Finance Act 2025"),
    "TDS/TCS threshold on Fees for technical services (194J) raised from ₹30,000 to ₹50,000 from 22 Sep 2025 (Finance Act 2025)", "a threshold");
});

// ------------------------------------------------------------------ the whole run, everything stubbed
type Row = Record<string, any>;
const CBIC_LIST = "https://taxinformation.cbic.gov.in/api/cbic-notification-msts/fetchNotificationByCategory/1000001/Central%20Tax%20(Rate)";
const CLIENT = { made: "with CBIC's intermediate" };
function stand(opts: { firstRun?: boolean, items?: number, bigDoc?: boolean, readB?: Change[], flaky?: boolean,
  redirect?: string, hang?: boolean, foreignRow?: boolean, cbic?: "client" | "no-client", docDate?: [string | null, string | null],
  key?: "env" | "db" | "both" | "none", it?: boolean, probes?: boolean } = {}) {
  let listTries = 0;
  const S = "https://stand.test", calls: { url: string, method: string, body: any }[] = [];
  const db: Record<string, Row[]> = {
    tax_sources: [
      { id: 1, name: "Broken source", area: "gst", list_url: "https://esic.gov.in/broken", active: true, last_ok_at: "2026-01-01T00:00:00Z" },
      { id: 2, name: "CBIC rate notifications", area: "gst", list_url: "https://cbic-gst.gov.in/list/notifications.html", active: true, last_ok_at: opts.firstRun ? null : "2026-01-01T00:00:00Z" },
    ],
    tax_documents: [{ id: 1, source_id: 2, ref_no: "250/07/2025-GST", status: "read" }],
    ...(opts.it ? { tax_sources: [{ id: 7, name: "Income Tax Department: notifications", area: "income_tax", list_url: "https://www.incometaxindia.gov.in/notifications", active: true, last_ok_at: null }] } : {}),
    ...(opts.cbic ? { tax_sources: [{ id: 3, name: "CBIC GST: Central Tax (Rate) notifications", area: "gst", list_url: CBIC_LIST, active: true, last_ok_at: "2026-01-01T00:00:00Z" }] } : {}),
    tax_rates: [{ id: 1, area: "gst", code: "2106" }], tax_changes: [],
    ...(opts.probes ? { tax_sources: [
      { id: 21, name: "probe only: PT PDF", area: "payroll", list_url: "https://www.mahagst.gov.in/pt.pdf", active: false },
      { id: 22, name: "probe only: huge PDF", area: "payroll", list_url: "https://www.mahagst.gov.in/huge.pdf", active: false },
      { id: 23, name: "probe only: ITD TCS rates", area: "tds_tcs", list_url: "https://www.incometaxindia.gov.in/w/tcs-rates", active: false },
      { id: 24, name: "probe only: MP PT", area: "payroll", list_url: "https://mptax.mp.gov.in/mpvatweb/download/act/pdf/PTACTRules.pdf", active: false }] } : {}),
    platform_secrets: ["db", "both"].includes(opts.key || "") ? [{ name: "claude_api_key", value: "sk-from-db" }, { name: "groq_api_key", value: "gsk-other" }] : [],
  };
  let ids = 100, applied: number[] = [];
  const claude: any[] = [];
  let listing = CBIC;
  if (opts.items) {
    const rows = Array.from({ length: opts.items }, (_, i) => `<tr><td>Notification No. ${100 + i}/2025-Central Tax</td><td>01.10.2025</td><td><a href="/pdf/n${i}.pdf">x</a></td></tr>`).join("");
    listing = "<table>" + rows + "</table>";
  }
  if (opts.foreignRow) listing = listing.replace("</tbody>", '<tr><td>Notification No. 77/2025-Central Tax</td><td>01.10.2025</td><td><a href="https://taxguru.in/n77.pdf">copy</a></td></tr></tbody>');
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  const filt = (rows: Row[], q: URLSearchParams) => rows.filter((r) => [...q].every(([k, v]) => ["select", "order", "limit", "on_conflict"].includes(k) || (v.startsWith("eq.") ? String(r[k]) === v.slice(3) : v === "is.null" ? r[k] == null : true)));
  const fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = String(input), method = init.method || "GET";
    const body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ url, method, body });
    if (url.startsWith(S + "/rest/v1/rpc/")) {
      const fn = url.slice((S + "/rest/v1/rpc/").length);
      if (fn === "gst_cron_ok") return json(body.k === "cron-ok");
      if (fn === "tax_change_apply") { applied.push(body.p_id); const c = db.tax_changes.find((r) => r.id === body.p_id)!; c.status = "applied"; return json({ ok: true, old_value: { rate_pct: 12 } }); }
    }
    if (url.startsWith(S + "/rest/v1/")) {
      const u = new URL(url), t = u.pathname.split("/").pop()!, q = u.searchParams;
      if (method === "GET") { let r = filt(db[t], q); if (q.get("limit")) r = r.slice(0, Number(q.get("limit"))); return json(r); }
      if (method === "PATCH") { for (const r of filt(db[t], q)) Object.assign(r, body); return json([]); }
      if (method === "POST") {
        const out: Row[] = [];
        for (const b of Array.isArray(body) ? body : [body]) {
          if (t === "tax_documents" && db[t].some((r) => r.source_id === b.source_id && r.ref_no === b.ref_no)) continue;
          const r = { id: ++ids, ...b }; db[t].push(r); out.push(r);
        }
        return json(out, 201);
      }
    }
    if (url.startsWith("https://taxinformation.cbic.gov.in/")) {
      assert((init as any).client === CLIENT, "CBIC is fetched only with the client that holds its intermediate");
      if (url === CBIC_LIST) return new Response(Deno.readTextFileSync(here("cbic-central-tax-rate.json")), { headers: { "content-type": "application/json" } });
      const m = url.match(/\/api\/cbic-notification-msts\/download\/(\d+)\/ENG$/);
      if (m) return json({ fileName: "n" + m[1] + ".pdf", data: btoa("%PDF-1.7 made-up " + m[1]) });
      return json({ title: "Internal Server Error", status: 500, message: "error.http.500" }, 500);
    }
    if (url === "https://www.incometaxindia.gov.in/notifications")
      return new Response(Deno.readTextFileSync(here("it-notifications-page.html")), { headers: { "content-type": "text/html", "set-cookie": "JSESSIONID=sess1; Path=/; Secure; HttpOnly" } });
    if (url.startsWith("https://www.incometaxindia.gov.in/o/search/v1.0/search?")) {
      const h = new Headers(init.headers);
      itSearches.push({ method, cookie: h.get("cookie"), token: h.get("x-csrf-token"), body });
      return new Response(Deno.readTextFileSync(here("it-search-made-up.json")), { headers: { "content-type": "application/json" } });
    }
    if (url === "https://esic.gov.in/broken") throw new Error("connection reset");
    if (url === "https://www.mahagst.gov.in/pt.pdf") { const b = new Uint8Array(3 * 1024 * 1024); b.set([0x25, 0x50, 0x44, 0x46, 0xff, 0x00, 0xc3]); return new Response(b, { headers: { "content-type": "application/pdf" } }); }
    if (url === "https://www.mahagst.gov.in/huge.pdf") return new Response(new Uint8Array(6 * 1024 * 1024), { headers: { "content-type": "application/pdf" } });
    if (url === "https://www.incometaxindia.gov.in/w/tcs-rates") return new Response(null, { status: 302, headers: { location: "https://wm.incometaxindia.gov.in/w/tcs-rates" } });
    if (url === "https://wm.incometaxindia.gov.in/w/tcs-rates") return new Response("<p>TCS rates</p>", { headers: { "content-type": "text/html; charset=utf-8" } });
    if (url.startsWith("https://mptax.mp.gov.in/")) {
      assert((init as any).client === CLIENT, "mptax is fetched only with the client that holds its intermediate");
      return new Response("<p>MP PT</p>", { headers: { "content-type": "text/html" } });
    }
    if (url === "https://cbic-gst.gov.in/list/notifications.html" && ++listTries === 1 && opts.flaky) return new Response("busy", { status: 503 });
    if (url === "https://cbic-gst.gov.in/list/notifications.html") return new Response(listing, { headers: { "content-type": "text/html" } });
    if (url.startsWith("https://cbic-gst.gov.in/pdf/") && opts.redirect) {
      assert(init.redirect === "manual", "redirects are followed by hand");
      return new Response(null, { status: 302, headers: { location: opts.redirect } });
    }
    if (url === "https://egazette.gov.in/final/doc.pdf") return new Response(DOC, { headers: { "content-type": "text/html" } });
    if (url.startsWith("https://files.example.com/")) throw new Error("a foreign host was fetched");
    if (url.startsWith("https://cbic-gst.gov.in/pdf/")) {
      if (opts.bigDoc) return new Response(new Uint8Array(11 * 1024 * 1024), { headers: { "content-type": "application/pdf" } });
      return new Response(DOC, { headers: { "content-type": "text/html" } });
    }
    if (url === "https://api.anthropic.com/v1/messages") {
      claude.push({ headers: init.headers, body });
      if (opts.hang) return new Promise((_, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason)));
      const which = claude.length % 2 === 1 ? [A] : (opts.readB || [B]);
      const dd = opts.docDate ? { document_date: opts.docDate[claude.length % 2 === 1 ? 0 : 1] } : {};
      return json({ content: [{ type: "text", text: "```json\n" + JSON.stringify({ changes: which, ...dd }) + "\n```" }], usage: {} });
    }
    return new Response("not here", { status: 404 });
  };
  const env: Record<string, string> = { SUPABASE_URL: S, SUPABASE_SERVICE_ROLE_KEY: "service", TAX_WATCH_MODEL: "test-model",
    ...(["db", "none"].includes(opts.key || "") ? {} : { ANTHROPIC_API_KEY: "sk-test" }) };
  const slept: number[] = [], clientCerts: string[] = [];
  const itSearches: any[] = [];
  const run = handler({ env: (k) => env[k], fetch, pdfText: async () => opts.cbic ? DOC.replace(/<[^>]+>/g, " ") : "",
    httpClient: opts.cbic === "client" || opts.probes ? (certs: string[]) => { clientCerts.push(...certs); return CLIENT; } : undefined, sleep: async (ms) => { slept.push(ms); }, docMs: opts.hang ? 50 : undefined });
  const call = (key = "cron-ok", body = "{}") => run(new Request("https://fn.test/tax-watch", { method: "POST", headers: { "x-cron-key": key }, body }));
  return { db, calls, claude, applied: () => applied, call, slept, tries: () => listTries, clientCerts, itSearches };
}

Deno.test("the run: only the timer or the service key", async () => {
  const s = stand();
  eq((await s.call("wrong")).status, 401, "a wrong key");
  eq(s.claude.length, 0, "nothing read");
});

Deno.test("the Claude key: the platform's (platform_secrets, service role) first, else the env; none: nothing is read", async () => {
  const db = stand({ key: "both" });
  await db.call();
  eq(db.claude[0].headers["x-api-key"], "sk-from-db", "the platform's key wins");
  const q = db.calls.find((c) => c.url.includes("/rest/v1/platform_secrets"))!;
  assert(/name=eq\.claude_api_key/.test(q.url), "asked by name: " + q.url);
  const env = stand({ key: "env" });
  await env.call();
  eq(env.claude[0].headers["x-api-key"], "sk-test", "the env key when the platform has none");
  const none = stand({ key: "none" });
  const r = await none.call();
  const j = await r.json();
  eq([r.status, j.ok, j.error], [500, false, "no Claude key"], "the run fails");
  assert(!none.calls.some((c) => !c.url.includes("/rest/v1/")), "no page, document or Claude call");
  assert(!JSON.stringify(j).includes("sk-"), "the key is never in the answer");
});

Deno.test("probe: a stored source's own page as fetched from here, for writing its reader", async () => {
  const s = stand({ key: "none" });
  const r = await s.call("cron-ok", JSON.stringify({ probe: 2, url: "https://evil.example/x" }));
  const j = await r.json();
  eq([r.status, j.ok, j.status, j.url, j.content_type], [200, true, 200, "https://cbic-gst.gov.in/list/notifications.html", "text/html"], "the source's page");
  eq(j.body, CBIC, "the body");
  eq(j.truncated, false, "whole");
  assert(!s.calls.some((c) => c.url.includes("evil")), "a URL in the request is never fetched");
  assert(!s.calls.some((c) => c.url.includes("anthropic") || (c.method !== "GET" && c.url.includes("/rest/v1/") && !c.url.endsWith("/rpc/gst_cron_ok"))), "nothing read by Claude, nothing written");
  eq((await s.call("wrong", JSON.stringify({ probe: 2 }))).status, 401, "the timer's key only");
  const none = await s.call("cron-ok", JSON.stringify({ probe: 99 }));
  eq([none.status, (await none.json()).error], [404, "no such source"], "only stored sources");
  s.db.tax_sources[0].list_url = "https://esic.gov.in/missing";
  const miss = await (await s.call("cron-ok", JSON.stringify({ probe: 1 }))).json();
  eq([miss.ok, miss.status, miss.body], [true, 404, "not here"], "an error page is shown, not thrown");
});

Deno.test("probe: at most 1 MB of the page", async () => {
  const s = stand({ items: 12000 });
  const j = await (await s.call("cron-ok", JSON.stringify({ probe: 2 }))).json();
  eq([j.body.length <= 1024 * 1024, j.truncated], [true, true], "cut at 1 MB");
});

Deno.test("probe: a PDF comes back whole as base64 (body_b64), up to 5 MB; text stays text and at most 1 MB", async () => {
  const s = stand({ key: "none", probes: true });
  const pdf = await (await s.call("cron-ok", JSON.stringify({ probe: 21 }))).json();
  eq([pdf.ok, pdf.content_type, pdf.truncated, pdf.body], [true, "application/pdf", false, undefined], "binary: no text body");
  const b = Uint8Array.from(atob(pdf.body_b64), (c) => c.charCodeAt(0));
  eq([b.length, b[0], b[4], b[5], b[6]], [3 * 1024 * 1024, 0x25, 0xff, 0x00, 0xc3], "every byte as sent");
  const huge = await (await s.call("cron-ok", JSON.stringify({ probe: 22 }))).json();
  eq([atob(huge.body_b64).length, huge.truncated], [5 * 1024 * 1024, true], "cut at 5 MB");
  const it = await (await s.call("cron-ok", JSON.stringify({ probe: 23 }))).json();
  eq([it.ok, it.url, it.body, it.body_b64], [true, "https://wm.incometaxindia.gov.in/w/tcs-rates", "<p>TCS rates</p>", undefined], "the department's wm. host is followed; HTML as text");
  const mp = await (await s.call("cron-ok", JSON.stringify({ probe: 24 }))).json();
  eq([mp.ok, mp.body], [true, "<p>MP PT</p>"], "mptax through the client that holds its pinned intermediate");
  assert(s.clientCerts.some((c) => c === MPTAX_INTERMEDIATE_PEM), "the GeoTrust G5 intermediate given to the client");
});

Deno.test("Income Tax: the page's session and token, then the list's own search call", async () => {
  const s = stand({ it: true });
  await s.call();
  eq(s.db.tax_sources[0].last_status, "ok", s.db.tax_sources[0].last_error);
  eq(s.itSearches.length, 1, "one search");
  eq([s.itSearches[0].method, s.itSearches[0].cookie, s.itSearches[0].token], ["POST", "JSESSIONID=sess1", "madeUpTk"], "as the browser sends it");
  eq(s.itSearches[0].body.attributes["search.experiences.structure_key"], "NOTIFICATION_KEY", "the page's settings");
  const docs = s.db.tax_documents.filter((d) => d.source_id === 7);
  eq(docs.map((d) => [d.ref_no, d.status]), [["167/2026", "ignored"], ["165/2026", "ignored"]], "first run: noted; a host not listed dropped");
  const p = await (await s.call("cron-ok", JSON.stringify({ probe: 7, via: "reader" }))).json();
  eq([p.ok, p.status, p.url], [true, 200, "https://www.incometaxindia.gov.in/o/search/v1.0/search?nestedFields=embedded&page=1&pageSize=50&restrictFields=embedded.actions%2Cembedded.creator"], "probe through the reader");
  assert(p.body.includes("notification-167-2026.pdf"), "the search answer itself");
});

Deno.test("the first run of a source only notes what is listed", async () => {
  const s = stand({ firstRun: true });
  const r = await (await s.call()).json();
  assert(r.ok, JSON.stringify(r));
  const docs = s.db.tax_documents.filter((d) => d.source_id === 2 && d.id > 1);
  eq(docs.map((d) => d.status), ["ignored", "ignored"], "noted, not read");
  eq(s.claude.length, 0, "no reads");
  assert(s.db.tax_sources[1].last_ok_at, "the source is marked read");
});

Deno.test("a new notification: read twice, gated, applied; a broken source does not stop the run", async () => {
  const s = stand();
  const r = await (await s.call()).json();
  assert(r.ok, JSON.stringify(r));
  eq(s.claude.length, 4, "two documents, two reads each");
  const [a, b] = s.claude;
  eq(a.headers["x-api-key"], "sk-test", "key from ANTHROPIC_API_KEY");
  eq(a.headers["anthropic-version"], "2023-06-01", "version");
  eq(a.body.model, "test-model", "model from config");
  assert(a.body.system !== b.body.system, "two different prompts");
  assert(/^Site did not answer \(.*reset/.test(s.db.tax_sources[0].last_error), "the broken source says so: " + s.db.tax_sources[0].last_error);
  eq(s.db.tax_sources[0].last_status, "no_answer", "its status");
  eq(s.db.tax_sources[0].last_ok_at, "2026-01-01T00:00:00Z", "its last good read is kept");
  eq(s.db.tax_sources[1].last_status, "ok", "the other's status");
  assert(s.db.tax_sources[1].last_ok_at !== "2026-01-01T00:00:00Z", "the other source was read");
  eq(s.applied().length, 2, "one apply a document");
  const d9 = s.db.tax_documents.find((d) => d.ref_no === "9/2025-Central Tax (Rate)")!;
  eq(d9.status, "applied", "the document");
  assert(/^[0-9a-f]{64}$/.test(d9.file_sha256), "sha256 kept");
  eq(d9.summary_plain, "GST rate on Namkeens cut from 12% to 5% from 22 Sep 2025 (Notification 9/2025-Central Tax (Rate))", "the summary");
  const ch = s.db.tax_changes.find((c) => c.document_id === d9.id)!;
  eq([ch.area, ch.code, ch.agree], ["gst", "2106", true], "the change row");
  assert(ch.read_a && ch.read_b, "both reads kept");
  // nothing but the watcher's own tables is written
  const writes = s.calls.filter((c) => c.method !== "GET" && c.url.includes("/rest/v1/") && !c.url.includes("/rpc/"));
  assert(writes.every((c) => /\/rest\/v1\/tax_(sources|documents|changes)\b/.test(c.url)), "only the watcher's tables: " + writes.map((c) => c.url).join(" "));
});

Deno.test("a site that answers on the second try is read", async () => {
  const s = stand({ flaky: true });
  await s.call();
  eq(s.tries(), 2, "tried twice");
  eq(s.db.tax_sources[1].last_status, "ok", "read");
  assert(s.slept.length >= 1 && s.slept[0] === 2000, "waited before trying again: " + s.slept.join(","));
  eq(s.applied().length, 2, "its documents read");
});

Deno.test("a document that moves: followed by hand, only to listed government hosts, the final address kept", async () => {
  const s = stand({ redirect: "https://egazette.gov.in/final/doc.pdf" });
  await s.call();
  const d9 = s.db.tax_documents.find((d) => d.ref_no === "9/2025-Central Tax (Rate)")!;
  eq(d9.url, "https://egazette.gov.in/final/doc.pdf", "the final address stored");
  eq(d9.status, "applied", "read and applied");
  const away = stand({ redirect: "https://files.example.com/doc.pdf" });
  await away.call();
  const d = away.db.tax_documents.find((x) => x.ref_no === "9/2025-Central Tax (Rate)")!;
  eq(d.status, "failed", "moved to a site not listed");
  assert(/not a listed government site/.test(d.summary_plain), d.summary_plain);
  eq(away.claude.length, 0, "never read");
  const http = stand({ redirect: "http://egazette.gov.in/final/doc.pdf" });
  await http.call();
  eq(http.db.tax_documents.find((x) => x.ref_no === "9/2025-Central Tax (Rate)")!.status, "failed", "moved to plain http");
});

Deno.test("a listing link to a non-government site is never kept, fetched or read", async () => {
  const s = stand({ foreignRow: true });
  await s.call();
  assert(!s.db.tax_documents.some((d) => /taxguru/.test(d.url || "")), "not kept");
  assert(!s.calls.some((c) => /taxguru/.test(c.url)), "not fetched");
});

Deno.test("a document whose reading runs out of time: tried again once, then failed with the reason", async () => {
  const s = stand({ hang: true });
  await s.call();
  const d9 = () => s.db.tax_documents.find((d) => d.ref_no === "9/2025-Central Tax (Rate)")!;
  eq([d9().status, d9().attempts], ["new", 1], "first time: waits for the next run");
  await s.call();
  eq([d9().status, d9().attempts], ["failed", 2], "second time: failed");
  assert(/time/i.test(d9().summary_plain), d9().summary_plain);
});

Deno.test("CBIC: listed from its JSON, fetched with its intermediate, the PDF decoded, the link for people kept", async () => {
  const s = stand({ cbic: "client" });
  const r = await (await s.call()).json();
  assert(r.ok, JSON.stringify(r));
  eq(s.db.tax_sources[0].last_status, "ok", "read");
  assert(s.clientCerts.length === 1 && /BEGIN CERTIFICATE/.test(s.clientCerts[0]), "the client holds the intermediate");
  const docs = s.db.tax_documents.filter((d) => d.source_id === 3);
  eq(docs.length, 5, "every listed item kept");
  eq(docs[0].ref_no, "1/2017-Central Tax (Rate) [1001010]", "oldest first");
  const d10 = docs.find((d) => d.ref_no.startsWith("10/2026"))!;
  eq(d10.url, "https://taxinformation.cbic.gov.in/view-pdf/1010787/ENG/Notifications", "the viewer link stored");
  assert(s.calls.some((c) => c.url.endsWith("/api/cbic-notification-msts/download/1010787/ENG")), "downloaded through the API");
  assert(/^[0-9a-f]{64}$/.test(d10.file_sha256), "the PDF's sha256");
  const sent = s.claude.find((c) => JSON.stringify(c.body).includes(btoa("%PDF-1.7 made-up 1010787")));
  assert(sent, "the decoded PDF goes to the reads as a document");
  assert(/Notification 10\/2026-Central Tax \(Rate\)\)/.test(d10.summary_plain), "the summary names the number without the id: " + d10.summary_plain);
  assert(s.slept.filter((ms) => ms === 1000).length >= 4, "a pause between CBIC downloads");
});

Deno.test("CBIC: without a way to add its intermediate the source says so, and nothing is fetched", async () => {
  const s = stand({ cbic: "no-client" });
  await s.call();
  eq(s.db.tax_sources[0].last_status, "cert_problem", "status");
  assert(/^Certificate problem: .*createHttpClient/.test(s.db.tax_sources[0].last_error), s.db.tax_sources[0].last_error);
  assert(!s.calls.some((c) => c.url.includes("taxinformation.cbic.gov.in")), "never fetched without the intermediate");
});

Deno.test("the date printed in the document replaces the listed one when the reads give it", async () => {
  const s = stand({ cbic: "client", docDate: ["2026-10-27", "2026-10-27"] });
  await s.call();
  const d10 = s.db.tax_documents.find((d) => d.ref_no.startsWith("10/2026"))!;
  eq(d10.issued_on, "2026-10-27", "the PDF's date");
  const t = stand({ cbic: "client", docDate: ["2026-10-27", "2026-10-26"] });
  await t.call();
  eq(t.db.tax_documents.find((d) => d.ref_no.startsWith("10/2026"))!.issued_on, "2026-10-28", "reads disagree: the listed date stays");
  const u = stand({ cbic: "client", docDate: [null, null] });
  await u.call();
  eq(u.db.tax_documents.find((d) => d.ref_no.startsWith("10/2026"))!.issued_on, "2026-10-28", "no printed date: the listed date stays");
});

Deno.test("disagreeing reads wait for a person", async () => {
  const s = stand({ readB: [{ ...B, new_value: { rate_pct: 18 } }] });
  await s.call();
  eq(s.applied().length, 0, "nothing applied");
  const d9 = s.db.tax_documents.find((d) => d.ref_no === "9/2025-Central Tax (Rate)")!;
  eq(d9.status, "needs_review", "the document");
  assert(/needs review/.test(d9.summary_plain), d9.summary_plain);
  assert(s.db.tax_changes.every((c) => c.status === "needs_review" && c.reason), "every change has a reason");
  const docs = [...new Set(s.db.tax_changes.map((c) => c.document_id))];
  eq(s.db.tax_changes.length, docs.length, "the two readings of one code are ONE change a document");
  const c = s.db.tax_changes.find((x) => x.document_id === d9.id)!;
  assert(c.read_a?.gate && c.read_b?.gate && /disagreed on the value/.test(c.reason), "both readings with their checks: " + c.reason);
});

Deno.test("at most 20 documents a run; a document over 10 MB fails alone", async () => {
  const s = stand({ items: 25, bigDoc: true });
  const r = await (await s.call()).json();
  const done = s.db.tax_documents.filter((d) => d.id > 1 && d.status !== "new");
  eq(done.length, 20, "20 handled");
  eq(s.db.tax_documents.filter((d) => d.status === "new").length, 5, "5 wait for the next run");
  assert(done.every((d) => d.status === "failed" && /10 MB/.test(d.summary_plain)), "too big: " + done[0].summary_plain);
  eq(s.claude.length, 0, "never sent");
  assert(r.ok, "the run itself is fine");
});
