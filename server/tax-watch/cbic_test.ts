// deno test server/tax-watch/cbic_test.ts (run by tests/run_tax_watch.py). CBIC's JSON listings (trimmed real answers of
// 23-Dec-2026, kept shuffled: CBIC sends them unsorted), the notification number tidied, the download address of a
// notification and of a circular, the base64 PDF decoded, and the pinned intermediate certificate.
import { CBIC_INTERMEDIATE_PEM, CBIC_INTERMEDIATE_SHA256, decodeDownload, downloadUrl, normNo, parseCbic, pemSha256, plainRef } from "./cbic.ts";

function assert(c: unknown, w: string): asserts c { if (!c) throw new Error(w); }
const eq = (a: unknown, b: unknown, w: string) => assert(JSON.stringify(a) === JSON.stringify(b), w + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));
const fx = (f: string) => JSON.parse(Deno.readTextFileSync(new URL("./fixtures/" + f, import.meta.url)));

Deno.test("CBIC notifications: sorted, numbers tidied, the id kept, the viewer link", () => {
  const items = parseCbic(fx("cbic-central-tax-rate.json"));
  eq(items.map((i) => i.ref_no), ["1/2017-Central Tax (Rate) [1001010]", "02/2020-Central Tax (Rate) [1000896]", "01/2023-Central Tax (Rate) [1009642]",
    "09/2026-Central Tax (Rate) [1010786]", "10/2026-Central Tax (Rate) [1010787]"], "oldest first, then CBIC's order");
  eq(items[4].issued_on, "2026-10-28", "the listed date");
  eq(items[4].url, "https://taxinformation.cbic.gov.in/view-pdf/1010787/ENG/Notifications", "the link kept for people");
  assert(items.every((i) => i.title.length > 5), "titles");
  eq(plainRef(items[4].ref_no), "10/2026-Central Tax (Rate)", "the number alone, for summaries");
});

Deno.test("CBIC circulars", () => {
  const items = parseCbic(fx("cbic-circulars.json"));
  eq(items.map((i) => i.ref_no), ["1/1/2017-GST [1003065]", "266/12/2026-GST [1003358]"], "circulars");
  // the site's viewer picks the download by its last part (view-pdf/:id/:type/:selectedTab, "Circulars" or "Notifications")
  eq(items[1].url, "https://taxinformation.cbic.gov.in/view-pdf/1003358/ENG/Circulars", "a circular's viewer link");
  eq(downloadUrl(items[1].url, "https://taxinformation.cbic.gov.in/api/cbic-notification-msts/fetchNotificationByCategory/1000001/Central%20Tax"),
    "https://taxinformation.cbic.gov.in/api/cbic-circular-msts/download/1003358/ENG", "a circular's download");
  eq(downloadUrl("https://taxinformation.cbic.gov.in/view-pdf/1010787/ENG/Notifications", "https://taxinformation.cbic.gov.in/api/cbic-notification-msts/fetchNotificationByCategory/1000001/Central%20Tax%20(Rate)"),
    "https://taxinformation.cbic.gov.in/api/cbic-notification-msts/download/1010787/ENG", "a notification's download");
  eq(normNo("06 /2021- Central Tax (Rate)"), "06/2021-Central Tax (Rate)", "spacing");
});

Deno.test("CBIC errors are clear", () => {
  let e = ""; try { parseCbic({ title: "Internal Server Error", status: 500 }); } catch (x) { e = (x as Error).message; }
  eq(e, "CBIC sent no list", "a problem body");
  const pdf = decodeDownload(new TextEncoder().encode(JSON.stringify({ fileName: "x.pdf", data: btoa("%PDF-1.7 made up") })));
  eq(new TextDecoder().decode(pdf), "%PDF-1.7 made up", "decoded");
  e = ""; try { decodeDownload(new TextEncoder().encode(JSON.stringify({ fileName: "x.pdf", data: btoa("<html>") }))); } catch (x) { e = (x as Error).message; }
  eq(e, "CBIC sent a file that is not a PDF", "not a PDF");
});

Deno.test("the kept intermediate matches its pin", async () => {
  eq(await pemSha256(CBIC_INTERMEDIATE_PEM), CBIC_INTERMEDIATE_SHA256, "pinned");
  assert(/Sectigo|MIIGTDCC/.test(CBIC_INTERMEDIATE_PEM), "the Sectigo OV R36 certificate");
});
