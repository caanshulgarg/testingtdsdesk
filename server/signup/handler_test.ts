// deno test server/signup/handler_test.ts   (no network, no Supabase: the services are fakes)
import {
  type AuthUser, CHECK_EMAIL, type Db, type Deps, JITTER_MS, makeHandler, MIN_MS, NEUTRAL, ownFirmId, RateLimiter,
  RESET_SENT, resetRedirect, SIGNUP_CREDIT, TOO_MANY,
} from "./handler.ts";

function assert(c: unknown, msg = "assertion failed"): asserts c { if (!c) throw new Error(msg); }
function eq(a: unknown, b: unknown, msg = "") { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${msg} ${x} !== ${y}`); }

const ADMIN_JWT = "admin-token", OTHER_JWT = "someone-else";
const EXISTING = "owner@firm.test", INVITED = "new.staff@firm.test";

// the firm account in memory: the same unique keys as the real tables (firms.id, members.user_id)
function memDb(now: () => number) {
  const t = {
    firms: new Map<string, { id: string; name: string; balance: number; note: string; createdAt: number }>(),
    members: new Map<string, { user_id: string; firm_id: string; name: string; email: string; role: string; active: boolean }>(),
    credits: [] as { firm_id: string; amount: number; by: string }[],
    marks: new Map<string, string>(),
    admins: new Set<string>(["admin-1"]),
    after: [] as string[],
    failCredit: 0,                       // the next n credit writes fail (a crash part-way)
    startCredit: 10000 as number | "fail",   // the console's Settings > Billing start credit, in rupees
  };
  // every call gives way once, as a network round trip does, so calls made together interleave
  const hop = () => new Promise((r) => setTimeout(r, 0));
  const db: Db = {
    memberOf: async (uid) => { await hop(); return t.members.get(uid)?.firm_id ?? null; },
    memberEmailElsewhere: async (email, uid) => { await hop(); return [...t.members.values()].some((m) => m.email === email && m.user_id !== uid); },
    isPlatformAdmin: async (uid) => { await hop(); return t.admins.has(uid); },
    firm: async (id) => { await hop(); const f = t.firms.get(id); return f ? { createdAt: f.createdAt, balance: f.balance } : null; },
    startCredit: async () => { await hop(); if (t.startCredit === "fail") throw new Error("no such function"); return t.startCredit as number; },
    insertFirm: async (row) => { await hop(); if (t.firms.has(row.id)) return false; t.firms.set(row.id, { ...row, createdAt: now() }); return true; },
    deleteFirm: async (id) => { await hop(); t.firms.delete(id); },
    insertMember: async (row) => { await hop(); if (t.members.has(row.user_id)) return false; t.members.set(row.user_id, { ...row }); return true; },
    hasOpeningCredit: async (firmId) => { await hop(); return t.credits.some((c) => c.firm_id === firmId); },
    insertOpeningCredit: async (firmId, amount, by) => { await hop(); if (t.failCredit > 0) { t.failCredit--; throw new Error("network"); } t.credits.push({ firm_id: firmId, amount, by }); },
    afterCreate: async (firmId) => { await hop(); t.after.push(firmId); },
    markUser: async (u, firmId) => { await hop(); t.marks.set(u.id, firmId); },
  };
  return { t, db };
}

// the signed-in people of the provision tests, by token
const people: Record<string, AuthUser> = {
  "tok-new": { id: "u-new", email: "asha@new.test", confirmed: true, name: "Asha Rao", firm: "Rao & Co", provider: "email", signupFirm: null },
  "tok-unconf": { id: "u-unconf", email: "late@new.test", confirmed: false, name: "Late", firm: "Late & Co", provider: "email", signupFirm: null },
  "tok-google": { id: "u-g", email: "ravi@gmail.test", confirmed: true, name: "Ravi Kumar", firm: "", provider: "google", signupFirm: null },
  "tok-azure-noname": { id: "u-az", email: "meera@outlook.test", confirmed: true, name: "", firm: "", provider: "azure", signupFirm: null },
  "tok-invited": { id: "u-inv", email: INVITED, confirmed: true, name: "New Staff", firm: "", provider: "google", signupFirm: null },
  "tok-invited-other-login": { id: "u-inv-2", email: INVITED, confirmed: true, name: "New Staff", firm: "", provider: "azure", signupFirm: null },
  "tok-admin": { id: "admin-1", email: "admin@fincom.test", confirmed: true, name: "Admin", firm: "", provider: "email", signupFirm: null },
};

function fake(over: Partial<Deps> = {}) {
  let clock = 1_000_000;
  const log = { created: [] as any[], links: [] as string[], linkCaptchas: [] as string[], signups: [] as any[], resets: [] as { email: string; redirect: string; captcha: string }[], audits: [] as string[], slept: 0, bg: [] as Promise<unknown>[] };
  const mem = memDb(() => clock);
  // INVITED has an active member row in firm-x whose login (u-inv) was never used
  mem.t.firms.set("firm-x", { id: "firm-x", name: "X & Co", balance: 0, note: "", createdAt: 0 });
  mem.t.members.set("u-inv", { user_id: "u-inv", firm_id: "firm-x", name: "New Staff", email: INVITED, role: "staff", active: true });
  const d: Deps = {
    platformAdmin: async (jwt) => (jwt === ADMIN_JWT ? { userId: "admin-1" } : null),
    // EXISTING has a login that has been used; INVITED was invited and never signed in
    invitePending: async (email) => email === INVITED,
    sendSetPasswordLink: async (email, captcha) => { log.links.push(email); log.linkCaptchas.push(captcha || ""); },
    sendResetLink: async (email, redirect, captcha) => { log.resets.push({ email, redirect, captcha }); return true; },
    auditReset: async (email) => { log.audits.push(email); },
    createFirm: async (_by, f) => { log.created.push(f); return { status: 200, body: { ok: true, firm_id: "f1", email: f.email } }; },
    authSignUp: async (f) => { log.signups.push(f); },
    authUser: async (jwt) => people[jwt] ? { ...people[jwt], signupFirm: mem.t.marks.get(people[jwt].id) ?? null } : null,
    db: mem.db,
    background: (p) => { log.bg.push(p); },
    sleep: async (ms) => { log.slept += ms; clock += ms; },
    now: () => clock,
    random: () => 0.5,
    limits: {
      ip: new RateLimiter(10, 600_000, () => clock), email: new RateLimiter(5, 3_600_000, () => clock),
      link: new RateLimiter(1, 900_000, () => clock), provision: new RateLimiter(30, 600_000, () => clock),
      forgot: new RateLimiter(1, 900_000, () => clock),
    },
    ...over,
  };
  return { d, log, t: mem.t, handler: makeHandler(d), tick: (ms: number) => { clock += ms; } };
}

const post = (body: unknown, opts: { jwt?: string; ip?: string } = {}) =>
  new Request("https://x.test/functions/v1/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": opts.ip || "203.0.113.7", ...(opts.jwt ? { Authorization: "Bearer " + opts.jwt } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const form = (email: string) => ({ firm: "Some Firm", name: "A Person", email, password: "a-long-password-1" });
const read = async (r: Response) => ({ status: r.status, body: await r.json() });
const OK = { status: 200, body: { ok: true, reason: "check_email", message: CHECK_EMAIL } };
const provision = (jwt?: string, ip?: string) => post({ action: "provision" }, { jwt, ip });
const firmCount = (t: ReturnType<typeof memDb>["t"]) => t.firms.size - 1;   // less firm-x

// ---------- the public form: email + password, confirmed by Supabase's link before anything is made ----------

Deno.test("a new email gets 'check your email'; Supabase is asked to sign it up (after the answer); nothing else is made", async () => {
  const { handler, log, t } = fake();
  eq(NEUTRAL, CHECK_EMAIL);
  const r = await read(await handler(post({ ...form(" Nobody@Example.test "), redirect: "https://staging.fincom.live/review/" })));
  eq(r, OK);
  await Promise.all(log.bg);
  eq(log.signups, [{ email: "nobody@example.test", password: "a-long-password-1", name: "A Person", firm: "Some Firm", redirect: "https://staging.fincom.live/review/", challenge: "", captcha: "" }]);
  eq(firmCount(t), 0, "no firm"); eq(t.credits.length, 0, "no credit"); eq(log.created.length, 0); eq(log.links.length, 0);
});

// PKCE (security review of 26-Oct-2026, M1): the app sends the hash of a secret it keeps (code_challenge, S256: 43
// characters of base64url); it goes to Supabase's sign-up, so the email's link signs in only the browser that registered
Deno.test("the form's PKCE challenge goes to Supabase's sign-up; a malformed one is dropped (the same answer)", async () => {
  const CH = "OuddVTA1NIOdoix9lemhkzoLQ6GHGOfcZHnYuakDdMM";
  const { handler, log } = fake();
  eq(await read(await handler(post({ ...form("a@example.test"), redirect: "https://staging.fincom.live/review/#confirmed", challenge: CH }))), OK);
  for (const bad of ["short", CH + "x", CH.slice(0, 42) + "=", "<script>alert(1)</script>" + CH.slice(25), 12345]) {
    eq(await read(await handler(post({ ...form("b" + log.signups.length + "@example.test"), challenge: bad }))), OK, "malformed " + bad);
  }
  await Promise.all(log.bg);
  eq(log.signups[0].challenge, CH); eq(log.signups[0].redirect, "https://staging.fincom.live/review/#confirmed");
  eq(log.signups.slice(1).map((s: any) => s.challenge), ["", "", "", "", ""]);
});

Deno.test("existing, invited and new emails get byte-identical answers (no account enumeration, no 409)", async () => {
  const outs: string[] = [];
  for (const email of ["nobody@example.test", EXISTING, INVITED, "late@new.test"]) {
    const { handler } = fake();
    const r = await handler(post(form(email)));
    outs.push(r.status + " " + await r.text() + " " + JSON.stringify([...r.headers]));
  }
  assert(outs.every((o) => o === outs[0]), "answers differ:\n" + outs.join("\n"));
  assert(outs[0].startsWith("200 "), outs[0]);
});

Deno.test("every public answer waits for the time floor, however fast the lookups were (bad input too)", async () => {
  for (const body of [form("nobody@example.test"), form(EXISTING), form(INVITED), form("NOT AN EMAIL"), { ...form("a@b.test"), password: "x" }]) {
    const { handler, log } = fake();
    await handler(post(body));
    eq(log.slept, MIN_MS + Math.floor(0.5 * JITTER_MS), JSON.stringify(body));
  }
  // a slow lookup is not padded further (the floor is a minimum, from the start of the request)
  const slow = fake();
  const s = makeHandler({ ...slow.d, invitePending: async () => { slow.tick(MIN_MS + 500); return false; } });
  await s(post(form(EXISTING)));
  eq(slow.log.slept, 0);
});

Deno.test("Supabase's sign-up runs after the answer: a slow or failing Auth does not change the answer", async () => {
  const { d, log } = fake();
  const h = makeHandler({ ...d, authSignUp: async () => { throw new Error("User already registered"); } });
  eq(await read(await h(post(form(EXISTING)))), OK);
  await Promise.all(log.bg);    // the failure is swallowed
});

Deno.test("the form's own checks: email, password (10+, letters and digits), firm name; nothing is asked of Supabase", async () => {
  const { handler, log } = fake();
  const bad = [form("bad"), { ...form("a@b.test"), password: "short1" }, { ...form("a@b.test"), password: "onlyletterslong" },
    { ...form("a@b.test"), firm: "x" }, { ...form("a@b.test"), firm: "" }];
  for (const b of bad) { const r = await read(await handler(post(b))); eq(r.status, 400, JSON.stringify(b)); assert(r.body.ok === false && r.body.error); }
  await Promise.all(log.bg);
  eq(log.signups.length, 0); eq(log.links.length, 0);
});

Deno.test("an invited email that never signed in gets a set-password link, not a Supabase sign-up; at most one per window", async () => {
  const { handler, log, t } = fake();
  eq(await read(await handler(post(form(INVITED)))), OK);
  await Promise.all(log.bg);
  eq(log.links, [INVITED]); eq(log.signups.length, 0, "the invite's login is left as the invite made it");
  await read(await handler(post(form(INVITED))));
  await Promise.all(log.bg);
  eq(log.links, [INVITED], "second link inside 15 minutes");
  eq(log.created.length, 0); eq(firmCount(t), 0, "an invite never makes a firm here");
});

Deno.test("an existing (used) login: the same answer, no link, no firm (Supabase sends nothing for a confirmed email)", async () => {
  const { handler, log, t } = fake();
  eq(await read(await handler(post(form(EXISTING)))), OK);
  await Promise.all(log.bg);
  eq(log.links.length, 0); eq(log.created.length, 0); eq(firmCount(t), 0);
});

Deno.test("sign-up never makes a firm or credit, even with credit and plan in the body", async () => {
  const { handler, log, t } = fake();
  const r = await read(await handler(post({ ...form("x@example.test"), credit: 5000, plan: "Gold" })));
  eq(r, OK);
  await Promise.all(log.bg);
  eq(log.created.length, 0); eq(firmCount(t), 0); eq(t.credits.length, 0);
  assert(!("credit" in log.signups[0]) && !("plan" in log.signups[0]), "only email, password, name, firm, redirect go to Auth");
});

Deno.test("a signed-in non-administrator is treated as anyone else", async () => {
  const { handler, log } = fake();
  eq(await read(await handler(post(form("x@example.test"), { jwt: OTHER_JWT }))), OK);
  eq(log.created.length, 0);
});

// ---------- the platform administrator: as in v11 ----------

Deno.test("the platform administrator can create a firm (credit only as given, default 0)", async () => {
  const { handler, log } = fake();
  const r = await read(await handler(post({ firm: "Admin Made", name: "Owner", email: " Owner@New.test ", password: "" }, { jwt: ADMIN_JWT })));
  eq(r, { status: 200, body: { ok: true, firm_id: "f1", email: "owner@new.test" } });
  eq(log.created[0].credit, 0); eq(log.created[0].email, "owner@new.test");
  await handler(post({ firm: "Admin Made 2", email: "o2@new.test", credit: 300 }, { jwt: ADMIN_JWT }));
  eq(log.created[1].credit, 300);
  eq(log.signups.length, 0);
});

Deno.test("the administrator's path checks its inputs", async () => {
  const { handler, log } = fake();
  eq((await handler(post({ firm: "F", email: "bad" }, { jwt: ADMIN_JWT }))).status, 400);
  eq((await handler(post({ firm: "x", email: "a@b.test" }, { jwt: ADMIN_JWT }))).status, 400);
  eq((await handler(post({ firm: "Firm", email: "a@b.test", password: "short" }, { jwt: ADMIN_JWT }))).status, 400);
  eq(log.created.length, 0);
});

Deno.test("an administrator check that throws falls back to the public path", async () => {
  const { d, log } = fake();
  const h = makeHandler({ ...d, platformAdmin: async () => { throw new Error("auth down"); } });
  eq(await read(await h(post(form("x@example.test"), { jwt: ADMIN_JWT }))), OK);
  eq(log.created.length, 0);
});

// ---------- rate limits ----------

Deno.test("rate limit by address: the 11th try in 10 minutes is refused, for any email", async () => {
  const { handler, tick } = fake();
  for (let i = 0; i < 10; i++) eq((await handler(post(form(`n${i}@example.test`)))).status, 200);
  const r = await read(await handler(post(form(EXISTING))));
  eq(r, { status: 429, body: { ok: false, reason: "rate_limited", error: TOO_MANY } });
  eq((await handler(post(form("z@example.test"), { ip: "198.51.100.1" }))).status, 200, "another address");
  tick(10 * 60_000 + 1);
  eq((await handler(post(form("z@example.test")))).status, 200, "after the window");
});

Deno.test("rate limit by email: the 6th try in an hour is refused, from any address; Auth is asked at most 5 times", async () => {
  const { handler, log } = fake();
  for (let i = 0; i < 5; i++) eq((await handler(post(form("same@example.test"), { ip: `192.0.2.${i}` }))).status, 200);
  eq((await handler(post(form("same@example.test"), { ip: "192.0.2.99" }))).status, 429);
  await Promise.all(log.bg);
  eq(log.signups.length, 5);
});

Deno.test("method and body checks", async () => {
  const { handler } = fake();
  eq((await handler(new Request("https://x.test/", { method: "OPTIONS" }))).status, 200);
  eq((await handler(new Request("https://x.test/", { method: "GET" }))).status, 405);
  eq((await handler(post("{not json"))).status, 400);
});

// ---------- provision: the firm and the credit, once the email is confirmed, on the first sign-in ----------

Deno.test("provision without a valid sign-in: 401, nothing made", async () => {
  const { handler, t } = fake();
  eq((await read(await handler(provision()))).status, 401);
  eq((await read(await handler(provision("not-a-token")))).status, 401);
  eq(firmCount(t), 0);
});

Deno.test("an unconfirmed email: provision makes nothing (no firm, no credit, no member row)", async () => {
  const { handler, t } = fake();
  const r = await read(await handler(provision("tok-unconf")));
  eq(r.status, 403); eq(r.body.reason, "not_confirmed");
  eq(firmCount(t), 0); eq(t.credits.length, 0); assert(!t.members.has("u-unconf")); assert(!t.marks.has("u-unconf"));
});

Deno.test("a confirmed user's first provision: exactly one firm, its own, with ₹10,000 credit, the person its owner", async () => {
  const { handler, t } = fake();
  const id = await ownFirmId("u-new");
  const r = await read(await handler(provision("tok-new")));
  eq(r, { status: 200, body: { ok: true, created: true, firm_id: id, credit: 10000 } });
  eq(SIGNUP_CREDIT, 10000);
  const f = t.firms.get(id)!;
  eq([f.name, f.balance], ["Rao & Co", 10000]);
  eq(t.credits, [{ firm_id: id, amount: 10000, by: "u-new" }]);
  eq(t.members.get("u-new"), { user_id: "u-new", firm_id: id, name: "Asha Rao", email: "asha@new.test", role: "owner", active: true });
  eq(t.marks.get("u-new"), id); eq(t.after, [id]);
});

Deno.test("provision again (and again): nothing more, the same firm", async () => {
  const { handler, t, tick } = fake();
  const first = await read(await handler(provision("tok-new")));
  for (let i = 0; i < 3; i++) {
    tick(10 * 60_000);
    eq(await read(await handler(provision("tok-new"))), { status: 200, body: { ok: true, created: false, firm_id: first.body.firm_id } });
  }
  eq(firmCount(t), 1); eq(t.credits.length, 1); eq(t.firms.get(first.body.firm_id)!.balance, 10000);
});

Deno.test("provisions sent together (two tabs, a retry): still one firm and one credit", async () => {
  const { handler, t } = fake();
  const rs = await Promise.all([1, 2, 3, 4].map(() => handler(provision("tok-new")).then(read)));
  const id = await ownFirmId("u-new");
  eq(rs.filter((r) => r.body.created).length, 1);
  // the others: the same firm, or "try again" while its maker is still writing it
  assert(rs.every((r) => (r.status === 200 && r.body.firm_id === id) || (r.status === 503 && r.body.reason === "retry")), JSON.stringify(rs));
  eq((await read(await handler(provision("tok-new")))).body, { ok: true, created: false, firm_id: id });
  eq(firmCount(t), 1); eq(t.credits.length, 1); eq(t.members.size, 2);
});

Deno.test("a provision cut off after the firm was made: the retry finishes it, still one credit line", async () => {
  const { handler, t, tick } = fake();
  const id = await ownFirmId("u-new");
  t.failCredit = 1;
  eq((await handler(provision("tok-new"))).status, 500);
  eq(firmCount(t), 1); eq(t.credits.length, 0); assert(!t.members.has("u-new"), "no member row yet: the app asks again");
  eq(t.firms.get(id)!.balance, 10000, "the credit is on the firm from its first moment");
  eq((await read(await handler(provision("tok-new")))).status, 503, "within two minutes: its maker may still be writing it");
  eq(t.credits.length, 0); assert(!t.members.has("u-new"));
  tick(3 * 60_000);
  eq((await read(await handler(provision("tok-new")))).body, { ok: true, created: false, firm_id: id });
  await handler(provision("tok-new"));
  eq(t.credits.length, 1); eq(firmCount(t), 1); eq(t.members.get("u-new")!.role, "owner");
});

Deno.test("a firm made by sign-up and later closed is never made again for that login", async () => {
  const { handler, t } = fake();
  const id = (await read(await handler(provision("tok-new")))).body.firm_id;
  t.firms.delete(id); t.members.delete("u-new"); t.credits.length = 0;     // the administrator removed it
  const r = await read(await handler(provision("tok-new")));
  eq(r.status, 403); eq(firmCount(t), 0); eq(t.credits.length, 0);
});

Deno.test("Google: a verified email with no firm gets one, named \"<name>'s firm\", with ₹10,000, once", async () => {
  const { handler, t } = fake();
  const r = await read(await handler(provision("tok-google")));
  eq(r.body.created, true);
  eq(t.firms.get(r.body.firm_id)!.name, "Ravi Kumar's firm"); eq(t.firms.get(r.body.firm_id)!.balance, 10000);
  eq((await read(await handler(provision("tok-google")))).body.created, false);
  eq(firmCount(t), 1); eq(t.credits.length, 1);
});

Deno.test("Microsoft with no name given: the firm is named after the email", async () => {
  const { handler, t } = fake();
  const r = await read(await handler(provision("tok-azure-noname")));
  eq(t.firms.get(r.body.firm_id)!.name, "meera's firm");
});

Deno.test("an invited member signing in with Google (the same login, linked by email) lands in that firm; nothing is made", async () => {
  const { handler, t } = fake();
  eq(await read(await handler(provision("tok-invited"))), { status: 200, body: { ok: true, created: false, firm_id: "firm-x" } });
  eq(firmCount(t), 0); eq(t.credits.length, 0); eq(t.members.get("u-inv")!.role, "staff");
});

Deno.test("a second login for an invited member's email (not linked): no firm of its own is made", async () => {
  const { handler, t } = fake();
  const r = await read(await handler(provision("tok-invited-other-login")));
  eq(r.status, 403); eq(r.body.reason, "member_elsewhere");
  eq(firmCount(t), 0); eq(t.credits.length, 0); assert(!t.members.has("u-inv-2"));
});

Deno.test("the platform administrator's own login is not given a firm by provision", async () => {
  const { handler, t } = fake();
  eq((await handler(provision("tok-admin"))).status, 403);
  eq(firmCount(t), 0);
});

Deno.test("provision is rate limited by address", async () => {
  const { handler } = fake();
  for (let i = 0; i < 30; i++) eq((await handler(provision("tok-new"))).status, 200);
  eq((await handler(provision("tok-new"))).status, 429);
});

Deno.test("the firm's id comes from the login: the same each time, a uuid, different per login", async () => {
  const a = await ownFirmId("u-new"), b = await ownFirmId("u-new"), c = await ownFirmId("u-g");
  eq(a, b); assert(a !== c);
  assert(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a), a);
});

// ---------- 26-Oct-2026 (the owner: "Security of sign in and sign up page should be better") ----------
// the bot check (Cloudflare Turnstile): the page's token goes on to Supabase Auth's sign-up or recover, which check it
// once Auth's bot protection is on; with CAPTCHA_REQUIRED=1 a form without one is refused here first
Deno.test("the bot-check token goes with the sign-up, and with an invite's set-password link", async () => {
  const { handler, log } = fake();
  eq(await read(await handler(post({ ...form("a@example.test"), captcha_token: "TS.token-1" }))), OK);
  eq(await read(await handler(post({ ...form(INVITED), captcha_token: "TS.token-2" }))), OK);
  await Promise.all(log.bg);
  eq(log.signups.map((s: any) => s.captcha), ["TS.token-1"]); eq(log.linkCaptchas, ["TS.token-2"]);
});

Deno.test("bot check required: a form without a token is refused (said plainly), nothing sent; with one, as before", async () => {
  const { handler, log } = fake({ captchaRequired: true });
  const r = await read(await handler(post(form("a@example.test"))));
  eq(r.status, 400); eq(r.body.reason, "captcha"); assert(/not a robot/.test(r.body.error));
  await Promise.all(log.bg); eq(log.signups.length, 0); eq(log.links.length, 0);
  eq(await read(await handler(post({ ...form("a@example.test"), captcha_token: "tok" }))), OK);
  await Promise.all(log.bg); eq(log.signups.length, 1);
});

// limits shared by every running copy (public.auth_rate_hits, migration 112), on top of each copy's own
function sharedRate() {
  const rows: { bucket: string; key: string }[] = [];
  return { rows, hit: async (bucket: string, key: string, max: number, _w: number) => {
    if (rows.filter((r) => r.bucket === bucket && r.key === key).length >= max) return false;
    rows.push({ bucket, key }); return true;
  } };
}
Deno.test("per address: two running copies share the count (10 per 10 minutes), the in-memory limit not reached in either", async () => {
  const shared = sharedRate();
  const a = fake({ rateHit: shared.hit }), b = fake({ rateHit: shared.hit });
  for (let i = 0; i < 10; i++) eq((await (i % 2 ? a : b).handler(post(form(`p${i}@example.test`)))).status, 200);
  eq((await a.handler(post(form("p10@example.test")))).status, 429, "the 11th from that address, on either copy");
  eq((await b.handler(post(form("p11@example.test")))).status, 429);
  eq((await a.handler(post(form("p12@example.test"), { ip: "198.51.100.1" }))).status, 200, "another address");
  assert(shared.rows.every((r) => /^[0-9a-f]{64}$/.test(r.key)), "addresses and emails kept only as a SHA-256");
});

Deno.test("per email: two running copies share the count (5 per hour) across addresses", async () => {
  const shared = sharedRate();
  const a = fake({ rateHit: shared.hit }), b = fake({ rateHit: shared.hit });
  for (let i = 0; i < 5; i++) eq((await (i % 2 ? a : b).handler(post(form("same@example.test"), { ip: `192.0.2.${i}` }))).status, 200);
  eq((await a.handler(post(form("same@example.test"), { ip: "192.0.2.77" }))).status, 429);
});

Deno.test("the shared table not there yet (migration 112 not run): the form works as before", async () => {
  const { handler } = fake({ rateHit: async () => { throw new Error("relation does not exist"); } });
  eq(await read(await handler(post(form("a@example.test")))), OK);
});

// throwaway email domains: the same neutral answer, nothing sent
Deno.test("a throwaway email domain gets the same answer and nothing is sent (the fixed list, and the extra list)", async () => {
  const { handler, log } = fake({ extraDisposable: ["junkbox.test"] });
  const outs = [];
  for (const e of ["bot@mailinator.com", "x@Guerrillamail.com", "y@sub.yopmail.com", "z@junkbox.test", "real@example.test"]) outs.push(await read(await handler(post(form(e)))));
  outs.forEach((o, i) => eq(o, OK, "answer " + i));
  await Promise.all(log.bg);
  eq(log.signups.map((s: any) => s.email), ["real@example.test"]);
});

Deno.test("the starting credit comes from the console's Settings (₹200 here): the firm, its credit line and the answer agree", async () => {
  const { handler, t } = fake();
  t.startCredit = 200;
  const r = await read(await handler(provision("tok-new")));
  eq([r.status, r.body.created, r.body.credit], [200, true, 200]);
  eq(t.firms.get(r.body.firm_id)!.balance, 200);
  eq(t.credits, [{ firm_id: r.body.firm_id, amount: 200, by: "u-new" }]);
});

Deno.test("the setting cannot be read (migration 119 not run) or is not believable: ₹10,000 as before", async () => {
  for (const v of ["fail", 5e9, -1, NaN] as (number | "fail")[]) {
    const { handler, t } = fake();
    t.startCredit = v;
    const r = await read(await handler(provision("tok-new")));
    eq([r.body.credit, t.firms.get(r.body.firm_id)!.balance, t.credits[0].amount], [10000, 10000, 10000], String(v));
  }
});

Deno.test("a provision cut off, then the setting changed: the finishing call writes the line for the balance the firm has", async () => {
  const { handler, t, tick } = fake();
  t.startCredit = 500; t.failCredit = 1;
  eq((await handler(provision("tok-new"))).status, 500);
  t.startCredit = 9000;
  tick(3 * 60_000);
  const id = await ownFirmId("u-new");
  eq((await read(await handler(provision("tok-new")))).body, { ok: true, created: false, firm_id: id });
  eq([t.firms.get(id)!.balance, t.credits.map((c) => c.amount)], [500, [500]]);
});

// ---------- "Forgot password?": a reset link of one's own (the owner, 01-Jan-2027) ----------
const forgot = (email: string, extra: Record<string, unknown> = {}) => ({ action: "forgot", email, ...extra });

Deno.test("forgot: the same answer (status, body, time) for a login, an invite, a sub-user and an email with no account", async () => {
  const seen: string[] = [];
  for (const email of [EXISTING, INVITED, "sub.user@firm.test", "nobody-here@nowhere.test"]) {
    const { handler, log } = fake();
    const r = await read(await handler(post(forgot(email))));
    seen.push(JSON.stringify([r.status, r.body, log.slept]));
    eq(log.resets.map((x) => x.email), [email], "handed on after the answer, whoever it is: " + email);
  }
  eq(new Set(seen).size, 1, "one answer for all: " + seen.join(" | "));
  eq(JSON.parse(seen[0])[1], { ok: true, reason: "reset_sent", message: RESET_SENT });
  assert(!/password\s*[:=]/i.test(RESET_SENT), "no password in the answer");
});

Deno.test("forgot: the email is trimmed and lower-cased; the redirect only to FinCom's own pages; the bot token passed on", async () => {
  const { handler, log } = fake();
  await handler(post(forgot("  Ravi@Firm.TEST ", { redirect: "https://evil.test/steal", captcha_token: "tok-1" })));
  eq(log.resets, [{ email: "ravi@firm.test", redirect: "", captcha: "tok-1" }]);
  eq(resetRedirect("https://evil.test/", "https://staging.fincom.live/"), "https://staging.fincom.live/");
  eq(resetRedirect("https://app.fincom.live/", "https://staging.fincom.live/"), "https://app.fincom.live/");
  eq(resetRedirect("https://app.fincom.live.evil.test/", "https://staging.fincom.live/"), "https://staging.fincom.live/");
  eq(resetRedirect("", "https://staging.fincom.live/"), "https://staging.fincom.live/");
});

Deno.test("forgot: a bad email is said; nothing sent", async () => {
  const { handler, log } = fake();
  const r = await read(await handler(post(forgot("not-an-email"))));
  eq([r.status, r.body.reason], [400, "invalid"]);
  eq(log.resets.length, 0);
});

Deno.test("forgot: one link per email per 15 minutes, then too many tries (the answer depends only on what was typed)", async () => {
  const { handler, log, tick } = fake();
  eq((await handler(post(forgot("a@firm.test")))).status, 200);
  const r = await read(await handler(post(forgot("a@firm.test"))));
  eq([r.status, r.body.error], [429, TOO_MANY]);
  eq((await handler(post(forgot("b@firm.test")))).status, 200, "another email is not held up");
  tick(15 * 60_000 + 1);
  eq((await handler(post(forgot("a@firm.test")))).status, 200, "after 15 minutes, again");
  eq(log.resets.map((x) => x.email), ["a@firm.test", "b@firm.test", "a@firm.test"]);
});

Deno.test("forgot: per address, 10 tries in 10 minutes, then too many tries", async () => {
  const { handler, log } = fake();
  for (let i = 0; i < 10; i++) eq((await handler(post(forgot("p" + i + "@firm.test"), { ip: "198.51.100.9" }))).status, 200);
  eq((await handler(post(forgot("p10@firm.test"), { ip: "198.51.100.9" }))).status, 429);
  eq((await handler(post(forgot("p11@firm.test"), { ip: "198.51.100.10" }))).status, 200, "another address is not held up");
  eq(log.resets.length, 11);
});

Deno.test("forgot: the limits shared by every running copy (forgot-ip 10 per 10 min, forgot-email 3 per hour); keys hashed", async () => {
  const calls: any[] = [];
  let allow = (b: string) => true;
  const { handler, log } = fake({ rateHit: async (bucket, key, max, windowS) => { calls.push([bucket, key, max, windowS]); return allow(bucket); } });
  eq((await handler(post(forgot("c@firm.test")))).status, 200);
  eq(calls.map((c) => [c[0], c[2], c[3]]), [["forgot-ip", 10, 600], ["forgot-email", 3, 3600]]);
  assert(calls.every((c) => /^[0-9a-f]{64}$/.test(c[1])), "only hashes go to the table");
  allow = (b) => b !== "forgot-email";
  eq((await handler(post(forgot("d@firm.test")))).status, 429);
  eq(log.resets.map((x) => x.email), ["c@firm.test"]);
  const broken = fake({ rateHit: async () => { throw new Error("no table"); } });
  eq((await broken.handler(post(forgot("e@firm.test")))).status, 200, "migration 112 missing: the in-memory limits alone");
});

Deno.test("forgot: a throwaway domain gets the same answer, nothing sent; bot token required when the check is on", async () => {
  const a = fake();
  eq((await read(await a.handler(post(forgot("x@mailinator.com"))))).body.reason, "reset_sent");
  eq(a.log.resets.length, 0);
  const b = fake({ captchaRequired: true });
  eq((await read(await b.handler(post(forgot("y@firm.test"))))).body.reason, "captcha");
  eq((await b.handler(post(forgot("y@firm.test", { captcha_token: "t" })))).status, 200);
});

Deno.test("forgot: a failing or slow mailer does not change or delay the answer", async () => {
  for (const send of [async () => { throw new Error("resend down"); }, () => new Promise<void>(() => {})]) {
    const { handler, log } = fake({ sendResetLink: send as any });
    const r = await read(await handler(post(forgot(EXISTING))));
    eq([r.status, r.body.reason, log.slept], [200, "reset_sent", MIN_MS + Math.floor(0.5 * JITTER_MS)]);
  }
});

Deno.test("forgot: a signed-in token changes nothing (not the administrator's path, not a sign-up)", async () => {
  const { handler, log } = fake();
  const r = await read(await handler(post(forgot(EXISTING), { jwt: ADMIN_JWT })));
  eq([r.status, r.body.reason, log.created.length, log.signups.length], [200, "reset_sent", 0, 0]);
});

Deno.test("forgot: its own limit, not the invite's: sign-up then forgot answers the same for an invited email and an unknown one (H1)", async () => {
  const seen: string[] = [];
  for (const email of [INVITED, "nobody-here@nowhere.test"]) {
    const { handler, log } = fake();
    const a = await read(await handler(post(form(email))));
    const b = await read(await handler(post(forgot(email))));
    seen.push(JSON.stringify([a.status, a.body, b.status, b.body]));
    eq(log.resets.map((x) => x.email), [email]);
  }
  eq(seen[0], seen[1], "invited vs unknown");
  eq(JSON.parse(seen[0])[2], 200);
});

Deno.test("forgot then sign-up: the invite's set-password link is not held up by a reset asked first", async () => {
  const { handler, log } = fake();
  await handler(post(forgot(INVITED)));
  await handler(post(form(INVITED)));
  eq(log.links, [INVITED]);
});

Deno.test("forgot: an audit line once the link is made; none when no link; a failing audit changes nothing in the answer (M2)", async () => {
  const a = fake();
  const ra = await read(await a.handler(post(forgot(EXISTING))));
  await Promise.all(a.log.bg);
  eq(a.log.audits, [EXISTING]);
  const b = fake({ sendResetLink: async () => false });
  await b.handler(post(forgot("nobody-here@nowhere.test"))); await Promise.all(b.log.bg);
  eq(b.log.audits, [], "no link (no login): no audit");
  const c = fake({ auditReset: async () => { throw new Error("activity insert failed"); } });
  const rc = await read(await c.handler(post(forgot(EXISTING))));
  await Promise.all(c.log.bg);
  eq([rc.status, rc.body, c.log.slept], [ra.status, ra.body, a.log.slept]);
});
