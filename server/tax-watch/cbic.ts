// CBIC's GST notifications and circulars, read through the JSON the taxinformation.cbic.gov.in pages use (no sign-in).
//   list:     /api/cbic-notification-msts/fetchNotificationByCategory/1000001/<category>  (one unsorted array a category)
//             /api/cbic-circular-msts/fetchAllCircularsByTaxId/1000001                     (every GST circular)
//   document: /api/cbic-<notification|circular>-msts/download/<id>/ENG -> {fileName, data: the PDF in base64}
//   link kept for people: https://taxinformation.cbic.gov.in/view-pdf/<id>/ENG/<Notifications|Circulars> (the site's viewer)
// The site leaves its intermediate certificate out (Sectigo Public Server Authentication CA OV R36), so strict clients
// cannot check it. The intermediate is kept here, pinned by its SHA-256, and given to an HTTP client for this host only;
// verification is never turned off. Plain module: no Deno calls (the edge function makes the client).
import type { Item } from "./index.ts";

export const CBIC_HOST = "taxinformation.cbic.gov.in";
export const CBIC_SITE = "https://" + CBIC_HOST;
// from http://crt.sectigo.com/SectigoPublicServerAuthenticationCAOVR36.crt (the site certificate's "CA Issuers"
// address), checked 23-Dec-2026; valid until 21-Mar-2036
export const CBIC_INTERMEDIATE_PEM = `-----BEGIN CERTIFICATE-----
MIIGTDCCBDSgAwIBAgIQLBo8dulD3d3/GRsxiQrtcTANBgkqhkiG9w0BAQwFADBf
MQswCQYDVQQGEwJHQjEYMBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYwNAYDVQQD
Ey1TZWN0aWdvIFB1YmxpYyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBSNDYw
HhcNMjEwMzIyMDAwMDAwWhcNMzYwMzIxMjM1OTU5WjBgMQswCQYDVQQGEwJHQjEY
MBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTcwNQYDVQQDEy5TZWN0aWdvIFB1Ymxp
YyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gQ0EgT1YgUjM2MIIBojANBgkqhkiG9w0B
AQEFAAOCAY8AMIIBigKCAYEApkMtJ3R06jo0fceI0M52B7K+TyMeGcv2BQ5AVc3j
lYt76TvHIu/nNe22W/RJXX9rWUD/2GE6GF5x0V4bsY7K3IeJ8E7+KzG/TGboySfD
u+F52jqQBbY62ofhYjMeiAbLI02+FqwHeM8uIrUtcX8b2RCxF358TB0NHVccAXZc
FYgZndZCeXxjuca7pJJ20LLUnXtgXcjAE1vY4WvbReW0W6mkeZyNGdmpTcFs5Y+s
yy6LtE5Zocji9J9NlNnReox2RWVyEXpA1ChZ4gqN+ZpVSIQ0HBorVFbBKyhdZyEX
gZgNSNtBRwxqwIzJePJhYd4ZUhO1vk+/uP3nwDk0p95q/j7naXNCSvESnrHPypaB
WRK066nKfPRPi9m9kIOhMdYfS8giFRTcdgL24Ycilj7ecAK9Trh0VbjwouJ4WH+x
bt47u68ZFCD/ac55I0DNHkCpaPruj6e9Rmr7K46wZDAYXuEAqB7tGG/jd6JAA+H2
O44CV98NRsU213f1kScIZntNAgMBAAGjggGBMIIBfTAfBgNVHSMEGDAWgBRWc1hk
lfmSGrASKgRieaFAFYghSTAdBgNVHQ4EFgQU42Z0u3BojSxdTg6mSo+bNyKcgpIw
DgYDVR0PAQH/BAQDAgGGMBIGA1UdEwEB/wQIMAYBAf8CAQAwHQYDVR0lBBYwFAYI
KwYBBQUHAwEGCCsGAQUFBwMCMBsGA1UdIAQUMBIwBgYEVR0gADAIBgZngQwBAgIw
VAYDVR0fBE0wSzBJoEegRYZDaHR0cDovL2NybC5zZWN0aWdvLmNvbS9TZWN0aWdv
UHVibGljU2VydmVyQXV0aGVudGljYXRpb25Sb290UjQ2LmNybDCBhAYIKwYBBQUH
AQEEeDB2ME8GCCsGAQUFBzAChkNodHRwOi8vY3J0LnNlY3RpZ28uY29tL1NlY3Rp
Z29QdWJsaWNTZXJ2ZXJBdXRoZW50aWNhdGlvblJvb3RSNDYucDdjMCMGCCsGAQUF
BzABhhdodHRwOi8vb2NzcC5zZWN0aWdvLmNvbTANBgkqhkiG9w0BAQwFAAOCAgEA
BZXWDHWC3cubb/e1I1kzi8lPFiK/ZUoH09ufmVOrc5ObYH/XKkWUexSPqRkwKFKr
7r8OuG+p7VNB8rifX6uopqKAgsvZtZsq7iAFw04To6vNcxeBt1Eush3cQ4b8nbQR
MQLChgEAqwhuXp9P48T4QEBSksYav7+aFjNySsLYlPzNqVM3RNwvBdvp6vgDtGwc
xlKQZVuuNVIaoYyls8swhxDeSHKpRdxRauTLZ+pl+wGvy0pnrLEJGSz9mOEmfbod
e/XopR2NGqaHJ6bIjyxPu6UtyQGI26En7UAEozACrHz06Nx2jTAY9E6NeB6XuobE
wLK025ZRmvglcURG1BrV24tGHHTgxCe8M3oGlpUSMTKQ2dkgljZVYt+gKdFtWELZ
MuRdi+X3XsrR8LFz+aLUiDRfQqhmw3RxjIyVKvvu9UPYY1nsvxYmFnUSeM+2q1z/
iPUry+xDY9MC6+IhleKT094VKdFVp7LXH42+wvU+17lRolQ2mK2N/nBLVBwaIhib
QXw4VYKwB86Bc6eS6iqsc94KEgD/U4VsjmgfhK+Xp4NM+VYzTTa3QeV3p8xOM0cw
q1p8oZFA+OBcz3FYWpDIe5j0NWKlw9hXsTyPY/HeZUV59akskSOSRSmDfe8wJDPX
58uB9/7lud0G3x0pxQAcffP0ayKavNwDTw4UfJ34cEw=
-----END CERTIFICATE-----`;
export const CBIC_INTERMEDIATE_SHA256 = "6542d176bed50f193c0ce297ae44ecd8a0a86bec2ede682769344059b4e78530";

// the SHA-256 of a PEM certificate's DER bytes, in lower-case hex
export async function pemSha256(pem: string): Promise<string> {
  const der = Uint8Array.from(atob(pem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", der)), (x) => x.toString(16).padStart(2, "0")).join("");
}

export const isCbic = (url: string) => { try { return new URL(url).hostname === CBIC_HOST; } catch { return false; } };
export const isCbicApi = (url: string) => { try { const u = new URL(url); return u.hostname === CBIC_HOST && u.pathname.startsWith("/api/"); } catch { return false; } };
// the site's viewer picks what to download by its last part (route view-pdf/:id/:type/:selectedTab in the site's
// main.js, read 23-Dec-2026): "Notifications" or "Circulars"
export const viewPdf = (id: number | string, tab: "Notifications" | "Circulars" = "Notifications") => CBIC_SITE + "/view-pdf/" + id + "/ENG/" + tab;
// "06 /2021- Central Tax (Rate)" -> "06/2021-Central Tax (Rate)"
export const normNo = (s: string) => String(s || "").replace(/\s*\/\s*/g, "/").replace(/\s*-\s*/g, "-").replace(/\s+/g, " ").trim();
// the id inside a stored view link (ref_no ends " [<id>]": the same number can be issued twice, so the id tells them apart)
const idOf = (viewUrl: string) => (String(viewUrl).match(/\/view-pdf\/(\d+)\//) || [])[1] || "";
export const plainRef = (ref: string) => String(ref || "").replace(/ \[\d+\]$/, "");

// the listing JSON -> items, oldest first (by date, then CBIC's own order)
export function parseCbic(json: unknown): Item[] {
  if (!Array.isArray(json)) throw new Error("CBIC sent no list");
  const rows = json.filter((x: any) => x && x.id && (x.notificationNo || x.circularNo)).map((x: any) => ({
    id: Number(x.id), no: normNo(x.notificationNo || x.circularNo), name: String(x.notificationName || x.circularName || "").replace(/\s+/g, " ").trim(),
    dt: String(x.notificationDt || x.circularDt || ""), order: Number(x.orderId || 0), tab: (x.circularNo ? "Circulars" : "Notifications") as "Circulars" | "Notifications" }));
  rows.sort((a, b) => a.dt.localeCompare(b.dt) || a.order - b.order || a.id - b.id);
  return rows.map((r) => ({ ref_no: (r.no + " [" + r.id + "]").slice(0, 300), title: r.name.slice(0, 500) || r.no,
    issued_on: /^\d{4}-\d{2}-\d{2}/.test(r.dt) ? r.dt.slice(0, 10) : null, url: viewPdf(r.id, r.tab) }));
}

// where a stored view link's PDF is downloaded from (a circular by its link's last part or the source's list)
export function downloadUrl(viewUrl: string, listUrl: string): string | null {
  const id = idOf(viewUrl);
  if (!id) return null;
  const circular = /\/Circulars$/.test(viewUrl) || /cbic-circular-msts/.test(listUrl);
  return CBIC_SITE + "/api/" + (circular ? "cbic-circular-msts" : "cbic-notification-msts") + "/download/" + id + "/ENG";
}

// the download JSON -> the PDF's bytes
export function decodeDownload(bytes: Uint8Array): Uint8Array {
  let j: any;
  try { j = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error("CBIC sent no PDF (not JSON)"); }
  if (!j || typeof j.data !== "string" || !j.data) throw new Error("CBIC sent no PDF");
  const pdf = Uint8Array.from(atob(j.data), (c) => c.charCodeAt(0));
  if (String.fromCharCode(...pdf.subarray(0, 4)) !== "%PDF") throw new Error("CBIC sent a file that is not a PDF");
  return pdf;
}
