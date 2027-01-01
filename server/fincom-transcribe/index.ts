// fincom-transcribe: clearer listening for FinCom's voice typing (the owner, 22-Oct-2026: listening "very poor; make it
// best"; his choice: Groq's free Whisper, with the browser's own listening as the backup). The app records what is said
// (app/src/parts/VoiceRecorder.js) while the browser shows live words; when the person stops, the clip comes here and
// Whisper's words replace the browser's. On any failure the app keeps the browser's words.
//   POST the audio itself (Content-Type audio/webm, audio/ogg, audio/mp4 or audio/wav; at most 5 MB and 60 s), with
//     ?lang=hi|en|auto (auto: Hinglish and the other languages), &latin=1 (Hinglish: the words in English letters),
//     &secs=<the clip's length>, &client=<the open client>, &verbose=1 (calls, 23-Oct-2026: Whisper's verbose answer, and
//     the language it found as `language`, ta, hi, en…; the words in their own script: with verbose=1 latin is not applied)
//     Or (next-fix-voice) multipart/form-data: "audio" the clip (its own type), "screen" the open screen's title and
//     section (in the body, never the URL), the rest as above.
//     -> {ok: true, text, changes: [{from, to}], model, ms[, language]} | {ok: false, kind: "nokey" | "limit" | "error" | "size" | ...}
//   POST {"action": "usage"} -> {ok, firm_secs, all_secs (the platform administrator only), key: is a key set}
// Who: as fincom-assistant: the signed-in user's token, their two-step sign-in, an active member of a firm whose owner
// has not switched AI help off; a client must be one of that firm's (read with the user's own token: row-level security).
// The model (the owner, 22-Oct-2026: voice "still not good", wrong words and wrong names): Whisper large-v3, the full
// model, for a clip up to 60 s (next-fix-voice, 14-Nov-2026: was under 30 s; the app's pieces are at most 55 s, so every
// clip now goes to large-v3); turbo for a longer one, and when Groq says 429 for large-v3 (both are on Groq's free tier,
// each with its own limits: about 20 a minute, 2,000 a day, 2 hours of audio an hour and 8 hours a day; voice typing now
// uses large-v3's allowance, turbo's only when large-v3 is at its limit, and call subtitles keep turbo's).
// Words prompt (Whisper reads at most 224 tokens of it, and copies its style; next-fix-voice: counted cautiously,
// tokensOf, within PROMPT_TOKENS): a short sample sentence in the chosen style (Hinglish in English letters, English, or
// Hindi) made of the client's own biggest ledger and party names, then, by priority: more of the client's biggest names,
// the open screen's title and section ("screen", in the body), the firm's words (accounting, GST, TDS, banking and CMA: FIRM_WORDS),
// the firm's client names (always, a client open or not), then the rest while they fit; the ledgers read from
// tally_ledgers for that client's books in the caller's firm only. Hinglish goes as auto with the Hinglish prompt in
// English letters, so Whisper stays in English letters; an answer mostly in Devanagari has its English words put back
// first (names.ts, loanWords: बैलेंस शीट -> balance sheet), then the rest written in English letters (toLatin).
// Names corrected (names.ts): each run of 1-4 words is matched against the client's ledger and party names and the
// firm's client names; replaced only on a confident, unique match; the changes go back as {from, to} for the app to show
// (underlined, with one tap to undo). When some name was near but not sure, one cheap AI call (the routing model of
// FinCom Assistant, under the firm's AI switch and rupee cap) may fix names and the firm's words only; its answer is
// refused when any number or any other word changed. Only those near names go with the words (never the whole list),
// and never words with a PAN, GSTIN, Aadhaar, TAN or phone number.
// Groq's key is the platform's (platform_secrets "groq_api_key", set in Settings > Platform > Keys with admin_set_secret
// as the Claude key is), read with the service role, sent only to Groq. The audio and the words are never stored or
// logged: one usage row only (assistant_log: feature "voice", route the language, ms the audio's length, tools ["ok"] or
// why not, with "names:<count of names corrected>" and "ai:<count>" or "ai:refused" (counts only, never the words), the
// models used, question empty).
// The AI control centre (console phase 4, 27-Oct-2026): before a clip is read, the console's switches for "voice" are
// asked (ai_allowed through ../_shared/ai_policy.ts); off -> 403 kind "ai_off" with "AI for Voice typing is switched off
// by FinCom" (the app keeps the browser's words and says so). The usage request is not an AI call and is not asked.
// Per-firm daily cap (security review 27-Oct-2026, F9: one firm could use up the platform's shared Groq allowance and
// stop voice typing and subtitles for every firm): before Groq is called, the firm's seconds today (India's day) are
// summed from assistant_log, voice typing ("voice") and call subtitles ("call_subs") together, rows where Groq was
// called; at FIRM_DAY_SECS or more the answer is 429 kind "limit" (the app then keeps the browser's own words, as for
// Groq's own 429). The seconds logged are Groq's own measure of the clip (verbose_json "duration"), never less than the
// secs the app sent, so a wrong secs cannot hide a long clip.
// FinCom's own Mumbai server first (next-oss-tinyasr, the owner, 1-Jan-2027: the voice stays in India, no per-minute
// cost, no waits at Groq's free limits): with the function secrets FINCOM_ASR_URL and FINCOM_ASR_KEY set, the clip, the
// language (hi, en or auto: that server hears en, hi, ur as hi, or mr itself, anything else refused) and the names as
// hints (the firm's words, the client's names, the firm's clients; at most ASR_HINTS) go to TinyASR there (server/ml-asr)
// with a short timeout (asrTimeoutMs); on a timeout, an error, a refusal, busy, a bad or empty answer the same clip goes
// to Groq as before (the firm's Groq minutes are checked only then; rows Mumbai answered, tools "asr:mumbai", never count toward them, even
// with the AI name step's call). Unreachable once: skipped for ASR_SKIP_MS in this instance ("mumbai:skipped").
// The names are corrected the same way for either. The usage row's tools say "asr:mumbai", or "mumbai:<why>" and
// "asr:groq"; models "tinyasr-mumbai" or Whisper's. The console's model "whisper-groq" for "voice" (migration 311)
// skips Mumbai. Meeting transcripts (video-calls, verbose=1) come the same way: language is the one Mumbai heard.
import { corsFor } from "../_shared/cors.ts";
import { clientGate, firmGate, viaRest } from "../_shared/firmgate.ts";   // the console's switches (migration 118); sub-users (286)
import { aiPolicy, refusal } from "../_shared/ai_policy.ts";
import { arabicShare, checkAiFix, correctNames, devanagariShare, diffWords, FIRM_ALIASES, hinglishLatin, Name } from "./names.ts";
import { costUsd, HAIKU } from "../assistant/models.ts";
import { ID_PATTERNS } from "../assistant/mask.ts";
import { whisperLang } from "../../app/src/calls/rules.js";

export type Env = (k: string) => string | undefined;
export type Deps = { env: Env, fetch: typeof fetch };

export const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
export const MODEL = "whisper-large-v3-turbo";       // a long clip, and when large-v3 is at its limit
export const MODEL_FULL = "whisper-large-v3";        // a clip under FULL_SECS: the full model, the clearest
export const FULL_SECS = 60;     // up to this long (and the function takes no longer clip): the full model
export const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
// FinCom's own Mumbai server first (next-oss-tinyasr, the owner, 1-Jan-2027: the voice stays in India, no per-minute cost,
// no Groq waits): TinyASR (server/ml-asr) at the function secrets FINCOM_ASR_URL and FINCOM_ASR_KEY; both unset: Groq as before
export const ASR_MODEL = "tinyasr-mumbai";
export const ASR_SKIP = "whisper-groq";      // the console's choice for "voice" (migration 311): Groq only
export const ASR_HINTS = 300;                // at most this many names and words go as hints
// unreachable (a timeout, a network error, the proxy's 502/504): this instance skips Mumbai this long, so each clip does
// not wait out the timeout again (fetch has no separate connect timeout); busy or a refusal does not skip
export const ASR_SKIP_MS = 60_000;
const UNREACHABLE = new Set(["timeout", "error", "502", "504"]);
const MAX_BYTES = 5 * 1024 * 1024, MAX_SECS = 60;
// short: Mumbai's CPU takes ~1 s for a 6 s clip and ~6 s for 57 s (measured, 1-Jan-2027); Groq then still has its 45 s
export const asrTimeoutMs = (secs: number) => Math.min(25_000, 5_000 + Math.round((secs > 0 ? secs : MAX_SECS) * 350));
const LANGS = new Set(["hi", "en", "auto"]);
// what the recorder sends -> the file name Groq is given (Safari's mp4/aac as m4a)
const TYPES: Record<string, string> = {
  "audio/webm": "webm", "video/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "video/mp4": "m4a", "audio/x-m4a": "m4a", "audio/m4a": "m4a",
  "audio/aac": "m4a", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav",
};
// the firm's words, the most said first (a full prompt keeps the first; those already in the sample sentence cost nothing):
// Tally and its entries, GST and TDS, then banking and CMA (credit monitoring arrangement) words, then the rest
export const FIRM_WORDS = ["Tally", "GST", "GSTR-1", "GSTR-3B", "TDS", "voucher", "ledger", "lakh", "crore", "rupees",
  "CMA", "MPBF", "DSCR", "TOL/TNW", "drawing power", "working capital", "cash credit", "term loan", "projected balance sheet",
  "GSTR-2B", "2B", "ITC", "26AS", "Form 16A", "e-way bill", "Day Book", "journal", "debit note", "credit note", "depreciation",
  "provision", "TCS", "invoice", "balance sheet", "trial balance", "stock statement", "bank reconciliation", "sundry debtors",
  "sundry creditors", "overdraft", "current ratio", "net worth", "ITR", "194C", "194J", "26Q"];
// Whisper reads at most 224 tokens of the prompt (a longer one loses its start); a margin for a count that is a guess
export const PROMPT_TOKENS = 215;
// a cautious count of Whisper's tokens (byte pairs; checked against Whisper's own multilingual tokenizer, 14-Nov-2026: a
// prompt of names and the firm's words counted 213-215 here was 153-179 there): a run of capitals 3 for every 4 (GST 2, MPBF 3),
// another run of English letters one for every 3 (names split more than words), digits one for every 2, a mark one, a
// letter of another script (Devanagari: 3 bytes) 2
export function tokensOf(s: string): number {
  let n = 0;
  for (const m of String(s || "").matchAll(/[A-Za-z]+|[0-9]+|\s+|[^]/gu)) {
    const t = m[0];
    if (/^\s/.test(t)) continue;
    n += /^[A-Z]{2,}$/.test(t) ? Math.ceil(t.length * 3 / 4) : /^[A-Za-z]/.test(t) ? Math.ceil(t.length / 3) : /^[0-9]/.test(t) ? Math.ceil(t.length / 2) : t.charCodeAt(0) < 128 ? 1 : 2;
  }
  return n;
}
// the open screen's title and section ("screen" in the body, from the app): its words only; never an identifier (PAN,
// GSTIN, ... in either case), an email, an amount (₹, Rs, INR, digits with commas, 2.5L, 3Cr) or an account number,
// masked (XXXX1234, ****1234) or long; at most 6 phrases of 40 characters
const isId = (w: string) => [w, w.toUpperCase()].some((x) => ID_PATTERNS.some(([, re]) => { re.lastIndex = 0; const hit = re.test(x); re.lastIndex = 0; return hit; }));
const AMOUNT = /₹|^(rs|inr)\b|^\d[\d,]*,\d|^\d[\d,.]*\s*(l|lac|lacs|lakhs?|cr|crs?|crores?|k|m)$/i;
const MASKED = /[x*•#]{2,}[-\s]?\d|\d[-\s]?[x*•#]{2,}|^[x*•#]{3,}$/i;
const UNIT = /^(l|lac|lacs|lakhs?|cr|crs?|crores?|\/-)$/i;
export function screenPhrases(raw: string | null): string[] {
  const out: string[] = [];
  for (const part of String(raw || "").slice(0, 160).split(/\s*(?:·|›|»|\||>|\n)\s*/)) {
    let after = false;   // a word right after an amount ("2.5 Cr", "Rs 500")
    const words = part.split(/\s+/).filter((w) => {
      const t = w.replace(/^[(\[]+|[)\],.:;]+$/g, "");
      const money = AMOUNT.test(t) || (after && (/^\d/.test(t) || UNIT.test(t)));
      const drop = !t || money || isId(t) || /@/.test(t) || MASKED.test(t) || /[0-9]{5,}/.test(t) || (/\d/.test(t) && /[.,]/.test(t));
      after = money || /^\d[\d,.]*$/.test(t) || /^(rs\.?|inr|₹)$/i.test(t);
      return !drop;
    }).map((w) => w.replace(/[^\p{L}\p{N}&/.-]+/gu, "")).filter((w) => /\p{L}/u.test(w));
    const p = words.join(" ").slice(0, 40).trim();
    if (p && !out.some((x) => x.toLowerCase() === p.toLowerCase())) out.push(p);
    if (out.length >= 6) break;
  }
  return out;
}
export const FIRM_DAY_SECS = 120 * 60;   // 120 minutes of audio a firm a day
export const FIRM_CAP_TEXT = "Today's voice-typing limit for your firm is used up; typing still works.";
// the start of today in India (UTC+05:30), as an ISO time
export function istDayStart(now = Date.now()): string {
  const day = new Date(now + 330 * 60_000).toISOString().slice(0, 10);
  return new Date(Date.parse(day + "T00:00:00Z") - 330 * 60_000).toISOString();
}

export type Style = "hinglish" | "en" | "hi" | "list";
const BANK = /\bbank\b/i, PARTY = /sundry|debtor|creditor|customer|supplier|vendor/i;
const DEVA = /[\u0900-\u097F]/;
// what else goes in the prompt: the open screen's title and section, the firm's client names
export type More = { screen?: string[], clients?: string[] };
// the words prompt: a short sample sentence in the chosen style (none for "list"), made of the client's own names and the
// firm's words, then the rest by priority while they fit in PROMPT_TOKENS: first each group to its share of what the
// sentence leaves (the client's biggest names a quarter, the screen's words a tenth, the firm's words two fifths, the
// firm's clients a quarter), then whatever is left of the client's names, the firm's clients, the firm's words and the
// screen. Written in a fixed order: the sentence, the firm's words, the screen, the names, the clients.
// Hinglish and English: names in English letters only.
export function buildPrompt(names: Name[], style: Style = "list", more: More = {}): string {
  const seen = new Set<string>();
  const clean = (raw: unknown) => String(raw || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const fits = (n: string) => n && /[a-z\u0900-\u097F]{2}/i.test(n) && (style === "list" || style === "hi" || !DEVA.test(n));
  const list: { name: string, group: string }[] = [];
  for (const raw of names) {
    const n = clean(typeof raw === "string" ? raw : raw && raw.name), k = n.toLowerCase();
    if (!fits(n) || seen.has(k)) continue;
    seen.add(k); list.push({ name: n, group: typeof raw === "string" ? "" : String(raw.group || "") });
  }
  // the sample sentence: the client (the first name), a bank, a party
  let head = "";
  const used = new Set<string>();
  if (style !== "list") {
    const take = (f: (x: { name: string, group: string }) => boolean) => { const x = list.find((y) => !used.has(y.name) && f(y)); if (x) used.add(x.name); return x ? x.name : ""; };
    const client = take(() => true), bank = take((x) => BANK.test(x.name)), party = take((x) => PARTY.test(x.group)) || take((x) => !BANK.test(x.name));
    head = {
      hinglish: (client || "Client") + " ke liye " + (bank || "bank") + " se " + (party || "party") + " ko 1 lakh 25 hazaar rupees ka payment, TDS 194J kata, GSTR-1 aur GSTR-3B file karna hai, Tally mein voucher entry karo.",
      en: "For " + (client || "the client") + ", a payment of 1 lakh 25 thousand rupees from " + (bank || "the bank") + " to " + (party || "the party") + ", TDS 194J deducted; file GSTR-1 and GSTR-3B, and pass the voucher entry in Tally.",
      hi: (client || "क्लाइंट") + " के लिए " + (bank || "बैंक") + " से " + (party || "पार्टी") + " को 1 लाख 25 हज़ार rupees का payment, TDS 194J कटा, GSTR-1 और GSTR-3B file करना है, Tally में voucher entry करो।",
    }[style];
  }
  const inHead = head.toLowerCase();
  const fresh = (w: string) => { const k = w.toLowerCase(); if (!w || seen.has(k + "\u0000") || (head && new RegExp("(^|[^a-z0-9])" + k.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&") + "($|[^a-z0-9])").test(inHead))) return false; seen.add(k + "\u0000"); return true; };
  let total = tokensOf(head);
  const left = Math.max(0, PROMPT_TOKENS - total);
  // the groups, by priority, each with its first share of the budget
  const groups: { items: string[], cap: number, got: string[], used: number }[] = [
    { items: list.filter((x) => !used.has(x.name)).map((x) => x.name), cap: left * 0.25, got: [], used: 0 },           // 0: the client's names
    { items: (more.screen || []).map(clean).filter((x) => x && (style !== "en" && style !== "hinglish" || !DEVA.test(x))), cap: left * 0.1, got: [], used: 0 },   // 1: the screen
    { items: FIRM_WORDS.slice(), cap: left * 0.4, got: [], used: 0 },                                               // 2: the firm's words
    { items: (more.clients || []).map(clean).filter((x) => fits(x) && !seen.has(x.toLowerCase())), cap: left * 0.25, got: [], used: 0 },   // 3: the firm's clients
  ];
  const room = (g: typeof groups[0], capped: boolean) => {
    const rest: string[] = [];
    for (const w of g.items) {
      const t = tokensOf(w) + 1;      // and its comma
      if (total + t > PROMPT_TOKENS || (capped && g.used + t > g.cap)) { rest.push(w); continue; }
      if (!fresh(w)) continue;
      g.got.push(w); g.used += t; total += t;
    }
    g.items = rest;
  };
  for (const g of groups) room(g, true);
  for (const i of [0, 3, 2, 1]) room(groups[i], false);
  const body = [...groups[2].got, ...groups[1].got, ...groups[0].got, ...groups[3].got].join(", ");
  return ((head ? head + (body ? " " : "") : "") + body + (body ? "." : "")).trim();
}

// the optional AI step: only names and the firm's words; the answer is the corrected words alone
export const AI_SYSTEM = "You correct a speech-to-text transcript for an Indian accountant. The person speaks Hinglish, Hindi or English. " +
  "Fix only misheard names (use the candidate names given, spelled exactly as given) and misheard accounting words (Tally, GST, GSTR-1, GSTR-3B, TDS, TCS, ledger, voucher, invoice, lakh, crore). " +
  "Never change, add or remove a number, an amount or a date, never translate, never rephrase, never change the meaning, and keep the script as it is. " +
  "When unsure, leave the word as it is. Reply with the corrected transcript only, nothing else.";

export function handler(deps: Deps & { now?: () => number }) {
  const env = deps.env, doFetch = deps.fetch, now = deps.now || Date.now;
  const URL_ = String(env("SUPABASE_URL") || "").replace(/\/+$/, ""), SERVICE = String(env("SUPABASE_SERVICE_ROLE_KEY") || ""), ANON = String(env("SUPABASE_ANON_KEY") || "");
  const rest = async (path: string, token: string, init: RequestInit = {}) => {
    const r = await doFetch(URL_ + path, { ...init, headers: { apikey: token === SERVICE ? SERVICE : ANON, Authorization: "Bearer " + token, "Content-Type": "application/json", ...(init.headers || {}) } });
    const t = await r.text();
    let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
    if (!r.ok) throw Object.assign(new Error((j && (j.message || j.error)) || ("HTTP " + r.status)), { status: r.status });
    return j;
  };
  const rpc = (fn: string, args: Record<string, unknown>, token: string) => rest("/rest/v1/rpc/" + fn, token, { method: "POST", body: JSON.stringify(args) });
  const secret = async (name: string) => { try { const k = (await rest("/rest/v1/platform_secrets?select=value&name=eq." + name, SERVICE)) as any[]; return String((k && k[0] && k[0].value) || ""); } catch { return ""; } };
  const groqKey = () => secret("groq_api_key");
  const policy = aiPolicy((fn, args) => rpc(fn, args, SERVICE));
  // one Groq call; -> the Response, or null when Groq could not be reached
  const groq = async (key: string, model: string, audio: BlobPart, ext: string, type: string, lang: string, prompt: string, verbose = false) => {
    const form = new FormData();
    form.append("file", new File([audio], "clip." + ext, { type: type === "video/webm" ? "audio/webm" : type }));
    form.append("model", model);
    form.append("temperature", "0");
    form.append("response_format", "verbose_json");     // always: its "duration" is the seconds counted against the firm's cap
    if (lang !== "auto") form.append("language", lang);
    form.append("prompt", prompt);
    try { return await doFetch(GROQ_URL, { method: "POST", headers: { Authorization: "Bearer " + key }, body: form, signal: AbortSignal.timeout(45_000) }); }
    catch { return null; }
  };

  // one call to FinCom's Mumbai server -> {text, lang, secs} or {why} (the reason it is not used: timeout, error, the status, bad, empty)
  const ASR_URL = String(env("FINCOM_ASR_URL") || "").replace(/\/+$/, ""), ASR_KEY = String(env("FINCOM_ASR_KEY") || "");
  let asrDownUntil = 0;
  const mumbai = async (audio: Uint8Array<ArrayBuffer>, type: string, lang: string, secs: number, hints: string[]): Promise<{ text?: string, lang?: string, secs?: number, why?: string }> => {
    // the hints as base64 of UTF-8, one a line, within 24,000 bytes (the server reads at most 32 KB of base64)
    let bin = "";
    for (const h of hints) {
      let one = ""; for (const b of new TextEncoder().encode((bin ? "\n" : "") + h)) one += String.fromCharCode(b);
      if (bin.length + one.length > 24_000) break;
      bin += one;
    }
    const b64 = btoa(bin);
    let r: Response;
    try {
      r = await doFetch(ASR_URL + "/asr?lang=" + lang, { method: "POST", body: audio, signal: AbortSignal.timeout(asrTimeoutMs(secs)),
        headers: { "X-Asr-Key": ASR_KEY, "Content-Type": type === "video/webm" ? "audio/webm" : type, ...(b64 ? { "X-Asr-Phrases": b64 } : {}) } });
    } catch (e) { return { why: (e as Error)?.name === "TimeoutError" ? "timeout" : "error" }; }
    if (!r.ok) { await r.body?.cancel(); return { why: String(r.status) }; }
    const j: any = await r.json().catch(() => null);
    if (!j || j.ok !== true || typeof j.text !== "string") return { why: "bad" };
    const text = j.text.replace(/\s+/g, " ").trim();
    return text ? { text, lang: String(j.lang || "").slice(0, 12), secs: Math.max(0, Number(j.secs) || 0) } : { why: "empty" };
  };

  return async (req: Request): Promise<Response> => {
    const cors = corsFor(req);
    const reply = (code: number, body: unknown) => new Response(JSON.stringify(body), { status: code, headers: { ...cors, "Content-Type": "application/json" } });
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return reply(405, { ok: false, error: "POST only" });
    const t0 = Date.now();
    const drop = async () => { try { await req.body?.cancel(); } catch { /* already read */ } };
    // who: as fincom-assistant
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!jwt || jwt === ANON) { await drop(); return reply(401, { ok: false, kind: "auth", error: "Sign in to the firm account first." }); }
    let user: any;
    try { user = await rest("/auth/v1/user", jwt); } catch { await drop(); return reply(401, { ok: false, kind: "auth", error: "Sign in again." }); }
    if (!user?.id) { await drop(); return reply(401, { ok: false, kind: "auth", error: "Sign in again." }); }
    try { if ((await rpc("mfa_ok", {}, jwt)) !== true) { await drop(); return reply(403, { ok: false, kind: "mfa", error: "Finish the two-step sign-in first." }); } }
    catch { await drop(); return reply(403, { ok: false, kind: "mfa", error: "Finish the two-step sign-in first." }); }
    const mem = (await rest("/rest/v1/members?select=firm_id,role,active&user_id=eq." + encodeURIComponent(user.id), SERVICE).catch(() => [])) as any[];
    const member = (mem || []).find((m) => m.active);
    if (!member) { await drop(); return reply(403, { ok: false, kind: "firm", error: "This account is not part of a firm." }); }
    const firm = String(member.firm_id);
    // console phase 1b: a paused firm is read-only (its usage is kept with the service role, which skips can_write())
    { const gate = await firmGate(viaRest(rest, SERVICE), firm); if (gate) { await drop(); return reply(gate.status, { ok: false, kind: "paused", reason: gate.reason, error: gate.error }); } }
    const setRows = await rest("/rest/v1/assistant_settings?select=enabled&firm_id=eq." + firm, SERVICE).catch(() => null) as any[] | null;
    if (setRows === null) { await drop(); return reply(503, { ok: false, kind: "other", error: "The firm's setting could not be read; try again in a moment." }); }
    if ((setRows[0] || { enabled: true }).enabled === false) { await drop(); return reply(403, { ok: false, kind: "off", error: "AI help is switched off for your firm." }); }

    const type = String(req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    // the minutes used today (India's day): the firm's, and all firms' for the platform administrator (Groq's free
    // allowance is the platform key's, about 8 hours of audio a day)
    if (type === "application/json") {
      let body: any = null; try { body = await req.json(); } catch { /* below */ }
      if (body?.action !== "usage") return reply(400, { ok: false, error: "Unknown request" });
      const since = istDayStart(now());
      const sum = (rows: any[]) => Math.round((rows || []).reduce((s, r) => s + Number(r.ms || 0), 0) / 1000);
      const q = "/rest/v1/assistant_log?select=firm_id,ms&feature=eq.voice&at=gte." + encodeURIComponent(since);
      try {
        const mine = (await rest(q + "&firm_id=eq." + firm, SERVICE)) as any[];
        const admin = (await rpc("is_superadmin", {}, jwt).catch(() => false)) === true;
        const all = admin ? sum((await rest(q, SERVICE)) as any[]) : undefined;
        return reply(200, { ok: true, firm_secs: sum(mine), all_secs: all, key: !!(await groqKey()) });
      } catch { return reply(503, { ok: false, kind: "other", error: "The minutes used could not be read." }); }
    }

    // the console's switches (FinCom's), before the clip is read or anything is sent
    const allowed = await policy.aiAllowed(firm, "voice");
    if (!allowed.ok) { await drop(); const no = refusal(allowed); return reply(no.status, no.body); }

    // the clip: the body itself, or (the app) multipart with the clip as "audio" and the screen's words as "screen"
    const multi = type === "multipart/form-data";
    if (!multi && !TYPES[type]) { await drop(); return reply(415, { ok: false, kind: "type", error: "Send the recording as webm, ogg, mp4 or wav." }); }
    const u = new URL(req.url);
    const lang = String(u.searchParams.get("lang") || "auto").toLowerCase();
    const verbose = u.searchParams.get("verbose") === "1";
    const latin = u.searchParams.get("latin") === "1" && lang === "auto" && !verbose;       // Hinglish: the words in English letters
    if (!LANGS.has(lang)) { await drop(); return reply(400, { ok: false, kind: "lang", error: "The language must be hi, en or auto." }); }
    const secs = Math.max(0, Number(u.searchParams.get("secs")) || 0);
    if (secs > MAX_SECS) { await drop(); return reply(413, { ok: false, kind: "length", error: "A clip may be at most 60 seconds." }); }
    if (Number(req.headers.get("Content-Length") || 0) > MAX_BYTES + (multi ? 16_384 : 0)) { await drop(); return reply(413, { ok: false, kind: "size", error: "A clip may be at most 5 MB." }); }
    let audio: Uint8Array<ArrayBuffer>, atype = type, screenRaw = "";
    if (multi) {
      let form: FormData;
      try { form = await req.formData(); } catch { return reply(400, { ok: false, kind: "empty", error: "No audio was sent." }); }
      const f = form.get("audio");
      if (!f || typeof f === "string") return reply(400, { ok: false, kind: "empty", error: "No audio was sent." });
      atype = String(f.type || "").split(";")[0].trim().toLowerCase();
      if (!TYPES[atype]) return reply(415, { ok: false, kind: "type", error: "Send the recording as webm, ogg, mp4 or wav." });
      if (f.size > MAX_BYTES) return reply(413, { ok: false, kind: "size", error: "A clip may be at most 5 MB." });
      audio = new Uint8Array(await f.arrayBuffer());
      const sc = form.get("screen");
      screenRaw = typeof sc === "string" ? sc.slice(0, 400) : "";
    } else audio = new Uint8Array(await req.arrayBuffer());
    const ext = TYPES[atype];
    if (audio.length > MAX_BYTES) return reply(413, { ok: false, kind: "size", error: "A clip may be at most 5 MB." });
    if (!audio.length) return reply(400, { ok: false, kind: "empty", error: "No audio was sent." });
    // the client: one of the firm's (read as the user: row-level security)
    const clientId = u.searchParams.get("client") ? String(u.searchParams.get("client")).slice(0, 120) : null;
    const names: Name[] = [], firmClients: string[] = [];
    const screen = screenPhrases(screenRaw);
    if (clientId) {
      // sub-users (PLAN §2): the client's ledger names are read with the service role below
      const cg = await clientGate(viaRest(rest, SERVICE), user.id, clientId);
      if (cg) return reply(cg.status, { ok: false, kind: "client", reason: cg.reason, error: cg.error });
      const c = (await rest("/rest/v1/clients?select=id,name,deleted&id=eq." + encodeURIComponent(clientId), jwt).catch(() => [])) as any[];
      if (!c || !c.length || c[0].deleted) return reply(403, { ok: false, kind: "client", error: "This client is not one of your firm's." });
      names.push(String(c[0].name || ""));
    }
    // the firm's clients (read as the user: row-level security), for the names said: always, a client open or not
    try { for (const x of ((await rest("/rest/v1/clients?select=name&deleted=not.is.true&limit=2000", jwt)) as any[] || [])) firmClients.push(String(x.name || "")); } catch { /* the client's own names */ }
    // its ledgers and parties, the biggest first (the caller's firm only; never a deleted or merged one)
    if (clientId) {
      try {
        const books = ((await rest("/rest/v1/tally_books?select=book_id&firm_id=eq." + firm + "&client_id=eq." + encodeURIComponent(clientId), SERVICE)) as any[] || []).map((b) => String(b.book_id)).filter((b) => /^[0-9a-f-]{36}$/i.test(b));
        if (books.length) {
          const ls = (await rest("/rest/v1/tally_ledgers?select=name,primary_group,open&firm_id=eq." + firm + "&book_id=in.(" + books.join(",") + ")&deleted_at=is.null&merged_into=is.null&limit=5000", SERVICE)) as any[] || [];
          ls.sort((a, b) => Math.abs(Number(b.open) || 0) - Math.abs(Number(a.open) || 0));
          for (const l of ls) names.push({ name: String(l.name || ""), group: String(l.primary_group || "") });
        }
      } catch { /* the firm's words alone */ }
    }
    // the usage row: no words, only what happened (counts)
    // heard: Groq's seconds (all its answered calls), counted against the firm's day
    let heard = 0;
    const log = (status: string[], models: string[], calls: number, costInr = 0) => rest("/rest/v1/assistant_log", SERVICE, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
      firm_id: firm, user_id: user.id, client_id: clientId, question: "", tools: status, calls, ms: Math.round(Math.max(Math.min(secs, MAX_SECS), Math.min(heard, 3600)) * 1000),
      feature: "voice", route: lang, models, ...(costInr ? { cost_inr: costInr } : {}) }) }).catch(() => null);

    // FinCom's Mumbai server first (not when the console chose Groq only); on any failure the same clip goes to Groq
    const style: Style = latin ? "hinglish" : lang === "en" ? "en" : lang === "hi" ? "hi" : "list";
    const via: string[] = [];       // which one answered, and why Mumbai did not (the usage row: never the words)
    let text = "", model = "", heardLang = "", key = "", prompt = "";
    if (ASR_URL.startsWith("https://") && ASR_KEY && allowed.model !== ASR_SKIP) {   // the key and the voice over https only
      // the hints, by priority: the firm's words, the client's biggest names, the firm's clients, the client's other names
      const own = names.map((n) => typeof n === "string" ? n : n.name);
      const hints = [...new Set([...FIRM_WORDS, ...own.slice(0, 150), ...firmClients, ...own.slice(150)]
        .map((n) => String(n || "").replace(/\s+/g, " ").trim().slice(0, 80)).filter((n) => n.length > 1))].slice(0, ASR_HINTS);
      const m = now() < asrDownUntil ? { why: "skipped" } as { text?: string, lang?: string, secs?: number, why?: string } : await mumbai(audio, atype, lang, secs, hints);
      if (m.why && UNREACHABLE.has(m.why)) asrDownUntil = now() + ASR_SKIP_MS;
      if (m.text) { text = m.text; model = ASR_MODEL; heardLang = m.lang || ""; heard += m.secs || 0; via.push("asr:mumbai"); }
      else via.push("mumbai:" + m.why, "asr:groq");
    }
    if (!model) {
      // the firm's seconds today (voice typing and call subtitles, rows where Groq was called), before Groq is called
      try {
        // rows Mumbai answered never count (their calls may be the AI name step's alone)
        const used = (await rest("/rest/v1/assistant_log?select=ms&feature=in.(voice,call_subs)&calls=gte.1&or=" + encodeURIComponent("(tools.is.null,tools.not.cs.{asr:mumbai})") + "&firm_id=eq." + firm + "&at=gte." + encodeURIComponent(istDayStart(now())), SERVICE)) as any[];
        const secsToday = (used || []).reduce((s, r) => s + Number(r.ms || 0), 0) / 1000;
        if (secsToday >= FIRM_DAY_SECS) { await log(["firm_cap", ...via], [], 0); return reply(429, { ok: false, kind: "limit", scope: "firm", error: FIRM_CAP_TEXT }); }
      } catch { return reply(503, { ok: false, kind: "other", error: "Clearer listening could not check today's minutes; try again in a moment." }); }

      key = await groqKey();
      if (!key) { await log(["nokey", ...via], [MODEL], 0); return reply(503, { ok: false, kind: "nokey", error: "Clearer listening is not set up yet." }); }
      prompt = buildPrompt(names, style, { screen, clients: firmClients });
      // the full model for a short clip; turbo for a long one, or when the full model is at its limit
      model = secs > 0 && secs <= FULL_SECS ? MODEL_FULL : MODEL;
      let r = await groq(key, model, audio, ext, atype, lang, prompt, verbose);
      // a prompt Groq refuses (400: too long by its own count): the clip once more with the sample sentence alone
      if (r && r.status === 400) { await r.body?.cancel(); prompt = buildPrompt([], style); r = await groq(key, model, audio, ext, atype, lang, prompt, verbose); }
      if (r && r.status === 429 && model === MODEL_FULL) { await r.body?.cancel(); model = MODEL; r = await groq(key, model, audio, ext, atype, lang, prompt, verbose); }
      if (!r) { await log(["error", ...via], [model], 1); return reply(502, { ok: false, kind: "error", error: "Clearer listening could not be reached." }); }
      if (r.status === 429) { await r.body?.cancel(); await log(["limit", ...via], [model], 1); return reply(429, { ok: false, kind: "limit", error: "Today's limit for clearer listening is reached." }); }
      const j: any = await r.json().catch(() => null);
      if (r.ok && j) heard += Math.max(0, Number(j.duration) || 0);
      if (!r.ok || !j || typeof j.text !== "string") { await log(["error", ...via], [model], 1); return reply(502, { ok: false, kind: "error", error: "Clearer listening did not answer (" + r.status + ")." }); }
      text = j.text.replace(/\s+/g, " ").trim();
      heardLang = j.language;
    }
    const tools = ["ok", ...via];
    // Hinglish taken for Urdu (Whisper's own guess; the two sound alike): heard once more as Hindi; the first words stay
    // when that call fails
    if (latin && model !== ASR_MODEL && arabicShare(text) > 0.5) {
      const r2 = await groq(key, model, audio, ext, atype, "hi", prompt);
      const j2: any = r2 && r2.ok ? await r2.json().catch(() => null) : (await r2?.body?.cancel(), null);
      if (j2) heard += Math.max(0, Number(j2.duration) || 0);
      if (j2 && typeof j2.text === "string" && j2.text.trim()) { text = j2.text.replace(/\s+/g, " ").trim(); tools.push("urdu:hi"); }
      else tools.push("urdu:kept");
    }
    // Hinglish: an answer mostly in Devanagari, in English letters
    if (latin && devanagariShare(text) > 0.5) { text = hinglishLatin(text); tools.push("latin"); }
    // the names said, made right (deterministic)
    const all: Name[] = [...names, ...firmClients];
    const fixed = correctNames(text, all);
    let changes = fixed.changes;
    text = fixed.text;
    tools.push("names:" + changes.length);
    const models = [model];
    let calls = model === ASR_MODEL ? 0 : 1, costInr = 0;   // calls: Groq's and the AI step's
    // the optional AI step: some name near but not sure, the firm's AI switch on (checked above), within its rupee cap
    if (fixed.doubts.length && !ID_PATTERNS.some(([, re]) => { re.lastIndex = 0; const hit = re.test(text); re.lastIndex = 0; return hit; })) {
      const ai = await aiFix(text, fixed.doubts);
      if (ai.called) { calls++; models.push(HAIKU); costInr = ai.inr; }
      if (ai.text !== null) {
        const more = diffWords(text, ai.text);
        text = ai.text; changes = [...changes, ...more];
        tools.push("ai:" + more.length);
      } else if (ai.called) tools.push("ai:refused");
    }
    await log(tools, models, calls, costInr);
    return reply(200, { ok: true, text, changes, model, ms: Date.now() - t0, ...(verbose ? { language: whisperLang(heardLang) } : {}) });

    // one cheap call: the words and the near names -> the corrected words, or null (refused, failed, over the cap)
    async function aiFix(words: string, near: string[]): Promise<{ text: string | null, called: boolean, inr: number }> {
      const none = { text: null, called: false, inr: 0 };
      const ckey = await secret("claude_api_key");
      if (!ckey) return none;
      const cap = await rpc("asst_cap_take", { p_firm: firm, p_n: 1 }, SERVICE).catch(() => null);
      if (!cap?.ok) return none;
      let msg: any;
      try {
        const res = await doFetch(ANTHROPIC_URL, { method: "POST", headers: { "x-api-key": ckey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
          body: JSON.stringify({ model: HAIKU, max_tokens: 600, system: AI_SYSTEM,
            messages: [{ role: "user", content: "Candidate names:\n" + near.map((n) => "- " + n).join("\n") + "\n\nTranscript:\n" + words }] }),
          signal: AbortSignal.timeout(10_000) });
        msg = await res.json().catch(() => null);
        if (!res.ok || !msg) return { ...none, called: true };
      } catch { return { ...none, called: true }; }
      const usd = costUsd(HAIKU, msg.usage || {});
      const added = await rpc("asst_cost_add", { p_firm: firm, p_feature: "voice_names", p_cost_usd: usd, p_in: msg.usage?.input_tokens || 0, p_out: msg.usage?.output_tokens || 0,
        p_cache_read: msg.usage?.cache_read_input_tokens || 0, p_cache_write: msg.usage?.cache_creation_input_tokens || 0 }, SERVICE).catch(() => null);
      const inr = Number(added?.inr || 0);
      const out = String((msg.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("")).replace(/\s+/g, " ").trim();
      const check = checkAiFix(words, out, [...near, ...Object.values(FIRM_ALIASES)]);
      return { text: check.ok && out !== words ? out : null, called: true, inr };
    }
  };
}

export function main() {
  Deno.serve(handler({ env: (k) => Deno.env.get(k), fetch: (...a) => fetch(...a) }));
}
if (import.meta.main) main();
