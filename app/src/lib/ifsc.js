// Is this IFSC a real bank branch's? Checked against razorpay/ifsc's list of every branch code (the RBI's, public domain;
// its code MIT: THIRD_PARTY_NOTICES.md), kept as it stands in assets/ifsc/IFSC.json ({bank code: [branch, ...]}, a branch
// a number for an all-digit code, else its six letters). The list (about 1 MB, 400 KB sent compressed) is fetched the
// first time a statement is uploaded (window.loadIfsc, app/src/main.jsx), never with the first page.
//   check(code)  true: a real branch; false: not one (a bad shape, an unknown bank, a branch the list does not have);
//                null: the shape is right and the list is not here yet (a check that cannot be made is never a "no")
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
export function check(code) {
  const c = String(code || "").trim().toUpperCase();
  if (!SHAPE.test(c)) return false;
  if (!list) return null;
  const branches = list[c.slice(0, 4)], b = c.slice(5);
  if (!Array.isArray(branches)) return false;
  return /^\d+$/.test(b) ? branches.includes(parseInt(b, 10)) : branches.includes(b);
}
export const Ifsc = { check, ready, use };
if (typeof window !== "undefined") window.Ifsc = Ifsc;
export default Ifsc;
