// The Income Tax Department's notifications and circulars (www.incometaxindia.gov.in/notifications and /circulars).
// The page holds no list: its own script (/o/etds-circular-notification/assets/index-*.js, read 23-Dec-2026) draws it
// from one search call, which is made here the same way:
//   1. GET the page: its session cookie, its token (Liferay.authToken = '...') and the list's settings
//      (<etds-circular-notification structureid="36050" structurekey="NOTIFICATION_KEY" | "CIRCULAR_KEY">);
//   2. POST /o/search/v1.0/search?nestedFields=embedded&page=1&pageSize=N&restrictFields=embedded.actions,embedded.creator
//      with the session cookie, x-csrf-token and {attributes: {search.empty.search, the blueprint
//      CIRCULAR_NOTIFICATION_BP_ERC, search.experiences.structure_id, search.experiences.structure_key}}.
// Each answer item is a structured content; its fields (circularNotificationNumber, circularNotificationDate, summary,
// reportFile) are read wherever they sit among its contentFields. Plain module: no Deno calls.
import type { Item } from "./index.ts";

export const IT_SITE = "https://www.incometaxindia.gov.in";
export const IT_BLUEPRINT = "CIRCULAR_NOTIFICATION_BP_ERC";
export type ItConfig = { structureId: string, structureKey: string, authToken: string };

export const isItList = (url: string) => {
  try { const u = new URL(url); return u.hostname.replace(/^www\./, "") === "incometaxindia.gov.in" && /^\/(notifications|circulars)\/?$/.test(u.pathname); } catch { return false; }
};

export function itPageConfig(html: string): ItConfig | null {
  const el = String(html || "").match(/<etds-circular-notification\b[^>]*>/i), tok = String(html || "").match(/Liferay\.authToken\s*=\s*['"]([^'"]+)['"]/);
  if (!el || !tok) return null;
  const attr = (n: string) => (el[0].match(new RegExp("\\b" + n + "\\s*=\\s*\"([^\"]*)\"", "i")) || [])[1] || "";
  const structureId = attr("structureid"), structureKey = attr("structurekey");
  return structureId && structureKey ? { structureId, structureKey, authToken: tok[1] } : null;
}

export function itSearchRequest(c: ItConfig, pageSize = 50): { url: string, body: unknown } {
  const q = new URLSearchParams({ nestedFields: "embedded", page: "1", pageSize: String(pageSize), restrictFields: "embedded.actions,embedded.creator" });
  return { url: IT_SITE + "/o/search/v1.0/search?" + q.toString(),
    body: { attributes: { "search.empty.search": true, "search.experiences.blueprint.external.reference.code": IT_BLUEPRINT,
      "search.experiences.structure_id": c.structureId, "search.experiences.structure_key": c.structureKey } } };
}

// a field's value wherever it sits (contentFields, nestedContentFields)
function field(fields: unknown, name: string): any {
  if (!Array.isArray(fields)) return undefined;
  for (const f of fields as any[]) {
    if (f && f.name === name && f.contentFieldValue) return f.contentFieldValue;
    const inner = field(f && f.nestedContentFields, name);
    if (inner !== undefined) return inner;
  }
  return undefined;
}
const ISO = /^(\d{4}-\d{2}-\d{2})/;

export function parseItSearch(json: any): Item[] {
  if (!json || !Array.isArray(json.items)) throw new Error("the Income Tax search sent no items");
  const out: Item[] = [], seen = new Set<string>();
  for (const it of json.items) {
    const e = it && it.embedded, fields = e && e.contentFields;
    const file = field(fields, "reportFile")?.document?.contentUrl;
    if (!file) continue;   // nothing to read
    let url: string;
    try { url = new URL(String(file), IT_SITE).toString(); } catch { continue; }
    const no = String(field(fields, "circularNotificationNumber")?.data || "").replace(/\s+/g, " ").trim();
    const date = String(field(fields, "circularNotificationDate")?.data || "").match(ISO);
    const summary = String(field(fields, "summary")?.data || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const ref = (no || String(e.id || url)).slice(0, 300);
    if (seen.has(ref)) continue;
    seen.add(ref);
    const title = String(it.title || e.title || no).trim();
    out.push({ ref_no: ref, title: (summary && !title.includes(summary) ? title + " — " + summary : title).slice(0, 500), issued_on: date ? date[1] : null, url });
  }
  return out;
}
