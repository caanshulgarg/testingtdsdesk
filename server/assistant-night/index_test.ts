// deno test --no-check --allow-env server/assistant-night/index_test.ts - index.ts can be the module fn-files.js's root index.ts
// imports (call: true): importing it serves nothing (import.meta.main is false), and it exports main() to call.
const served: unknown[] = [];
const real = Deno.serve;
(Deno as any).serve = (...a: unknown[]) => { served.push(a); return { finished: Promise.resolve() }; };

Deno.test("importing index.ts starts no server; main is exported and serves once", async () => {
  try {
    const m = await import("./index.ts");
    if (served.length !== 0) throw new Error("importing it served");
    if (typeof m.main !== "function") throw new Error("main is not exported");
    m.main();
    if (served.length !== 1 || typeof (served[0] as unknown[])[0] !== "function") throw new Error("main did not serve a handler");
  } finally { (Deno as any).serve = real; }
});
