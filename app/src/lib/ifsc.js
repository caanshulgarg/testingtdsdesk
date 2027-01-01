// Is this IFSC a real bank branch's? Checked against razorpay/ifsc's list of every branch code (the RBI's, public domain;
// its code MIT: THIRD_PARTY_NOTICES.md), kept as it stands in assets/ifsc/IFSC.json ({bank code: [branch, ...]}, a branch
// a number for an all-digit code, else its six letters). The list (about 1 MB, 400 KB sent compressed) is fetched the
// first time a statement is uploaded (window.loadIfsc, app/src/main.jsx), never with the first page.
//   verdict(code) "ok" a listed branch; "bad" not an IFSC's shape; "branch" a listed bank's code, a branch the list lacks
//                (likely a new branch); "bank" a code no listed bank has (a new bank, or a reference number of IFSC
//                shape); "" the shape is right and the list is not here yet. The list lags the RBI's: only "bad" is
//                ever a refusal, "branch" and "bank" are kept and marked unverified (src/js/21 ifscTyped, 22, 96-bank-newled)
//   check(code)  true: "ok"; false: any other verdict; null: the list is not here yet (a check that cannot be made is never a "no")
//   ready()      the list, fetched once
//   use(list)    the list handed in (tests)
// As razorpay/ifsc's own validate(): a bank the list does not carry is false.
const SHAPE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
let list = null, loading = null;
export function use(l) { list = l && typeof l === "object" ? l : null; }
export function ready() {
  if (list) return Promise.resolve(list);
  loading = loading || fetch("assets/ifsc/IFSC.json").then((r) => (r.ok ? r.json() : null)).then((l) => { use(l); return list; }).catch(() => null).finally(() => { loading = null; });
  return loading;
}
export function verdict(code) {
  const c = String(code || "").trim().toUpperCase();
  if (!SHAPE.test(c)) return "bad";
  if (!list) return "";
  const branches = list[c.slice(0, 4)], b = c.slice(5);
  if (!Array.isArray(branches)) return "bank";
  return (/^\d+$/.test(b) ? branches.includes(parseInt(b, 10)) : branches.includes(b)) ? "ok" : "branch";
}
export function check(code) { const v = verdict(code); return v === "ok" ? true : v === "" ? null : false; }
export const Ifsc = { check, verdict, ready, use };
if (typeof window !== "undefined") window.Ifsc = Ifsc;
export default Ifsc;
