// node tests/run_notafter.mjs - app/src/lib/pcName.js NotAfter (28-Dec-2026: Safari before 16.4 has no regex look-behind)
// matches exactly what the look-behind regex it replaces matched: replace and test, an apostrophe in a word, quotes side
// by side, a letter outside the BMP before a quote, a name inside a longer one.
import { NotAfter } from "../app/src/lib/pcName.js";
const cases = [
  [/(?<![\p{L}\p{N}_])['‘][^'‘’\n]{1,20}['’]/gu, new NotAfter(/(['‘][^'‘’\n]{1,20}['’])/gu, /[\p{L}\p{N}_]$/u, 1), ["the firm's ledger 'Sales UP' here", "'a''b'", "x'y' 'z'", "𝒜'q' 'r'"]],
  [/(?<![\p{L}\p{N}])PC1(?!\p{N})/gu, new NotAfter(/PC1(?!\p{N})/gu, /[\p{L}\p{N}]$/u), ["PC1 xPC1 -PC1 PC10 PC1PC1"]],
  [/(?<![\p{L}\p{N}_\\])\\\\[^\\\s]+\\/u, new NotAfter(/\\\\[^\\\s]+\\/u, /[\p{L}\p{N}_\\]$/u), ["a\\\\srv\\x", " \\\\srv\\x", "\\\\\\srv\\"]],
];
let bad = 0;
for (const [a, b, ts] of cases) for (const t of ts) {
  const ra = t.replace(a, "<$&>"), rb = t.replace(b, "<$&>"), ta = a.test(t), tb = b.test(t); a.lastIndex = b.lastIndex = 0;
  if (ra !== rb || ta !== tb) { bad++; console.log("DIFF", JSON.stringify(t), ra, rb, ta, tb); }
}
// Symbol.species: split and matchAll build a plain RegExp, not a NotAfter with no `before` (which would throw)
{ const na = new NotAfter(/'/gu, /x$/u), pl = /'/gu;
  if (JSON.stringify("a'b".split(na)) !== JSON.stringify("a'b".split(pl)) || [..."a'b'".matchAll(na)].length !== 2) { bad++; console.log("DIFF species split/matchAll"); } }
console.log(bad ? "FAIL" : "ok NotAfter = look-behind on all cases");
process.exit(bad ? 1 : 0);
