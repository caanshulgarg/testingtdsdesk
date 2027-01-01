// deno test server/fincom-transcribe/transcribe_test.ts (run by tests/run_transcribe_server.py). The fincom-transcribe
// function with Supabase and Groq both STUBBED (one fake fetch): who may call it, the size and length limits, the words
// prompt (the firm's words and the client's own ledger and party names, read for the caller's firm only), that the audio
// and the words are never kept (only one usage row: seconds, language, ok or why not), Groq's 429 as "limit", no key as
// "nokey", and the minutes-used-today answer. Then the clearer words (22-Oct-2026): the full model for a short clip and
// turbo for a long one or at the full model's limit, the Hinglish sample-sentence prompt in English letters, Devanagari
// written in English letters, the names corrected with their changes, the AI step under the cap and checked, and the
// usage row with counts only.
import { buildPrompt, FIRM_CAP_TEXT, FIRM_DAY_SECS, FIRM_WORDS, handler, istDayStart, PROMPT_TOKENS, screenPhrases, tokensOf } from "./index.ts";
import { HAIKU } from "../assistant/models.ts";

function assert(c: unknown, w: string): asserts c { if (!c) throw new Error(w); }
const eq = (a: unknown, b: unknown, w: string) => assert(JSON.stringify(a) === JSON.stringify(b), w + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));

const SUPA = "https://stand.test", FIRM = "11111111-1111-4111-8111-111111111111", OTHER_FIRM = "22222222-2222-4222-8222-222222222222";
const ME = "aaaaaaaa-0000-4000-8000-000000000001", STRANGER = "aaaaaaaa-0000-4000-8000-000000000004";
const BOOK = "00000000-0000-4000-8000-0000000000b1";
type Call = { url: string, method: string, auth: string, body: Uint8Array | string | null, form?: Record<string, string>, file?: { name: string, type: string, size: number } };

// the stand: users by token, the firm's members, its client and book, the ledgers, the key, the log
function stand(o: { key?: string | null, groq?: (form: Record<string, string>) => Response, superadmin?: boolean, aal2?: boolean, assistantOff?: boolean,
  claudeKey?: string, claude?: (body: any) => Response, capOk?: boolean, today?: any[], now?: () => number, ai?: (args: any) => any,
  asr?: (r: { url: string, headers: Headers, body: Uint8Array, signal?: AbortSignal | null }) => Response | Promise<Response>, env?: Record<string, string> } = {}) {
  const calls: Call[] = [], logRows: any[] = [], rpcs: [string, any][] = [], asked: any[] = [];
  // the rows already logged today (the per-firm cap): {firm_id, feature, ms, calls, at}; the rows this stand logs join them
  const dayRows: any[] = o.today ? [...o.today] : [];
  const ledgers = [
    { name: "Richa Khandelwal", primary_group: "Sundry Debtors", open: 250000, firm_id: FIRM },
    { name: "AIR ESS EXIM PRIVATE LIMITED", primary_group: "Sundry Creditors", open: -900000, firm_id: FIRM },
    { name: "Cash", primary_group: "Cash-in-Hand", open: 1200, firm_id: FIRM },
    { name: "HDFC Bank A/c", primary_group: "Bank Accounts", open: 150000, firm_id: FIRM },
    { name: "Mohan Lal", primary_group: "Sundry Creditors", open: 900, firm_id: FIRM },
    { name: "Mohan Lall", primary_group: "Sundry Creditors", open: 800, firm_id: FIRM },
    { name: "Larkspur Sales @ 18%", primary_group: "Sales Accounts", open: 0, firm_id: FIRM },
  ];
  // many small ledgers, so the prompt must be cut to its budget
  for (let i = 0; i < 400; i++) ledgers.push({ name: "Party Number " + i + " Traders", primary_group: "Sundry Debtors", open: i, firm_id: FIRM });
  const fake = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input), method = String(init.method || "GET"), h = new Headers(init.headers || {});
    const auth = (h.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    let body: Call["body"] = null, form: Record<string, string> | undefined, file: Call["file"];
    if (init.body instanceof FormData) {
      form = {};
      for (const [k, v] of init.body.entries()) {
        if (typeof v === "string") form[k] = v; else { file = { name: (v as File).name, type: v.type, size: v.size }; body = new Uint8Array(await v.arrayBuffer()); }
      }
    } else if (typeof init.body === "string") body = init.body;
    calls.push({ url, method, auth, body, form, file });
    const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
    // FinCom's own Mumbai server (TinyASR): the clip as the body
    if (url.startsWith("https://asr.test/")) {
      const b = init.body instanceof Uint8Array ? init.body : new Uint8Array(init.body as ArrayBuffer);
      Object.assign(calls[calls.length - 1], { auth: h.get("X-Asr-Key") || "", body: b });   // its key and the clip
      if (!o.asr) return json({ ok: true, text: "made up words", lang: "hi", secs: 12 });
      return o.asr({ url, headers: h, body: b, signal: init.signal });
    }
    if (url.startsWith("https://api.anthropic.com/")) {
      assert(h.get("x-api-key") === o.claudeKey, "the AI step with the platform's Claude key");
      const b = JSON.parse(String(body));
      return o.claude ? o.claude(b) : json({ content: [{ type: "text", text: "unchanged" }], usage: { input_tokens: 300, output_tokens: 40 } });
    }
    if (url.startsWith("https://api.groq.com/")) {
      assert(auth === o.key, "Groq is called with the platform's key");
      return o.groq ? o.groq(form || {}) : json({ text: " Richa Khandelwal ko 2 lakh rupees ka voucher. " });
    }
    const u = new URL(url), p = u.pathname, q = u.searchParams;
    const uid = auth === "tok-me" ? ME : auth === "tok-stranger" ? STRANGER : null;
    if (p === "/auth/v1/user") return uid ? json({ id: uid }) : json({ msg: "bad jwt" }, 401);
    if (p === "/rest/v1/rpc/mfa_ok") return json(o.aal2 !== false);
    if (p === "/rest/v1/rpc/is_superadmin") return json(!!o.superadmin);
    if (p === "/rest/v1/rpc/asst_cap_take") { assert(auth === "service-key", "the cap taken with the service role"); rpcs.push(["asst_cap_take", JSON.parse(String(body))]); return json({ ok: o.capOk !== false, why: o.capOk === false ? "inr" : "" }); }
    // the AI control centre (migration 121): the switch is asked with the service role; on unless the test says otherwise
    if (p === "/rest/v1/rpc/ai_allowed") { assert(auth === "service-key", "the switch asked with the service role"); const a = JSON.parse(String(body)); asked.push(a); return json(o.ai ? o.ai(a) : { ok: true, reason: "on", model: null }); }
    if (p === "/rest/v1/rpc/asst_cost_add") { rpcs.push(["asst_cost_add", JSON.parse(String(body))]); return json({ inr: 0.03 }); }
    if (p === "/rest/v1/members") return json(q.get("user_id") === "eq." + ME ? [{ firm_id: FIRM, role: "owner", active: true }] : []);
    if (p === "/rest/v1/assistant_settings") return json(o.assistantOff ? [{ enabled: false }] : []);
    if (p === "/rest/v1/clients") {
      // read as the user (row-level security): only the firm's own client is seen
      assert(auth === "tok-me", "the client is read with the user's own token");
      if (!q.get("id")) { assert(q.get("deleted") === "not.is.true", "the firm's clients, none deleted"); return json([{ name: "Larkspur Traders" }, { name: "Leads Insurance Private Limited" }]); }
      return json(q.get("id") === "eq.larkspur" ? [{ id: "larkspur", name: "Larkspur Traders", deleted: false }] : []);
    }
    if (p === "/rest/v1/tally_books") {
      assert(auth === "service-key", "books read with the service role");
      assert(q.get("firm_id") === "eq." + FIRM, "the client's books of the caller's firm only (" + q.get("firm_id") + ")");
      return json(q.get("client_id") === "eq.larkspur" ? [{ book_id: BOOK }] : []);
    }
    if (p === "/rest/v1/tally_ledgers") {
      assert(q.get("firm_id") === "eq." + FIRM && q.get("book_id") === "in.(" + BOOK + ")", "ledgers of the client's book in the caller's firm only");
      assert(q.get("deleted_at") === "is.null" && q.get("merged_into") === "is.null", "no deleted or merged ledger");
      return json(ledgers.filter((l) => l.firm_id === FIRM));
    }
    if (p === "/rest/v1/platform_secrets") {
      assert(auth === "service-key", "the keys are read with the service role");
      if (q.get("name") === "eq.claude_api_key") return json(o.claudeKey ? [{ value: o.claudeKey }] : []);
      assert(q.get("name") === "eq.groq_api_key", "the key is the platform's groq_api_key");
      return json(o.key ? [{ value: o.key }] : []);
    }
    if (p === "/rest/v1/assistant_log" && method === "POST") { const row = JSON.parse(String(body)); logRows.push(row); dayRows.push({ ...row, at: new Date(o.now ? o.now() : Date.now()).toISOString() }); return new Response(null, { status: 201 }); }
    if (p === "/rest/v1/assistant_log" && method === "GET" && q.get("feature") === "in.(voice,call_subs)") {
      // the per-firm cap: read with the service role, the caller's firm, today's rows where Groq was called
      assert(auth === "service-key", "the cap read with the service role");
      assert(q.get("firm_id") === "eq." + FIRM && q.get("calls") === "gte.1", "the caller's firm, Groq calls only");
      const since = String(q.get("at") || "").replace(/^gte\./, "");
      // rows Mumbai answered are not Groq's minutes, even with the AI name step's call (next-oss-tinyasr review)
      const noMumbai = q.get("or") === "(tools.is.null,tools.not.cs.{asr:mumbai})";
      return json(dayRows.filter((r) => r.firm_id === FIRM && ["voice", "call_subs"].includes(r.feature) && Number(r.calls) >= 1 && r.at >= since
        && !(noMumbai && (r.tools || []).includes("asr:mumbai"))).map((r) => ({ ms: r.ms })));
    }
    if (p === "/rest/v1/assistant_log" && method === "GET") {
      assert(q.get("feature") === "eq.voice", "usage: the voice rows only");
      const rows = [{ firm_id: FIRM, ms: 90_000 }, { firm_id: FIRM, ms: 30_000 }, { firm_id: OTHER_FIRM, ms: 60_000 }];
      return json(q.get("firm_id") ? rows.filter((r) => "eq." + r.firm_id === q.get("firm_id")) : rows);
    }
    return json({ message: "not in the stand: " + method + " " + p }, 404);
  }) as typeof fetch;
  const h = handler({ env: (k) => ({ SUPABASE_URL: SUPA, SUPABASE_SERVICE_ROLE_KEY: "service-key", SUPABASE_ANON_KEY: "anon-key", ...(o.env || {}) } as Record<string, string>)[k], fetch: fake, now: o.now });
  return { h, calls, logRows, rpcs, asked };
}

const AUDIO = new Uint8Array(48_000).map((_, i) => (i * 31 + 7) & 255);     // a made-up clip; its bytes are looked for later
function send(h: (r: Request) => Promise<Response>, o: { tok?: string | null, bytes?: Uint8Array, type?: string, lang?: string, client?: string, secs?: number, len?: string, latin?: boolean, verbose?: boolean, screen?: string } = {}) {
  const qs = new URLSearchParams({ lang: o.lang ?? "hi", ...(o.secs === -1 ? {} : { secs: String(o.secs ?? 12) }), ...(o.client === undefined ? { client: "larkspur" } : o.client ? { client: o.client } : {}), ...(o.latin ? { latin: "1" } : {}), ...(o.verbose ? { verbose: "1" } : {}) });
  const headers: Record<string, string> = { "Content-Type": o.type ?? "audio/webm;codecs=opus", Origin: "https://staging.fincom.live" };
  if (o.tok !== null) headers.Authorization = "Bearer " + (o.tok ?? "tok-me");
  if (o.len) headers["Content-Length"] = o.len;
  // the screen's words: as the app sends them, multipart with the clip (in the body, never the URL)
  if (o.screen !== undefined) {
    const form = new FormData();
    form.append("audio", new Blob([(o.bytes ?? AUDIO).slice().buffer as ArrayBuffer], { type: o.type ?? "audio/webm;codecs=opus" }), "clip");
    form.append("screen", o.screen);
    delete headers["Content-Type"];
    return h(new Request("http://x/?" + qs, { method: "POST", headers, body: form }));
  }
  return h(new Request("http://x/?" + qs, { method: "POST", headers, body: (o.bytes ?? AUDIO).slice().buffer as ArrayBuffer }));   // a copy as an ArrayBuffer: a BodyInit on every Deno
}
const has = (hay: Uint8Array | string | null, needle: Uint8Array) => {
  if (!hay || typeof hay === "string") return false;
  outer: for (let i = 0; i + needle.length <= hay.length; i++) { for (let j = 0; j < 64; j++) if (hay[i + j] !== needle[j]) continue outer; return true; }
  return false;
};

Deno.test("who may call: no token, the anon key, a bad token, a non-member and a client of another firm are refused; Groq never called", async () => {
  const s = stand({ key: "gsk_test" });
  eq((await send(s.h, { tok: null })).status, 401, "no token");
  eq((await send(s.h, { tok: "anon-key" })).status, 401, "the anon key alone");
  eq((await send(s.h, { tok: "tok-bad" })).status, 401, "a bad token");
  const r = await send(s.h, { tok: "tok-stranger" });
  eq([r.status, (await r.json()).kind], [403, "firm"], "a signed-in person of no firm");
  const c = await send(s.h, { client: "zz-other-client" });
  eq([c.status, (await c.json()).kind], [403, "client"], "a client that is not the firm's");
  const off = stand({ key: "gsk_test", assistantOff: true });
  eq((await send(off.h)).status, 403, "the firm's owner switched AI help off");
  const nomfa = stand({ key: "gsk_test", aal2: false });
  eq([(await send(nomfa.h)).status], [403], "the two-step sign-in not finished");
  assert(![...s.calls, ...off.calls, ...nomfa.calls].some((x) => x.url.startsWith("https://api.groq.com/")), "Groq was never called");
  eq(s.logRows.length, 0, "nothing logged for a refused caller");
});

Deno.test("too large or too long, or not audio, is refused before Groq", async () => {
  const s = stand({ key: "gsk_test" });
  const big = await send(s.h, { bytes: new Uint8Array(5 * 1024 * 1024 + 1) });
  eq([big.status, (await big.json()).kind], [413, "size"], "over 5 MB");
  const said = await send(s.h, { bytes: new Uint8Array(10), len: String(6 * 1024 * 1024) });
  eq(said.status, 413, "a Content-Length over 5 MB is refused without reading");
  const long = await send(s.h, { secs: 61 });
  eq([long.status, (await long.json()).kind], [413, "length"], "over 60 s");
  eq((await send(s.h, { type: "application/pdf" })).status, 415, "not audio");
  eq((await send(s.h, { lang: "fr" })).status, 400, "a language other than hi, en or auto");
  eq((await send(s.h, { bytes: new Uint8Array(0) })).status, 400, "no audio");
  assert(!s.calls.some((x) => x.url.startsWith("https://api.groq.com/")), "Groq was never called");
});

Deno.test("the words prompt: the firm's words and the client's own top ledger and party names, within about 200 tokens", async () => {
  const s = stand({ key: "gsk_test" });
  const r = await send(s.h, { lang: "hi" });
  const j = await r.json();
  eq([r.status, j.ok, j.text], [200, true, "Richa Khandelwal ko 2 lakh rupees ka voucher."], "the text, trimmed");
  assert(typeof j.ms === "number" && j.ms >= 0, "the time taken, in ms");
  const g = s.calls.find((x) => x.url === "https://api.groq.com/openai/v1/audio/transcriptions")!;
  assert(g, "Groq's transcriptions endpoint was called");
  eq([g.method, g.form!.model, g.form!.temperature, g.form!.response_format, g.form!.language], ["POST", "whisper-large-v3", "0", "verbose_json", "hi"], "the full model for a 12 s clip, temperature 0, verbose_json (its duration counts against the firm's day), Hindi");
  const pr = g.form!.prompt;
  for (const w of ["Tally", "GST", "GSTR-1", "GSTR-3B", "TDS", "ledger", "voucher", "lakh", "crore", "rupees"]) assert(pr.toLowerCase().includes(w.toLowerCase()), "the firm's word " + w + " in " + pr);
  for (const n of ["Richa Khandelwal", "AIR ESS EXIM", "Larkspur Traders"]) assert(pr.includes(n), "the client's name " + n + " in the prompt: " + pr);
  assert(pr.length <= 700, "the prompt within its budget (" + pr.length + " characters)");
  assert(!pr.includes("Party Number 0 "), "the smallest ledgers are left out when the budget is full");
  eq([g.file!.name, g.file!.type, g.file!.size], ["clip.webm", "audio/webm", AUDIO.length], "the clip as a webm file");
  const en = stand({ key: "gsk_test" });
  await send(en.h, { lang: "auto", client: "", type: "audio/mp4", secs: 40 });
  const g2 = en.calls.find((x) => x.url.startsWith("https://api.groq.com/"))!;
  eq([g2.form!.language, g2.file!.name, g2.form!.model], [undefined, "clip.m4a", "whisper-large-v3"], "auto: no language sent; Safari's mp4 as m4a; a 40 s clip on the full model");
  assert(g2.form!.prompt.includes("GSTR-3B") && !en.calls.some((x) => x.url.includes("tally_ledgers")), "no client: no ledgers read");
  assert(g2.form!.prompt.includes("Larkspur Traders") && g2.form!.prompt.includes("Leads Insurance Private Limited"), "no client: the firm's client names still: " + g2.form!.prompt);
  eq(buildPrompt(["Ä".repeat(900)]).length <= 700, true, "a very long name is cut to the budget");
});

Deno.test("nothing kept: the audio and the words go only to Groq; one usage row with seconds, language and ok", async () => {
  const s = stand({ key: "gsk_test" });
  await send(s.h, { secs: 12.4, lang: "en" });
  const notGroq = s.calls.filter((x) => !x.url.startsWith("https://api.groq.com/"));
  assert(!notGroq.some((x) => has(x.body, AUDIO)), "the audio went nowhere but Groq");
  assert(!notGroq.some((x) => /storage\/v1/.test(x.url)), "no file stored");
  assert(!notGroq.some((x) => typeof x.body === "string" && /Richa|voucher/i.test(x.body)), "the words went nowhere");
  eq(s.logRows.length, 1, "one usage row");
  const row = s.logRows[0];
  eq([row.firm_id, row.user_id, row.client_id, row.feature, row.route, row.ms, row.tools, row.question, row.models], [FIRM, ME, "larkspur", "voice", "en", 12400, ["ok", "names:0"], "", ["whisper-large-v3"]],
    "the row: firm, user, client, voice, the language, the audio's length (ms), ok, no words");
});

Deno.test("Groq's 429 is 'limit', no key is 'nokey', another failure is 'error'; each logged as not ok", async () => {
  const lim = stand({ key: "gsk_test", groq: () => new Response(JSON.stringify({ error: { message: "Rate limit reached for model whisper-large-v3-turbo" } }), { status: 429 }) });
  const r = await send(lim.h);
  eq([r.status, (await r.json()).kind], [429, "limit"], "429: limit");
  eq(lim.logRows[0].tools, ["limit"], "logged as limit");
  const none = stand({ key: null });
  const n = await send(none.h);
  const nj = await n.json();
  eq([nj.ok, nj.kind], [false, "nokey"], "no groq_api_key: nokey");
  assert(!none.calls.some((x) => x.url.startsWith("https://api.groq.com/")), "Groq not called without a key");
  eq(none.logRows[0].tools, ["nokey"], "logged as nokey");
  const bad = stand({ key: "gsk_test", groq: () => new Response("oops", { status: 500 }) });
  const b = await send(bad.h);
  eq([b.status, (await b.json()).kind], [502, "error"], "another failure: error");
  const thrown = stand({ key: "gsk_test", groq: () => { throw new TypeError("network"); } });
  eq((await (await send(thrown.h)).json()).kind, "error", "Groq unreachable: error");
});

Deno.test("minutes used today: the firm's own; all firms' for the platform administrator", async () => {
  const s = stand({ key: "gsk_test" });
  const r = await s.h(new Request("http://x/", { method: "POST", headers: { Authorization: "Bearer tok-me", "Content-Type": "application/json" }, body: JSON.stringify({ action: "usage" }) }));
  const j = await r.json();
  eq([r.status, j.ok, j.firm_secs, j.all_secs, j.key], [200, true, 120, undefined, true], "the firm's 2 minutes; no platform total for a firm's owner");
  const a = stand({ key: null, superadmin: true });
  const ja = await (await a.h(new Request("http://x/", { method: "POST", headers: { Authorization: "Bearer tok-me", "Content-Type": "application/json" }, body: JSON.stringify({ action: "usage" }) }))).json();
  eq([ja.firm_secs, ja.all_secs, ja.key], [120, 180, false], "the platform administrator: all firms' 3 minutes, and the key not set");
  eq((await s.h(new Request("http://x/", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }))).status, 401, "usage needs a signed-in member too");
});

Deno.test("the model: large-v3 up to 60 s (next-fix-voice: was under 30 s), turbo with no length, and turbo when large-v3 answers 429", async () => {
  const models = async (o: Parameters<typeof send>[1], groq?: (f: Record<string, string>) => Response) => {
    const s = stand({ key: "gsk_test", groq });
    const r = await send(s.h, o);
    return { status: r.status, j: await r.json(), sent: s.calls.filter((x) => x.url.startsWith("https://api.groq.com/")).map((x) => x.form!.model), log: s.logRows };
  };
  eq((await models({ secs: 29.5 })).sent, ["whisper-large-v3"], "29.5 s: the full model");
  eq((await models({ secs: 30 })).sent, ["whisper-large-v3"], "30 s: the full model now");
  eq((await models({ secs: 45 })).sent, ["whisper-large-v3"], "45 s: the full model");
  eq((await models({ secs: 55 })).sent, ["whisper-large-v3"], "a whole 55 s piece of the app: the full model");
  eq((await models({ secs: 60 })).sent, ["whisper-large-v3"], "60 s, the longest clip taken: the full model");
  eq((await models({ secs: -1 })).sent, ["whisper-large-v3-turbo"], "no length said: turbo");
  eq((await models({ secs: 61 })).status, 413, "over 60 s: refused, as before");
  const lim = (f: Record<string, string>) => f.model === "whisper-large-v3" ? new Response(JSON.stringify({ error: { message: "Rate limit" } }), { status: 429 }) : new Response(JSON.stringify({ text: "Tally kholo" }));
  const fb = await models({ secs: 8 }, lim);
  eq([fb.status, fb.j.text, fb.j.model, fb.sent], [200, "Tally kholo", "whisper-large-v3-turbo", ["whisper-large-v3", "whisper-large-v3-turbo"]], "large-v3 at its limit: the same clip on turbo");
  eq(fb.log[0].models, ["whisper-large-v3-turbo"], "the model used is logged");
  const both = await models({ secs: 8 }, () => new Response("{}", { status: 429 }));
  eq([both.status, both.j.kind, both.sent.length], [429, "limit", 2], "both at their limit: limit");
});

Deno.test("Hinglish: a sample sentence in English letters from the client's names; Devanagari answers written in English letters", async () => {
  const s = stand({ key: "gsk_test", groq: () => new Response(JSON.stringify({ text: "रिचा खंडेलवाल को एक लाख का पेमेंट, टैली में एंट्री" })) });
  const r = await send(s.h, { lang: "auto", latin: true });
  const j = await r.json();
  const g = s.calls.find((x) => x.url.startsWith("https://api.groq.com/"))!;
  const pr = g.form!.prompt;
  assert(pr.startsWith("Larkspur Traders ke liye HDFC Bank A/c se AIR ESS EXIM PRIVATE LIMITED ko 1 lakh"), "the sample sentence with the client, its bank and a party: " + pr);
  for (const w of ["TDS 194J", "GSTR-1", "GSTR-3B", "Tally", "voucher", "ledger", "crore", "rupees", "CMA", "Richa Khandelwal"]) assert(pr.includes(w), w + " in the prompt: " + pr);
  assert(!/[ऀ-ॿ]/.test(pr), "Latin script only");
  assert(pr.length <= 700, "within the budget (" + pr.length + ")");
  eq(g.form!.language, undefined, "the language left to Whisper");
  eq(j.text, "Richa Khandelwal ko ek lakh ka payment, Tally men entry", "Devanagari: the English words put back (payment, Tally, entry), the rest in English letters, then the names corrected");
  eq(j.changes, [{ from: "richa khandelval", to: "Richa Khandelwal" }], "the changes");
  eq(s.logRows[0].tools, ["ok", "latin", "names:1"], "logged: written in English letters, 1 name corrected (no words)");
  assert(!JSON.stringify(s.logRows).includes("Richa"), "no words in the log");
  // English and Hindi: their own sample sentences
  const en = stand({ key: "gsk_test" }); await send(en.h, { lang: "en" });
  assert(en.calls.find((x) => x.url.startsWith("https://api.groq.com/"))!.form!.prompt.startsWith("For Larkspur Traders, a payment of 1 lakh"), "English: an English sentence");
  const hi = stand({ key: "gsk_test" }); await send(hi.h, { lang: "hi" });
  assert(hi.calls.find((x) => x.url.startsWith("https://api.groq.com/"))!.form!.prompt.includes(" के लिए "), "Hindi: a Hindi sentence");
  eq(buildPrompt([], "hinglish").startsWith("Client ke liye bank se party ko"), true, "no client: the sentence still");
  eq(buildPrompt(["रिचा", "Richa"], "hinglish").includes("रिचा"), false, "Hinglish: a Devanagari name is left out");
});

Deno.test("Hinglish heard as Urdu: the clip is heard again as Hindi, then written in English letters", async () => {
  // Whisper's own language guess takes spoken Hindi for Urdu now and then (23-Oct: "mujhe last month ki GST payable..." came
  // back in Urdu letters); with no language given, ask once more with language hi
  const s = stand({ key: "gsk_test", groq: (f) => new Response(JSON.stringify({ text: f.language === "hi" ? "मुझे लास्ट मंथ की जीएसटी पेएबल कितना है" : "مجھے لاسٹ منت کی جی ایس ٹی پی ویل کتنا ہے" })) });
  const j = await (await send(s.h, { lang: "auto", latin: true })).json();
  const g = s.calls.filter((x) => x.url.startsWith("https://api.groq.com/"));
  eq(g.length, 2, "two calls: the first guess, then as Hindi");
  eq(g[0].form!.language, undefined, "the first: the language left to Whisper");
  eq(g[1].form!.language, "hi", "the second: as Hindi");
  assert(!/[؀-ۿ]/.test(j.text) && !/[ऀ-ॿ]/.test(j.text), "English letters only: " + j.text);
  assert(j.text.startsWith("mujhe"), "the Hindi words in English letters: " + j.text);
  eq(s.logRows[0].tools.slice(0, 3), ["ok", "urdu:hi", "latin"], "logged: heard again as Hindi, then written in English letters");
  // Hindi asked for, or an English answer: one call only
  const one = stand({ key: "gsk_test", groq: () => new Response(JSON.stringify({ text: "Richa ko ek lakh" })) });
  await send(one.h, { lang: "auto", latin: true });
  eq(one.calls.filter((x) => x.url.startsWith("https://api.groq.com/")).length, 1, "a Latin answer: no second call");
  // the second call failing: the first answer stays (never an error for this)
  const bad = stand({ key: "gsk_test", groq: (f) => f.language === "hi" ? new Response("{}", { status: 429 }) : new Response(JSON.stringify({ text: "مجھے بتا دو" })) });
  const rb = await send(bad.h, { lang: "auto", latin: true });
  eq(rb.status, 200, "still answered");
  eq((await rb.json()).text, "مجھے بتا دو", "the first words kept");
});

Deno.test("names corrected on the server: the client's ledgers and the firm's clients; the changes go back", async () => {
  const s = stand({ key: "gsk_test", groq: () => new Response(JSON.stringify({ text: "leeds insurance ke liye hdfc bank se richa khandelwaal ko 1,25,000 ka payment, teddy mein entry." })) });
  const j = await (await send(s.h, { lang: "auto", latin: true })).json();
  eq(j.text, "Leads Insurance ke liye HDFC Bank A/c se Richa Khandelwal ko 1,25,000 ka payment, Tally mein entry.", "corrected");
  eq(j.changes.map((c: any) => c.to), ["Leads Insurance", "HDFC Bank A/c", "Richa Khandelwal", "Tally"], "the changes");
  eq(s.logRows[0].tools, ["ok", "names:4"], "the count only");
  assert(!s.calls.some((x) => x.url.startsWith("https://api.anthropic.com/")), "nothing unsure: no AI call");
});

Deno.test("the AI step: only for names near but unsure, under the cap; a changed number is refused", async () => {
  const said = "mohan laal ko 5000 ka payment";
  const groq = () => new Response(JSON.stringify({ text: said }));
  const answer = (t: string) => () => new Response(JSON.stringify({ content: [{ type: "text", text: t }], usage: { input_tokens: 200, output_tokens: 20 } }));
  // a good answer: taken
  const a = stand({ key: "gsk_test", claudeKey: "sk-test", groq, claude: answer("Mohan Lal ko 5000 ka payment") });
  const ja = await (await send(a.h, { lang: "auto", latin: true })).json();
  eq([ja.text, ja.changes], ["Mohan Lal ko 5000 ka payment", [{ from: "mohan laal", to: "Mohan Lal" }]], "the AI's fix taken");
  const call = a.calls.find((x) => x.url.startsWith("https://api.anthropic.com/"))!;
  const body = JSON.parse(String(call.body));
  eq(body.model, HAIKU, "the routing model of FinCom Assistant");
  assert(body.messages[0].content.includes("Mohan Lal") && !body.messages[0].content.includes("Richa Khandelwal"), "only the near names go, never the whole list");
  eq(a.rpcs.map((x) => x[0]), ["asst_cap_take", "asst_cost_add"], "the cap taken, the cost added");
  eq(a.logRows[0].tools, ["ok", "names:0", "ai:1"], "logged: one fix by AI (count only)");
  eq(a.logRows[0].models, ["whisper-large-v3", HAIKU], "both models logged");
  // an amount changed: refused, the words as Whisper said them
  const b = stand({ key: "gsk_test", claudeKey: "sk-test", groq, claude: answer("Mohan Lal ko 50000 ka payment") });
  const jb = await (await send(b.h, { lang: "auto", latin: true })).json();
  eq([jb.text, jb.changes], [said, []], "a number changed: refused");
  eq(b.logRows[0].tools, ["ok", "names:0", "ai:refused"], "logged as refused");
  // over the cap, or no Claude key: no AI call
  const c = stand({ key: "gsk_test", claudeKey: "sk-test", groq, capOk: false });
  eq((await (await send(c.h, { lang: "auto", latin: true })).json()).text, said, "over the cap: the words as they are");
  assert(!c.calls.some((x) => x.url.startsWith("https://api.anthropic.com/")), "over the cap: no AI call");
  const d = stand({ key: "gsk_test", groq });
  await send(d.h, { lang: "auto", latin: true });
  assert(!d.calls.some((x) => x.url.startsWith("https://api.anthropic.com/")), "no Claude key: no AI call");
  // an identifier in the words: never sent
  const e = stand({ key: "gsk_test", claudeKey: "sk-test", groq: () => new Response(JSON.stringify({ text: "mohan laal PAN ABCPK1234L ka" })) });
  await send(e.h, { lang: "auto", latin: true });
  assert(!e.calls.some((x) => x.url.startsWith("https://api.anthropic.com/")), "a PAN in the words: no AI call");
  // the AI fails: the words stand
  const f = stand({ key: "gsk_test", claudeKey: "sk-test", groq, claude: () => new Response("oops", { status: 500 }) });
  const rf = await send(f.h, { lang: "auto", latin: true });
  eq([rf.status, (await rf.json()).text], [200, said], "the AI step failed: Whisper's words stand");
});

Deno.test("verbose=1 (live subtitles in calls): Whisper's verbose answer and the language it found; without it, as before", async () => {
  const s = stand({ key: "gsk_test", groq: () => new Response(JSON.stringify({ text: " வணக்கம் Sharma Traders ", language: "tamil", segments: [] })) });
  const r = await send(s.h, { lang: "auto", verbose: true, latin: true });
  const j = await r.json();
  eq([r.status, j.text, j.language], [200, "வணக்கம் Sharma Traders", "ta"], "the words in their own script and the language");
  eq(s.calls.find((x) => x.url.startsWith("https://api.groq.com/"))!.form!.response_format, "verbose_json", "asked for the verbose answer");
  const plain = stand({ key: "gsk_test" });
  const j2 = await (await send(plain.h, { lang: "hi" })).json();
  eq([j2.language, Object.keys(j2).sort()], [undefined, ["changes", "model", "ms", "ok", "text"]], "without verbose: the answer unchanged (no language)");
});

Deno.test("the per-firm daily cap (F9): 429 with the plain words once the firm's minutes today are used; open again the next day in India", async () => {
  // 11:00 IST on 27-Oct-2026; today began at 18:30 UTC the day before
  let t = Date.parse("2026-10-27T05:30:00Z");
  eq(istDayStart(t), "2026-10-26T18:30:00.000Z", "India's day starts at 18:30 UTC");
  const at = (ms: number) => new Date(ms).toISOString();
  const today = [
    { firm_id: FIRM, feature: "voice", ms: (FIRM_DAY_SECS - 100) * 1000, calls: 1, at: at(t - 3_600_000) },        // nearly all of it, today
    { firm_id: FIRM, feature: "voice", ms: 9_000_000, calls: 1, at: at(Date.parse("2026-10-26T18:00:00Z")) },        // yesterday in India: not counted
    { firm_id: FIRM, feature: "voice", ms: 9_000_000, calls: 0, at: at(t - 60_000) },                                // Groq not called: not counted
    { firm_id: OTHER_FIRM, feature: "voice", ms: 9_000_000, calls: 1, at: at(t - 60_000) },                          // another firm's
  ];
  let n = 0;
  const s = stand({ key: "gsk_test", today, now: () => t, groq: () => { n++; return new Response(JSON.stringify({ text: "ok", duration: 59.5 })); } });
  // under the cap (100 s left): heard; Groq's own 59.5 s is logged, not the 5 s the app said
  let r = await send(s.h, { secs: 5, client: "" });
  eq(r.status, 200, "under the cap");
  eq(s.logRows.at(-1).ms, 59_500, "Groq's duration logged, not the secs sent");
  r = await send(s.h, { secs: 5, client: "" });
  eq(r.status, 200, "41 s left: still heard");
  // now over: 429, the plain words, Groq not called, the refusal logged with no Groq call
  r = await send(s.h, { secs: 5, client: "" });
  const j = await r.json();
  eq([r.status, j.kind, j.error], [429, "limit", FIRM_CAP_TEXT], "over the cap: 429 with the plain words");
  eq(n, 2, "Groq not called over the cap");
  eq([s.logRows.at(-1).tools, s.logRows.at(-1).calls], [["firm_cap"], 0], "the refusal logged, with no Groq call");
  // call subtitles count too
  const sub = stand({ key: "gsk_test", now: () => t, today: [{ firm_id: FIRM, feature: "call_subs", ms: FIRM_DAY_SECS * 1000, calls: 1, at: at(t - 1000) }] });
  eq((await send(sub.h, { client: "" })).status, 429, "call subtitles share the firm's day");
  // the next day in India (00:05 IST on 28-Oct): open again
  t = Date.parse("2026-10-27T18:35:00Z");
  r = await send(s.h, { secs: 5, client: "" });
  eq(r.status, 200, "the next day: heard again");
  eq(n, 3, "Groq called again");
  // the usage answer is unchanged
  const u = await s.h(new Request("http://x/", { method: "POST", headers: { Authorization: "Bearer tok-me", "Content-Type": "application/json" }, body: JSON.stringify({ action: "usage" }) }));
  eq(u.status, 200, "usage still answers");
});

Deno.test("AI control centre: voice typing switched off by FinCom is refused in plain words; Groq never called, nothing logged", async () => {
  const s = stand({ key: "gsk_test", ai: (a) => ({ ok: false, reason: "killed", feature: a.p_feature, message: "AI for Voice typing is switched off by FinCom." }) });
  const r = await send(s.h);
  const j = await r.json();
  eq([r.status, j.ok, j.kind, j.error], [403, false, "ai_off", "AI for Voice typing is switched off by FinCom."], "refused with the words");
  eq(s.asked[0], { p_firm: FIRM, p_feature: "voice" }, "asked for the firm and voice");
  assert(!s.calls.some((x) => x.url.startsWith("https://api.groq.com/") || x.url.startsWith("https://api.anthropic.com/")), "no provider called");
  eq(s.logRows.length, 0, "nothing logged");
  // on: as before
  const on = stand({ key: "gsk_test" });
  eq((await send(on.h)).status, 200, "on: the clip is read");
});

Deno.test("the words hints (next-fix-voice): CMA and banking words, the open screen, the firm's clients; within Whisper's 224 tokens", async () => {
  for (const w of ["CMA", "MPBF", "DSCR", "TOL/TNW", "drawing power", "working capital", "projected balance sheet", "cash credit", "term loan", "GSTR-1", "GSTR-3B", "2B", "TDS",
    "26AS", "Form 16A", "ITC", "e-way bill", "Tally", "ledger", "voucher", "Day Book", "debit note", "credit note", "journal", "depreciation", "provision"]) assert(FIRM_WORDS.includes(w), "the firm's word " + w);
  // no client, nothing else: every firm word fits a list prompt? no: the first ones, and the CMA words among them
  const bare = buildPrompt([], "list");
  for (const w of ["Tally", "GSTR-3B", "TDS", "CMA", "MPBF", "DSCR", "TOL/TNW", "drawing power", "working capital", "projected balance sheet", "cash credit", "term loan", "26AS", "Form 16A", "e-way bill", "Day Book", "depreciation", "provision"])
    assert(bare.includes(w), w + " in the bare prompt: " + bare);
  assert(tokensOf(bare) <= PROMPT_TOKENS, "the bare prompt within the budget");
  // Hinglish with a client open, a screen and the firm's clients: the sentence, then the words, the screen, the names, the clients
  const s = stand({ key: "gsk_test" });
  await send(s.h, { lang: "auto", latin: true, screen: "Larkspur Traders · Bank reconciliation · CMA report ABCPK1234L 27AAACR5055K1Z5 abcpk1234l ram@firm.in ₹1,25,000 Rs 500 2.5Cr 3 L XXXX1234 ****5678" });
  const pr = s.calls.find((x) => x.url.startsWith("https://api.groq.com/"))!.form!.prompt;
  assert(pr.startsWith("Larkspur Traders ke liye HDFC Bank A/c se"), "the sample sentence first: " + pr);
  for (const w of ["CMA", "MPBF", "DSCR", "drawing power", "working capital", "Bank reconciliation", "Leads Insurance Private Limited", "AIR ESS EXIM", "Richa Khandelwal"]) assert(pr.includes(w), w + " in the prompt: " + pr);
  for (const bad of ["ABCPK1234L", "abcpk1234l", "27AAACR5055K1Z5", "ram@", "firm.in", "1,25,000", "500", "2.5", "XXXX", "1234", "5678"]) assert(!pr.includes(bad), "nothing private from the screen (" + bad + "): " + pr);
  assert(!s.calls.some((x) => x.url.includes("Bank%20reconciliation") || x.url.includes("screen=")), "the screen never in a URL");
  assert(tokensOf(pr) <= PROMPT_TOKENS && pr.length <= 900, "within the budget (" + tokensOf(pr) + " tokens counted, " + pr.length + " characters)");
  assert(pr.indexOf("CMA") < pr.indexOf("Bank reconciliation") && pr.indexOf("Bank reconciliation") < pr.indexOf("Richa Khandelwal") && pr.indexOf("Richa Khandelwal") < pr.indexOf("Leads Insurance"), "the order: words, screen, names, clients");
  // the cap with far too much: 400 ledgers, 300 clients, a long screen; every group gets its share, and the total stays under
  const many = Array.from({ length: 400 }, (_, i) => ({ name: "Shri Venkateswara Agro Industries Number " + i, group: "Sundry Debtors" }));
  const clients = Array.from({ length: 300 }, (_, i) => "Khandelwal and Associates Client " + i);
  for (const st of ["list", "hinglish", "en", "hi"] as const) {
    const p = buildPrompt(many, st, { screen: ["Projected balance sheet", "Working capital"], clients });
    assert(tokensOf(p) <= PROMPT_TOKENS, st + ": within " + PROMPT_TOKENS + " tokens counted (" + tokensOf(p) + ")");
    assert(p.includes("Number 0") && p.includes("Client 0") && p.includes("CMA") && (st === "hi" || p.includes("Projected balance sheet")), st + ": the names, the clients, the words and the screen each get a share (Hindi's sentence leaves less room) " + p);
    assert(!p.includes("Number 399") && !p.includes("Client 299"), st + ": the rest left out");
  }
  // the count is cautious (Whisper's own tokenizer counted 153-179 for prompts counted 213-215 here)
  eq([tokensOf("GST"), tokensOf("MPBF"), tokensOf("ledger"), tokensOf("रिचा")], [3, 3, 2, 8], "capitals, a word, Devanagari");
  eq(screenPhrases("Larkspur Traders › GST · Returns | PAN ABCPK1234L ·  · 1234567"), ["Larkspur Traders", "GST", "Returns", "PAN"], "the screen's phrases: words only, no identifier, no long number");
  eq(screenPhrases(null), [], "no screen");
  eq(screenPhrases("Bank · Rs. 4,50,000 · ₹ 12 lakh · 1.5 Cr · INR 900 · a/c XXXX1234 · xx-4321 · **** 9876 · pan abcpk1234l · mail ram.k@firm.co.in · Sharma Traders"),
    ["Bank", "a/c", "pan", "mail", "Sharma Traders"], "emails, amounts (₹, Rs, INR, commas, L, Cr), masked accounts and a lowercase PAN dropped");
  // the clip as the plain body still works (calls' subtitles), and multipart without a screen
  const plain = stand({ key: "gsk_test" });
  eq((await send(plain.h, { lang: "en" })).status, 200, "the plain body");
  const mp = stand({ key: "gsk_test" });
  const rm = await send(mp.h, { lang: "en", screen: "", type: "audio/mp4" });
  const gm = mp.calls.find((x) => x.url.startsWith("https://api.groq.com/"))!;
  eq([rm.status, gm.file!.name, gm.file!.size], [200, "clip.m4a", AUDIO.length], "multipart: the clip by its own type");
  const bad = stand({ key: "gsk_test" });
  eq((await send(bad.h, { screen: "x", type: "application/pdf" })).status, 415, "multipart: not audio is refused");
});

Deno.test("Hinglish answered in Devanagari: the accountant's English words put back before the rest is written in English letters (review F1)", async () => {
  const s = stand({ key: "gsk_test", groq: () => new Response(JSON.stringify({ text: "पिछले महीने की बैलेंस शीट, टीडीएस और जीएसटी, सीएमए रिपोर्ट, क्रेडिट नोट और लेजर दिखाओ" })) });
  const j = await (await send(s.h, { lang: "auto", latin: true, client: "" })).json();
  const g = s.calls.filter((x) => x.url.startsWith("https://api.groq.com/"));
  eq([g.length, g[0].form!.language], [1, undefined], "one call, the language left to Whisper (never forced to Hindi)");
  assert(g[0].form!.prompt.startsWith("Client ke liye") && !/[ऀ-ॿ]/.test(g[0].form!.prompt), "the Hinglish prompt in English letters: " + g[0].form!.prompt);
  eq(j.text, "pichhle mahine ki balance sheet, TDS aur GST, CMA report, credit note aur ledger dikhao", "the English words as English: " + j.text);
  for (const bad of ["bailens", "shit", "tidies", "jiesti", "siemae", "kredit", "lejar"]) assert(!j.text.includes(bad), "never " + bad);
  // the app sends Hindi only when Hindi is chosen; latin with hi is not taken (Devanagari kept)
  const d = stand({ key: "gsk_test", groq: () => new Response(JSON.stringify({ text: "एक लाख" })) });
  eq((await (await send(d.h, { lang: "hi", latin: true })).json()).text, "एक लाख", "Hindi chosen: Devanagari kept");
});

Deno.test("a prompt Groq refuses (400): the clip heard once more with the sample sentence alone", async () => {
  const prompts: string[] = [];
  const s = stand({ key: "gsk_test", groq: (f) => { prompts.push(f.prompt); return prompts.length === 1 ? new Response(JSON.stringify({ error: { message: "prompt too long" } }), { status: 400 }) : new Response(JSON.stringify({ text: "Tally kholo" })); } });
  const r = await send(s.h, { lang: "auto", latin: true });
  eq([r.status, (await r.json()).text, prompts.length], [200, "Tally kholo", 2], "answered on the second call");
  eq(prompts[1], buildPrompt([], "hinglish"), "the second with the sample sentence alone");
  // 400 then large-v3 at its limit: turbo gets the trimmed prompt too
  const seen: [string, string][] = [];
  const t = stand({ key: "gsk_test", groq: (f) => { seen.push([f.model, f.prompt]); return seen.length === 1 ? new Response("{}", { status: 400 }) : seen.length === 2 ? new Response("{}", { status: 429 }) : new Response(JSON.stringify({ text: "ok" })); } });
  eq((await send(t.h, { lang: "auto", latin: true })).status, 200, "answered by turbo");
  eq(seen.map((x) => x[0]), ["whisper-large-v3", "whisper-large-v3", "whisper-large-v3-turbo"], "full, full again, then turbo");
  eq(seen[2][1], buildPrompt([], "hinglish"), "turbo with the trimmed prompt");
});

// ---------------------------------------------------------------- FinCom's own Mumbai server first (next-oss-tinyasr)
// Voice typing is heard first on FinCom's Mumbai server (TinyASR, server/ml-asr): the clip and the shared key go to
// FINCOM_ASR_URL with a short timeout; on a timeout, an error, a refusal or a bad answer the same clip goes to Groq's
// Whisper as before. Which one answered is in the usage row (models, tools) and the reply's model; the words never.
// The console's "whisper-groq" (ai_allowed's model for "voice", migration 311) skips Mumbai. Made-up words only.
const ASR_ENV = { FINCOM_ASR_URL: "https://asr.test", FINCOM_ASR_KEY: "k".repeat(40) };
const groqCalled = (s: { calls: Call[] }) => s.calls.some((x) => x.url.startsWith("https://api.groq.com/"));
const asrCalls = (s: { calls: Call[] }) => s.calls.filter((x) => x.url.startsWith("https://asr.test/"));

Deno.test("Mumbai answers: the clip and the shared key go there with a timeout; Groq is not called; the names are still corrected", async () => {
  let seen: any = null;
  const s = stand({ key: "gsk_test", env: ASR_ENV, asr: (r) => { seen = r; return new Response(JSON.stringify({ ok: true, text: " Larkspur Tradrs ko 2 lakh rupees ka voucher. ", lang: "hi", secs: 12 }), { status: 200 }); } });
  const r = await send(s.h, { lang: "hi" });
  const j = await r.json();
  eq([r.status, j.ok, j.model], [200, true, "tinyasr-mumbai"], "answered by Mumbai");
  eq(j.text, "Larkspur Traders ko 2 lakh rupees ka voucher.", "the name corrected as for Whisper's words");
  assert(!groqCalled(s), "Groq not called");
  const a = asrCalls(s);
  eq(a.length, 1, "one call to Mumbai");
  eq(new URL(a[0].url).pathname + "?" + new URL(a[0].url).searchParams.get("lang"), "/asr?hi", "the language hint");
  eq(a[0].auth, ASR_ENV.FINCOM_ASR_KEY, "the shared key sent (X-Asr-Key)");
  assert(has(a[0].body, AUDIO), "the clip itself sent");
  assert(seen.signal, "a timeout is set");
  eq(seen.headers.get("Content-Type"), "audio/webm", "the clip's type");
  const names = new TextDecoder().decode(Uint8Array.from(atob(seen.headers.get("X-Asr-Phrases") || ""), (c) => c.charCodeAt(0))).split("\n");
  assert(names.includes("Larkspur Traders") && names.includes("GSTR-3B"), "the client's names and the firm's words go as hints: " + names.slice(0, 5));
  assert(names.length <= 300, "at most 300 hints");
  assert(seen.headers.get("X-Asr-Phrases").length <= 32_000, "within what the server reads");
  const row = s.logRows[0];
  eq([row.models, row.calls, row.tools.includes("asr:mumbai")], [["tinyasr-mumbai"], 0, true], "the row says Mumbai answered, and no Groq call (the firm's Groq cap is not used)");
  assert(!JSON.stringify(s.logRows).includes("voucher"), "the words are never logged");
});

for (const [why, asr, tool] of [
  ["a timeout", () => { throw new DOMException("timed out", "TimeoutError"); }, "mumbai:timeout"],
  ["a network error", () => { throw new TypeError("connection refused"); }, "mumbai:error"],
  ["busy (503)", () => new Response(JSON.stringify({ ok: false, error: "busy" }), { status: 503 }), "mumbai:503"],
  ["a refused key (401)", () => new Response(JSON.stringify({ ok: false, error: "key wrong" }), { status: 401 }), "mumbai:401"],
  ["a bad answer", () => new Response("<html>gateway</html>", { status: 200 }), "mumbai:bad"],
  ["empty words", () => new Response(JSON.stringify({ ok: true, text: "  ", lang: "hi" }), { status: 200 }), "mumbai:empty"],
] as [string, () => Response, string][]) {
  Deno.test("Mumbai fails (" + why + "): the same clip goes to Groq's Whisper, and the row says so", async () => {
    const s = stand({ key: "gsk_test", env: ASR_ENV, asr });
    const r = await send(s.h, { lang: "hi" });
    const j = await r.json();
    eq([r.status, j.ok, j.model], [200, true, "whisper-large-v3"], "Whisper answered");
    const g = s.calls.find((x) => x.url.startsWith("https://api.groq.com/"));
    assert(g && has(g.body, AUDIO), "the same clip went to Groq");
    const row = s.logRows[0];
    assert(row.tools.includes(tool) && row.tools.includes("asr:groq"), "the row: " + JSON.stringify(row.tools));
    eq([row.models, row.calls], [["whisper-large-v3"], 1], "Groq counted");
  });
}

Deno.test("no Mumbai server set, or the console chose whisper-groq: straight to Groq as before", async () => {
  const none = stand({ key: "gsk_test" });
  eq((await (await send(none.h)).json()).model, "whisper-large-v3", "no FINCOM_ASR_URL: Groq");
  eq(asrCalls(none).length, 0, "Mumbai not called");
  const halfSet = stand({ key: "gsk_test", env: { FINCOM_ASR_URL: "https://asr.test" } });
  await send(halfSet.h);
  eq(asrCalls(halfSet).length, 0, "a URL without its key: Mumbai not called");
  const plain = stand({ key: "gsk_test", env: { ...ASR_ENV, FINCOM_ASR_URL: "http://asr.test" } });
  await send(plain.h);
  eq(plain.calls.filter((x) => x.url.startsWith("http://asr.test")).length, 0, "not https: the key and the voice are never sent");
  const chosen = stand({ key: "gsk_test", env: ASR_ENV, ai: () => ({ ok: true, reason: "on", model: "whisper-groq" }) });
  eq((await (await send(chosen.h)).json()).model, "whisper-large-v3", "the console's choice: Groq");
  eq(asrCalls(chosen).length, 0, "Mumbai not called");
});

Deno.test("Mumbai answers without a Groq key; over the firm's Groq minutes, Mumbai still answers", async () => {
  const nokey = stand({ key: null, env: ASR_ENV });
  const r = await send(nokey.h);
  eq([r.status, (await r.json()).model], [200, "tinyasr-mumbai"], "no Groq key needed when Mumbai answers");
  const nokeyDown = stand({ key: null, env: ASR_ENV, asr: () => new Response("{}", { status: 502 }) });
  const d = await send(nokeyDown.h);
  eq([d.status, (await d.json()).kind], [503, "nokey"], "Mumbai down and no Groq key: nokey, as before");
  const full = [{ firm_id: FIRM, feature: "voice", ms: FIRM_DAY_SECS * 1000, calls: 1, at: new Date().toISOString() }];
  const capped = stand({ key: "gsk_test", env: ASR_ENV, today: full });
  eq((await send(capped.h)).status, 200, "the Groq cap does not stop Mumbai");
  const cappedDown = stand({ key: "gsk_test", env: ASR_ENV, today: full, asr: () => new Response("{}", { status: 503 }) });
  const c = await send(cappedDown.h);
  eq([c.status, (await c.json()).kind], [429, "limit"], "Mumbai down and the firm over its Groq minutes: limit, as before");
  assert(!groqCalled(cappedDown), "Groq not called over the cap");
});

Deno.test("Hinglish (auto, latin): Mumbai's Devanagari comes back in English letters; meetings (verbose) get the language heard", async () => {
  const s = stand({ key: "gsk_test", env: ASR_ENV, asr: () => new Response(JSON.stringify({ ok: true, text: "बैलेंस शीट भेज दो", lang: "hi" }), { status: 200 }) });
  const j = await (await send(s.h, { lang: "auto", latin: true })).json();
  assert(j.ok && !/[\u0900-\u097F]/.test(j.text), "English letters: " + j.text);
  eq(new URL(asrCalls(s)[0].url).searchParams.get("lang"), "auto", "auto: Mumbai hears the language itself");
  const v = stand({ key: "gsk_test", env: ASR_ENV, asr: () => new Response(JSON.stringify({ ok: true, text: "made up words", lang: "en" }), { status: 200 }) });
  const jv = await (await send(v.h, { lang: "auto", latin: true, verbose: true })).json();
  eq([jv.model, jv.language], ["tinyasr-mumbai", "en"], "verbose: the language Mumbai heard");
});

Deno.test("Mumbai answered with the AI name step: the row has the AI call, but Mumbai's minutes never count toward the firm's Groq cap", async () => {
  const asr = () => new Response(JSON.stringify({ ok: true, text: "mohan laal ko 5000 ka payment", lang: "hi", secs: 50 }), { status: 200 });
  const claude = () => new Response(JSON.stringify({ content: [{ type: "text", text: "Mohan Lal ko 5000 ka payment" }], usage: { input_tokens: 200, output_tokens: 20 } }));
  const s = stand({ key: "gsk_test", env: ASR_ENV, asr, claudeKey: "sk-test", claude });
  const j = await (await send(s.h, { lang: "auto", latin: true, secs: 50 })).json();
  eq([j.model, j.text], ["tinyasr-mumbai", "Mohan Lal ko 5000 ka payment"], "Mumbai's words, the name fixed by the AI step");
  const row = s.logRows[0];
  eq([row.calls, row.models, row.tools.includes("asr:mumbai")], [1, ["tinyasr-mumbai", HAIKU], true], "the AI call counted in the row");
  // a whole day of such rows, then Mumbai down: Groq still answers (the cap counts only rows where Groq ran)
  const today = Array.from({ length: 200 }, () => ({ ...row, at: new Date().toISOString() }));
  const down = stand({ key: "gsk_test", env: ASR_ENV, today, asr: () => new Response("{}", { status: 503 }) });
  const r = await send(down.h, { lang: "hi" });
  eq([r.status, (await r.json()).model], [200, "whisper-large-v3"], "not 429: Mumbai's minutes are not Groq's");
});

Deno.test("Mumbai unreachable: after one failure this instance skips it for a minute, then tries again", async () => {
  let t = 1_000_000, tries = 0;
  const s = stand({ key: "gsk_test", env: ASR_ENV, now: () => t, asr: () => { tries++; throw new TypeError("connection refused"); } });
  await send(s.h);
  eq(tries, 1, "the first clip tries Mumbai");
  const r2 = await send(s.h);
  eq([tries, (await r2.json()).model], [1, "whisper-large-v3"], "the next clip goes straight to Groq");
  assert(s.logRows[1].tools.includes("mumbai:skipped"), "the row says Mumbai was skipped: " + s.logRows[1].tools);
  t += 61_000;
  await send(s.h);
  eq(tries, 2, "a minute later Mumbai is tried again");
});
