// deno test server/security/functions/gateway/handler_test.ts (run by tests/run_gateway_server.py). The gateway with
// Supabase (a stub client: the user, two-step sign-in, members, keys, charge_for and refund_charge) and Anthropic and
// Google (one fake fetch) stubbed. Security review 27-Oct-2026, F6: the server decides the model, max_tokens and the
// input allowed; the caller's qty is ignored; the charge is the model's reserve, then the real usage times the model's
// price; the two-step check stays.
import { handler } from "./handler.ts";
import { buildClaude, costUsd, MAX_IMAGES, MAX_OUT, MAX_TEXT, MODELS, UNIT_USD, unitsFor } from "./policy.ts";

function assert(c: unknown, w: string): asserts c { if (!c) throw new Error(w); }
const eq = (a: unknown, b: unknown, w: string) => assert(JSON.stringify(a) === JSON.stringify(b), w + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));

const FIRM = "11111111-1111-4111-8111-111111111111", ME = "aaaaaaaa-0000-4000-8000-000000000001";
const PRICE = 10;   // rupees a unit, as price_of would say

function stand(o: { dup?: boolean, mfa?: boolean, usage?: any, claude?: (b: any) => Response, balance?: number, member?: any, firm?: any, ai?: (args: any) => any,
  env?: Record<string, string>, visionModule?: boolean | "broken", ocr?: (bytes: Uint8Array, headers: Headers, signal?: AbortSignal | null) => Response | Promise<Response> } = {}) {
  const charges: any[] = [], refunds: any[] = [], sent: any[] = [], asked: any[] = [], debits: any[] = [], keys = new Map<string, any>();
  let balance = o.balance ?? 1000;
  const client = (_url: string, key: string, opts?: any) => {
    const tok = String(opts?.global?.headers?.Authorization || "").replace(/^Bearer\s+/, "");
    return {
      auth: { getUser: async () => ({ data: { user: tok === "tok-me" ? { id: ME } : null } }) },
      rpc: async (fn: string, args: any) => {
        if (fn === "mfa_ok") return { data: o.mfa !== false };
        assert(key === "service-key", fn + " with the service role");
        // as migration 119's charge_for: one charge per (code, ref) key; a repeat answers the old result, debits nothing
        if (fn === "charge_for") {
          charges.push(args);
          const key = args.p_code + ":" + args.p_ref;
          if (String(args.p_ref || "").trim() && keys.has(key)) return { data: { ...keys.get(key), duplicate: true, balance } };
          const amount = PRICE * Number(args.p_qty);
          if (amount > balance) return { data: { ok: false, reason: "low_balance", needed: amount, balance } };
          balance -= amount; debits.push({ code: args.p_code, ref: args.p_ref, amount });
          const res = { ok: true, amount, balance };
          if (String(args.p_ref || "").trim()) keys.set(key, { ok: true, amount });
          return { data: o.dup ? { ok: true, amount, balance: balance += amount, duplicate: true } : res };
        }
        // as migration 315's refund_charge: only a real, unreversed charge with that code and ref is given back
        if (fn === "refund_charge") {
          refunds.push(args);
          const d = debits.find((x) => x.code === args.p_code && x.ref === args.p_ref && !x.reversed);
          if (!d) return { data: { ok: true, amount: 0, refunded: false } };
          d.reversed = true; balance += Number(args.p_amount); return { data: { ok: true } };
        }
        // the AI control centre's switch (migration 121): on, as today, unless the test says otherwise
        if (fn === "ai_allowed") { asked.push(args); return { data: o.ai ? o.ai(args) : { ok: true, reason: "on", model: null } }; }
        throw new Error("rpc " + fn);
      },
      from: (t: string) => {
        const f: Record<string, string> = {};
        const q = { select: () => q, eq: (k: string, v: string) => { f[k] = v; return q; }, maybeSingle: async () => {
          if (t === "members") return { data: f.user_id === ME ? (o.member ?? { firm_id: FIRM, role: "staff", active: true }) : null };
          if (t === "firms") return o.firm ? { data: f.id === FIRM ? o.firm : null } : { data: null, error: { message: "column firms.status does not exist" } };
          if (t === "firm_modules") return o.visionModule === "broken" ? { data: null, error: { message: "permission denied" } } : { data: f.firm_id === FIRM && f.code === "vision" && o.visionModule !== undefined ? { enabled: o.visionModule } : null };
          if (t === "platform_secrets") return { data: f.name === "claude_api_key" ? { value: "sk-test" } : f.name === "google_vision_key" ? { value: "gv-test" } : null };
          throw new Error("table " + t);
        } };
        return q;
      },
    };
  };
  const fake = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    // the Mumbai OCR server (server/ml-ocr): the page's bytes, not JSON
    if (url.startsWith("https://ocr.test/")) { sent.push({ url, bytes: init.body, headers: new Headers(init.headers) }); return o.ocr ? o.ocr(init.body as Uint8Array, new Headers(init.headers), init.signal) : new Response("{}", { status: 404 }); }
    const b = JSON.parse(String(init.body || "{}"));
    sent.push({ url, body: b });
    const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
    if (url.startsWith("https://api.anthropic.com/")) return o.claude ? o.claude(b) : json({ stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: o.usage ?? { input_tokens: 3000, output_tokens: 800 } });
    if (url.startsWith("https://vision.googleapis.com/")) return json({ responses: b.requests.map(() => ({})) });
    return json({ error: "not in the stand" }, 404);
  }) as typeof fetch;
  const h = handler({ env: (k) => ({ SUPABASE_URL: "https://stand.test", SUPABASE_SERVICE_ROLE_KEY: "service-key", SUPABASE_ANON_KEY: "anon-key", ...(o.env || {}) } as Record<string, string>)[k], fetch: fake, client });
  return { h, charges, refunds, sent, asked, debits, bal: () => balance };
}
const IMG = { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } };
const TEXT = { type: "text", text: "Read this bill. Reply with only the JSON object, no other text." };
const call = (h: (r: Request) => Promise<Response>, body: unknown, tok = "tok-me") =>
  h(new Request("http://x/", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json", Origin: "https://staging.fincom.live" }, body: JSON.stringify(body) }));
const claude = (payload: any, extra: any = {}) => ({ what: "claude", qty: 1, ref: "read", file: "INV-1.png", payload, ...extra });
const read = (model = "claude-sonnet-5", over: any = {}) => ({ model, max_tokens: 16000, messages: [{ role: "user", content: [IMG, TEXT] }], ...over });

Deno.test("the models: only the ones the app sends; anything else refused before any charge or call", async () => {
  for (const m of ["claude-opus-4-8", "claude-fable-5-1", "claude-haiku-4-5", "claude-sonnet-5-x", "", "gpt-4"]) {
    const s = stand();
    const r = await call(s.h, claude(read(m)));
    const j = await r.json();
    eq([r.status, j.kind], [400, "bad_model"], "model " + m + " refused");
    eq([s.charges.length, s.sent.length], [0, 0], "nothing charged or sent for " + m);
  }
  for (const m of ["claude-sonnet-5", "claude-opus-5", "claude-sonnet-4-6"]) {
    const s = stand();
    const r = await call(s.h, claude(read(m)));
    eq(r.status, 200, m + " allowed");
    eq(s.sent[0].body.model, m, m + " sent as asked");
  }
});

Deno.test("max_tokens is the server's; no system prompt, tools or other fields go through", async () => {
  const s = stand();
  const r = await call(s.h, claude(read("claude-sonnet-5", { max_tokens: 64000, system: "x".repeat(19000), tools: [{ name: "t" }], temperature: 1, metadata: { a: 1 } })));
  eq(r.status, 200, "answered");
  const b = s.sent[0].body;
  eq(b.max_tokens, MAX_OUT, "max_tokens capped at " + MAX_OUT);
  eq(Object.keys(b).sort(), ["max_tokens", "messages", "model"], "only model, max_tokens and messages are sent");
  eq(b.messages, [{ role: "user", content: [IMG, TEXT] }], "the message rebuilt from the image and text alone");
  // a small max_tokens is still the server's own
  const s2 = stand(); await call(s2.h, claude(read("claude-sonnet-5", { max_tokens: 10 })));
  eq(s2.sent[0].body.max_tokens, MAX_OUT, "max_tokens is not the caller's");
});

Deno.test("the input: images, their size, the text, the message shape", async () => {
  const bad: [string, any, number, string][] = [
    ["seven images", read("claude-sonnet-5", { messages: [{ role: "user", content: [...Array(MAX_IMAGES + 1).fill(IMG), TEXT] }] }), 413, "too_large"],
    ["an image over 5 MB", read("claude-sonnet-5", { messages: [{ role: "user", content: [{ ...IMG, source: { ...IMG.source, data: "A".repeat(5 * 1024 * 1024 + 1) } }, TEXT] }] }), 413, "too_large"],
    ["text over the limit", read("claude-sonnet-5", { messages: [{ role: "user", content: [{ type: "text", text: "a".repeat(MAX_TEXT + 1) }] }] }), 413, "too_large"],
    ["two messages", read("claude-sonnet-5", { messages: [{ role: "user", content: [TEXT] }, { role: "assistant", content: "x" }] }), 400, "other"],
    ["an assistant message", read("claude-sonnet-5", { messages: [{ role: "assistant", content: [TEXT] }] }), 400, "other"],
    ["a PDF document block", read("claude-sonnet-5", { messages: [{ role: "user", content: [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: "QQ==" } }, TEXT] }] }), 400, "other"],
    ["an image by URL", read("claude-sonnet-5", { messages: [{ role: "user", content: [{ type: "image", source: { type: "url", url: "https://e.test/a.png" } }, TEXT] }] }), 400, "other"],
    ["a tool_result block", read("claude-sonnet-5", { messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "x", content: "y" }, TEXT] }] }), 400, "other"],
    ["images with no text", read("claude-sonnet-5", { messages: [{ role: "user", content: [IMG] }] }), 400, "other"],
  ];
  for (const [w, p, st, kind] of bad) {
    const s = stand();
    const r = await call(s.h, claude(p));
    const j = await r.json();
    eq([r.status, j.kind], [st, kind], w);
    eq([s.charges.length, s.sent.length], [0, 0], w + ": nothing charged or sent");
  }
  // what the app sends at most: six images and its longest prompt
  const s = stand();
  const r = await call(s.h, claude(read("claude-opus-5", { messages: [{ role: "user", content: [...Array(MAX_IMAGES).fill(IMG), { type: "text", text: "a".repeat(45_000) }] }] })));
  eq(r.status, 200, "six images and a 45,000-character prompt go through");
  // a plain-string text-only prompt is taken as one text block
  const s2 = stand();
  eq((await call(s2.h, claude(read("claude-sonnet-5", { messages: [{ role: "user", content: "Ledgers: ..." }] })))).status, 200, "a string prompt");
  eq(s2.sent[0].body.messages[0].content, [{ type: "text", text: "Ledgers: ..." }], "as one text block");
});

Deno.test("the charge matches the model and the real usage; the caller's qty is ignored", async () => {
  // a normal Sonnet 5 read: one unit (the reserve), nothing more; qty 20 from the caller is not used
  let s = stand({ usage: { input_tokens: 6000, output_tokens: 1200 } });
  let r = await call(s.h, claude(read("claude-sonnet-5"), { qty: 20 }));
  let j = await r.json();
  eq(s.charges.map((c) => [c.p_code, c.p_qty]), [["claude", 1]], "Sonnet 5: one unit, qty 20 ignored");
  eq([j.charged, j.units], [PRICE, 1], "charged one unit");
  // Opus: its reserve (2) before the call
  s = stand({ usage: { input_tokens: 6000, output_tokens: 1200 } });
  r = await call(s.h, claude(read("claude-opus-5"), { qty: 1 }));
  j = await r.json();
  eq(s.charges.map((c) => c.p_qty), [2], "Opus: two units before the call");
  eq(j.charged, 2 * PRICE, "priced as Opus");
  // a large Opus read: the real usage decides (30,000 in, 8,000 out = 0.15 + 0.20 = $0.35 = 7 units: 2 + 5 more)
  s = stand({ usage: { input_tokens: 30_000, output_tokens: 8000 } });
  r = await call(s.h, claude(read("claude-opus-5")));
  j = await r.json();
  eq(s.charges.map((c) => c.p_qty), [2, 5], "reserve 2, then 5 more from the usage");
  eq(s.charges.map((c) => c.p_code), ["claude", "claude"], "the same code and call shape");
  assert(/^usage claude-opus-5 in 30000 out 8000/.test(s.charges[1].p_note), "the usage named in the note: " + s.charges[1].p_note);
  eq([j.charged, j.units], [7 * PRICE, 7], "7 units in all");
  // the same tokens on Sonnet 5 cost less (0.06 + 0.08 = $0.14 = 3 units)
  s = stand({ usage: { input_tokens: 30_000, output_tokens: 8000 } });
  j = await (await call(s.h, claude(read("claude-sonnet-5")))).json();
  eq(s.charges.map((c) => c.p_qty), [1, 2], "Sonnet 5: reserve 1, then 2 more");
  eq(j.units, 3, "3 units");
  // the read is answered when the usage charge falls short; the reserve stays charged
  s = stand({ usage: { input_tokens: 30_000, output_tokens: 8000 }, balance: 25 });
  r = await call(s.h, claude(read("claude-opus-5")));
  j = await r.json();
  eq([r.status, j.charged], [200, 2 * PRICE], "the read kept, the reserve charged");
  // the price table
  eq(unitsFor("claude-sonnet-5", null), 1, "no usage: the reserve");
  eq(unitsFor("claude-opus-5", { input_tokens: 1, output_tokens: 1 }), 2, "Opus never less than two units");
  assert(Math.abs(costUsd("claude-opus-5", { input_tokens: 1_000_000 }) - 5) < 1e-9 && Math.abs(costUsd("claude-sonnet-5", { output_tokens: 1_000_000 }) - 10) < 1e-9, "the per-token prices");
  assert(MODELS["claude-opus-5"].inUsd > MODELS["claude-sonnet-5"].inUsd && UNIT_USD > 0, "Opus dearer than Sonnet");
  eq(unitsFor("claude-opus-5", { input_tokens: 1e9, output_tokens: 1e9 }), 40, "at most 40 units a call");
});

Deno.test("a failed or declined read is refunded in full", async () => {
  const s = stand({ claude: () => new Response(JSON.stringify({ error: { type: "overloaded_error", message: "Overloaded" } }), { status: 529 }) });
  const r = await call(s.h, claude(read("claude-opus-5")));
  eq(r.status, 529, "the provider's status");
  eq(s.refunds.map((x) => x.p_amount), [2 * PRICE], "the Opus reserve refunded");
  eq(s.bal(), 1000, "the balance as before");
});

Deno.test("Vision: one unit per page sent, whatever qty says", async () => {
  const s = stand();
  const reqs = Array(3).fill({ image: { content: "QUJD" }, features: [{ type: "DOCUMENT_TEXT_DETECTION" }] });
  const r = await call(s.h, { what: "vision", qty: 1, ref: "ocr", payload: { requests: reqs } });
  eq(r.status, 200, "answered");
  eq(s.charges.map((c) => [c.p_code, c.p_qty]), [["vision", 3]], "three pages, three units");
});

Deno.test("who: the two-step sign-in and membership checks stay", async () => {
  let s = stand({ mfa: false });
  let r = await call(s.h, claude(read()));
  eq([r.status, (await r.json()).reason], [403, "mfa"], "no two-step sign-in");
  s = stand();
  eq((await call(s.h, claude(read()), "tok-bad")).status, 401, "a bad token");
  s = stand({ member: { firm_id: FIRM, role: "staff", active: false } });
  eq((await call(s.h, claude(read()))).status, 403, "an inactive member");
  eq(s.charges.length + s.sent.length, 0, "nothing charged or sent");
});

Deno.test("policy: buildClaude rejects what it does not know", () => {
  eq(buildClaude({ model: "claude-sonnet-5", messages: [] }).ok, false, "no message");
  eq(buildClaude(null).ok, false, "no payload");
  const b = buildClaude({ model: "claude-sonnet-5", messages: [{ role: "user", content: [TEXT] }] });
  assert(b.ok && b.payload.max_tokens === MAX_OUT, "a text read is built");
});

Deno.test("console phase 1b: a paused firm reads nothing and is charged nothing; an active one as before", async () => {
  const s = stand({ firm: { status: "suspended", status_reason: "unpaid since September" } });
  const r = await call(s.h, claude(read()));
  const j = await r.json();
  eq([r.status, j.reason], [403, "firm_paused"], "paused: refused");
  assert(/paused: unpaid since September\. You can still view your work\. Contact FinCom\./.test(j.error), j.error);
  eq([s.charges.length, s.sent.length], [0, 0], "nothing charged or sent");
  const a = stand({ firm: { status: "active" } });
  eq((await call(a.h, claude(read()))).status, 200, "active: read");
  const b = stand();
  eq((await call(b.h, claude(read()))).status, 200, "before migration 118 (no status column): read as before");
});

Deno.test("AI control centre: a feature switched off by FinCom is refused in plain words, before any charge or call", async () => {
  const off = (a: any) => ({ ok: false, reason: "feature_off", feature: a.p_feature, message: a.p_feature === "bill_read" ? "AI for Bill reading is switched off by FinCom." : "AI for Page OCR is switched off by FinCom." });
  const s = stand({ ai: off });
  const r = await call(s.h, claude(read()));
  const j = await r.json();
  eq([r.status, j.ok, j.kind, j.error, j.reason], [403, false, "ai_off", "AI for Bill reading is switched off by FinCom.", "feature_off"], "bill reading refused");
  eq([s.charges.length, s.sent.length], [0, 0], "nothing charged or sent");
  eq(s.asked[0], { p_firm: FIRM, p_feature: "bill_read" }, "asked for the firm and bill_read");
  const v = await call(s.h, { what: "vision", qty: 1, ref: "ocr", payload: { requests: [{}] } });
  const vj = await v.json();
  eq([v.status, vj.kind, vj.error], [403, "ai_off", "AI for Page OCR is switched off by FinCom."], "OCR refused");
  eq([s.charges.length, s.sent.length], [0, 0], "still nothing charged or sent");
  // a used-up allowance whose rule is stop: 429; the settings unreadable: refused, not skipped
  const a = stand({ ai: () => ({ ok: false, reason: "allowance", message: "Your firm's AI allowance for this month (₹500.00) is used up. AI starts again on the 1st." }) });
  const ar = await call(a.h, claude(read()));
  eq([ar.status, (await ar.json()).kind, a.sent.length], [429, "ai_off", 0], "allowance used up: 429");
  const u = stand({ ai: () => { throw new Error("connection reset"); } });
  const ur = await call(u.h, claude(read()));
  eq([ur.status, (await ur.json()).kind, u.sent.length], [503, "ai_off", 0], "settings unreadable: 503, nothing sent");
  // before migration 121 (no ai_allowed): allowed as before
  const m = stand({ ai: () => { throw Object.assign(new Error("Could not find the function public.ai_allowed"), { code: "PGRST202" }); } });
  eq((await call(m.h, claude(read()))).status, 200, "no policy yet: read as before");
  // a model set in the console replaces the app's; the answer is kept 15 s (asked once for two reads)
  const c = stand({ ai: () => ({ ok: true, reason: "on", model: "claude-opus-5" }) });
  await call(c.h, claude(read("claude-sonnet-5"))); await call(c.h, claude(read("claude-sonnet-5")));
  eq([c.sent[0].body.model, c.sent[1].body.model, c.asked.length], ["claude-opus-5", "claude-opus-5", 1], "console model used, asked once");
});

// ---- Mumbai OCR first (server/ml-ocr, FINCOM_OCR_URL + FINCOM_OCR_KEY), Google Vision as before on anything else ----
const LIVE = { status: "active", active: true };   // a firm charge_for would serve
const OCR_ENV = { FINCOM_OCR_URL: "https://ocr.test/ocr", FINCOM_OCR_KEY: "k".repeat(64) };
const PNG = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3));
const JPG = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3));
const page = (content = JPG) => ({ image: { content }, features: [{ type: "DOCUMENT_TEXT_DETECTION" }], imageContext: { languageHints: ["en", "hi"] } });
const vision = (n = 1, content = JPG) => ({ what: "vision", qty: 1, ref: "ocr", payload: { requests: Array(n).fill(0).map(() => page(content)) } });
const READ = { ok: true, why: "", lines: 2, secs: 1.2, text: "Invoice No 4821\nTotal 7,350.00",
  words: [{ s: "Invoice", x: 10, y: 20, w: 90, h: 30, conf: 99 }, { s: "4821", x: 150, y: 20, w: 60, h: 30, conf: 97 }] };
const ans = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });

Deno.test("Mumbai OCR: read there, answered in Google's shape, the firm not charged, Google never called", async () => {
  const s = stand({ env: OCR_ENV, firm: LIVE, ocr: () => ans(READ) });
  const r = await call(s.h, vision());
  const j = await r.json();
  eq([r.status, j.ok, j.via, j.charged], [200, true, "mumbai", 0], "answered from Mumbai, nothing charged");
  eq([s.charges.length, s.sent.map((x) => x.url)], [0, ["https://ocr.test/ocr/ocr"]], "no charge, only Mumbai asked");
  eq([s.sent[0].headers.get("X-Ocr-Key"), s.sent[0].headers.get("Content-Type")], [OCR_ENV.FINCOM_OCR_KEY, "image/jpeg"], "the key and the image's real type");
  eq(Array.from(s.sent[0].bytes as Uint8Array).slice(0, 3), [0xff, 0xd8, 0xff], "the page's bytes, decoded");
  const full = j.data.responses[0].fullTextAnnotation;
  eq(full.text, READ.text, "the text, as the bill reader (googleOcr) takes it");
  // as the statement reader (googleWords) walks it: pages > blocks > paragraphs > words, symbols joined, vertices, confidence
  const words = full.pages.flatMap((p: any) => p.blocks.flatMap((b: any) => b.paragraphs.flatMap((pa: any) => pa.words)));
  eq(words.map((w: any) => [w.symbols.map((x: any) => x.text).join(""), w.boundingBox.vertices, w.confidence]), [
    ["Invoice", [{ x: 10, y: 20 }, { x: 100, y: 20 }, { x: 100, y: 50 }, { x: 10, y: 50 }], 0.99],
    ["4821", [{ x: 150, y: 20 }, { x: 210, y: 20 }, { x: 210, y: 50 }, { x: 150, y: 50 }], 0.97]], "the words and their boxes");
  // a PNG goes as a PNG; several pages, one call each
  const p = stand({ env: OCR_ENV, firm: LIVE, ocr: () => ans(READ) });
  const pr = await call(p.h, vision(2, PNG));
  eq([pr.status, p.sent.length, p.sent[0].headers.get("Content-Type"), (await pr.json()).data.responses.length], [200, 2, "image/png", 2], "two PNG pages");
});

Deno.test("Mumbai OCR: every failure falls back to Google Vision exactly as today (charged, Google's answer)", async () => {
  const cases: [string, Record<string, string>, ((b: Uint8Array, h: Headers, sig?: AbortSignal | null) => Response | Promise<Response>) | undefined, any?][] = [
    ["secrets unset", {}, () => ans(READ)],
    ["only the URL set", { FINCOM_OCR_URL: OCR_ENV.FINCOM_OCR_URL }, () => ans(READ)],
    ["only the key set", { FINCOM_OCR_KEY: OCR_ENV.FINCOM_OCR_KEY }, () => ans(READ)],
    ["not https", { ...OCR_ENV, FINCOM_OCR_URL: "http://ocr.test/ocr" }, () => ans(READ)],
    ["busy (503)", OCR_ENV, () => ans({ ok: false, error: "busy" }, 503)],
    ["key wrong (401)", OCR_ENV, () => ans({ ok: false, error: "key wrong" }, 401)],
    ["ok=false: no text found", OCR_ENV, () => ans({ ...READ, ok: false, why: "no text found", words: [] })],
    ["ok=false: unsure", OCR_ENV, () => ans({ ...READ, ok: false, why: "unsure (mean confidence 41)" })],
    ["not JSON (a proxy page)", OCR_ENV, () => new Response("<html>502</html>", { status: 200 })],
    ["words missing", OCR_ENV, () => ans({ ok: true, text: "x" })],
    ["not reached", OCR_ENV, () => { throw new TypeError("connection refused"); }],
    ["a page that is not png/jpeg/webp", OCR_ENV, () => ans(READ), vision(1, btoa("GIF89a..."))],
    ["a page that is not base64", OCR_ENV, () => ans(READ), vision(1, "%%%not base64%%%")],
    ["the second of two pages fails", OCR_ENV, (() => { let n = 0; return () => ++n === 1 ? ans(READ) : ans({ ok: false, error: "busy" }, 503); })(), vision(2)],
  ];
  for (const [w, env, ocr, body] of cases) {
    const s = stand({ env, ocr, firm: LIVE });
    const r = await call(s.h, body || vision());
    const j = await r.json();
    const n = (body || vision()).payload.requests.length;
    eq([r.status, j.ok, j.via ?? null, j.charged], [200, true, null, PRICE * n], w + ": answered by Google and charged as today");
    eq(s.charges.map((c) => [c.p_code, c.p_qty]), [["vision", n]], w + ": one charge for Google's pages");
    const g = s.sent.filter((x) => x.url.startsWith("https://vision.googleapis.com/"));
    eq([g.length, g[0].body.requests.length], [1, n], w + ": every page to Google");
    eq(g[0].body.requests[0].image.content, (body || vision()).payload.requests[0].image.content, w + ": the same page as the app sent");
  }
});

Deno.test("Mumbai OCR: a slow server is given up after the time limit, and Google reads the page", async () => {
  let aborted = false;
  const s = stand({ env: OCR_ENV, firm: LIVE, ocr: (_b, _h, signal) => new Promise((_ok, no) => signal?.addEventListener("abort", () => { aborted = true; no(signal.reason); })) });
  const t0 = Date.now();
  const origTimeout = AbortSignal.timeout;
  (AbortSignal as any).timeout = (_ms: number) => origTimeout.call(AbortSignal, 50);   // 20 s in life; 50 ms here
  try {
    const r = await call(s.h, vision());
    eq([r.status, (await r.json()).charged, aborted], [200, PRICE, true], "timed out, then Google, charged");
  } finally { (AbortSignal as any).timeout = origTimeout; }
  assert(Date.now() - t0 < 5000, "did not wait for the slow server");
});

Deno.test("Mumbai OCR: a switched-off feature and an empty request are still refused before Mumbai is asked", async () => {
  const s = stand({ env: OCR_ENV, firm: LIVE, ocr: () => ans(READ), ai: () => ({ ok: false, reason: "feature_off", message: "AI for Page OCR is switched off by FinCom." }) });
  const r = await call(s.h, vision());
  eq([r.status, (await r.json()).kind, s.sent.length], [403, "ai_off", 0], "switched off: nothing sent to Mumbai either");
  const b = stand({ env: OCR_ENV, firm: LIVE, ocr: () => ans(READ) });
  const br = await call(b.h, { what: "vision", qty: 1, ref: "ocr", payload: { requests: [] } });
  eq([br.status, b.sent.length], [400, 0], "no pages: bad request, nothing sent");
  // the firm's Vision module switched off (charge_for then refuses, as today): Mumbai is not a way round it
  for (const vm of [false, "broken"] as const) {
    const m = stand({ env: OCR_ENV, firm: LIVE, ocr: () => ans(READ), visionModule: vm });
    await call(m.h, vision());
    eq(m.sent.filter((x) => x.url.startsWith("https://ocr.test/")).length, 0, "module " + vm + ": Mumbai not asked");
  }
  const on = stand({ env: OCR_ENV, firm: LIVE, ocr: () => ans(READ), visionModule: true });
  eq((await (await call(on.h, vision())).json()).via, "mumbai", "module on: Mumbai");
});

Deno.test("Mumbai OCR: not asked when the app asks for Google itself, for a firm charge_for would refuse, or for other Vision features", async () => {
  const mumbaiAsked = (x: any) => x.sent.filter((y: any) => y.url.startsWith("https://ocr.test/")).length;
  // "Read again with Google OCR", the statement's Google reading, Settings' Google test, and the retry after a Mumbai
  // reading the app's checks refused: engine "google" goes to Google, charged as before
  const g = stand({ env: OCR_ENV, firm: LIVE, ocr: () => ans(READ) });
  const gr = await call(g.h, { ...vision(), engine: "google" });
  const gj = await gr.json();
  eq([gr.status, gj.via ?? null, gj.charged, mumbaiAsked(g)], [200, null, PRICE, 0], "engine google: Google only, charged");
  // firms.active false (charge_for: firm_off), or the firm unreadable: Google's path, which refuses or reads as before
  for (const [w, firm] of [["inactive firm", { status: "active", active: false }], ["firm unreadable", undefined]] as const) {
    const s = stand({ env: OCR_ENV, firm: firm as any, ocr: () => ans(READ) });
    await call(s.h, vision());
    eq(mumbaiAsked(s), 0, w + ": Mumbai not asked");
  }
  // only plain page reading (DOCUMENT_TEXT_DETECTION) is Mumbai's; any other feature goes to Google as asked
  for (const features of [[{ type: "TEXT_DETECTION" }], [{ type: "DOCUMENT_TEXT_DETECTION" }, { type: "LABEL_DETECTION" }], [], undefined]) {
    const s = stand({ env: OCR_ENV, firm: LIVE, ocr: () => ans(READ) });
    const r = await call(s.h, { what: "vision", qty: 1, ref: "ocr", payload: { requests: [{ image: { content: JPG }, features }] } });
    eq([r.status, mumbaiAsked(s)], [200, 0], "features " + JSON.stringify(features) + ": Google");
  }
});

// 1-Jan-2027 (billing + security): charge_for charges a (code, ref, period) key once, and the app sends fixed refs
// ("ocr", "read"), so the gateway passed them on and each firm paid once a period; any client could reuse a ref for free
// calls. The server now makes the ref per request; the client's ref is kept only in the note.
Deno.test("charge ref: two calls with the same client ref are both charged; the client's ref only in the note", async () => {
  const s = stand();
  const v = { what: "vision", qty: 1, ref: "ocr", payload: { requests: [{ image: { content: "QUJD" }, features: [{ type: "DOCUMENT_TEXT_DETECTION" }] }] } };
  const a = await (await call(s.h, v)).json(), b = await (await call(s.h, v)).json();
  eq([a.charged, b.charged, s.bal()], [PRICE, PRICE, 1000 - 2 * PRICE], "each Vision call charged");
  const c = stand();
  await call(c.h, claude(read())); await call(c.h, claude(read()));
  eq(c.bal(), 1000 - 2 * PRICE, "each Claude read charged");
  const refs = [...s.charges, ...c.charges].map((x) => x.p_ref);
  eq(new Set(refs).size, refs.length, "a new ref every request");
  assert(refs.every((r) => /^(vision|claude):[0-9a-f-]{36}$/.test(r)), "server refs: " + refs);
  assert(s.charges.every((x) => x.p_note.includes("ocr")) && c.charges.every((x) => x.p_note.includes("read")), "client ref in the note");
});

Deno.test("charge ref: the Claude usage top-up is charged under its own ref", async () => {
  const s = stand({ usage: { input_tokens: 30_000, output_tokens: 8000 } });
  const j = await (await call(s.h, claude(read("claude-opus-5")))).json();
  eq(s.charges.map((c) => c.p_qty), [2, 5], "reserve, then usage");
  eq(s.charges[1].p_ref, s.charges[0].p_ref + ":usage", "the top-up's own ref");
  eq([j.charged, s.bal()], [7 * PRICE, 1000 - 7 * PRICE], "7 units really debited");
});

Deno.test("charge ref: a failure refunds only the charge made for this request", async () => {
  let fail = false;
  const s = stand({ claude: () => fail ? new Response(JSON.stringify({ error: { type: "overloaded_error", message: "x" } }), { status: 529 })
    : new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 }) });
  await call(s.h, claude(read()));
  fail = true;
  await call(s.h, claude(read()));
  eq(s.refunds.length, 1, "one refund");
  eq([s.refunds[0].p_ref, s.refunds[0].p_amount], [s.charges[1].p_ref, PRICE], "the failed request's own charge");
  eq(s.bal(), 1000 - PRICE, "the first read stays charged");
});

Deno.test("charge ref: a duplicate answer from charge_for is not reported as charged, nor refunded", async () => {
  const s = stand({ dup: true });
  const v = { what: "vision", qty: 1, ref: "ocr", payload: { requests: [{ image: { content: "QUJD" }, features: [{ type: "DOCUMENT_TEXT_DETECTION" }] }] } };
  const j = await (await call(s.h, v)).json();
  eq([j.ok, j.charged, s.bal()], [true, 0, 1000], "nothing debited, nothing reported");
  const f = stand({ dup: true, claude: () => new Response("{}", { status: 529 }) });
  await call(f.h, claude(read()));
  eq([f.refunds.length, f.bal()], [0, 1000], "no refund for a charge never made");
});
