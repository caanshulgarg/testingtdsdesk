// node tests/ml_autofill_hist_test.mjs - the owner, 30-Dec-2026: with bank auto-fill on (co.mlAutofill) and the model
// proven-sure of a line (app/src/lib/mlShow.js fillable), it replaces a different ledger that came only from a history
// guess (state "suggested", source "history"); turning auto-fill off puts the guess back. Made-up data only.
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
const G = globalThis; G.window = G;
let co = { mlAutofill: true }, bank = null, sug = null;
const LEDGERS = ["Rent", "Travel", "Office Expenses", "HDFC Bank"];
Object.assign(G, {
  CO: () => co, B: () => bank, saveBank: () => {}, render: () => {},
  exactLedger: (l) => LEDGERS.includes(l) ? l : "", vtypeFor: (r) => (r.debit ? "Payment" : "Receipt"),
  isOwnBank: (r, l) => l === "HDFC Bank",
  suggestRow: () => sug,   // src/js/21's, wrapped by mlShow.js at load
});
const PRED = { h1: ["Rent", 0.995], h2: ["Travel", 0.999], u1: ["Rent", 0.999], r1: ["Rent", 0.999], y1: ["Rent", 0.999], b1: ["Rent", 0.97], a1: ["Rent", 0.999] };
let metrics = { all_top1: 0.6, threshold98: 0.99, at98: { n: 225, accuracy: 1 } };
G.Cloud = { st: { firm: "f1" }, api: async (q) => q.startsWith("ml_client_metrics") ? [metrics]
  : q.startsWith("ml_predictions") && q.includes("offset=0") ? Object.entries(PRED).map(([k, [ledger, certainty]]) => ({ item_ref: k, ledger, certainty, top3: [] })) : [] };
const M = await import(path.join(SRC, "app/src/lib/mlShow.js"));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
M.want("c1"); await new Promise((r) => setTimeout(r, 20));

const hist = (id, ledger, x) => Object.assign({ id, ledger, state: "suggested", source: "history", level: "suggest", srcLabel: "Booked before", why: "Booked before", userSet: false, debit: 100, vtype: "Payment" }, x);
const rows = () => [
  hist("h1", "Office Expenses"),                     // history guess, model differs: replaced
  hist("h2", "Travel"),                              // same as the model: unchanged
  hist("u1", "Travel", { userSet: true }),           // a person's choice
  hist("r1", "Travel", { source: "rule", srcLabel: "Saved rule" }),
  hist("y1", "Travel", { state: "ready" }),          // ready/*
  hist("b1", "Travel"),                              // model below the gate (97%)
  { id: "a1", ledger: "", state: "attention", source: "", level: "none", userSet: false, debit: 100 },   // as before: filled
];
bank = { cid: "c1", rows: rows() };
const before = JSON.stringify(bank.rows), by = (id) => bank.rows.find((r) => r.id === id);
ok(M.fillAll(bank) === 2, "two lines filled (the history guess that differs, and the empty line)");
const h1 = by("h1");
ok(h1.ledger === "Rent" && h1.source === "model" && h1.state === "suggested" && h1.srcLabel === "Filled by FinCom, check" && !h1.userSet, "history guess replaced, amber Filled by FinCom");
ok(M.mlFor(h1, bank).why === "filled", "counted as filled by FinCom");
const same = (id) => JSON.stringify(by(id)) === JSON.stringify(JSON.parse(before).find((r) => r.id === id));
ok(same("h2"), "guess equal to the model's pick: unchanged");
ok(same("u1"), "a person's choice: untouched");
ok(same("r1"), "a rule's ledger: untouched");
ok(same("y1"), "a ready line: untouched");
ok(same("b1"), "below the gate: untouched");
ok(by("a1").ledger === "Rent" && by("a1").source === "model", "empty line filled as before");
ok(M.fillAll(bank) === 0, "a second fill changes nothing");
ok(M.mlFor(by("h2"), bank).why === "rule" && M.mlFor(by("b1"), bank).why === "rule", "history lines not replaced show no hint (as before)");

M.unfillAll(bank);
ok(by("h1").ledger === "Office Expenses" && by("h1").source === "history" && by("h1").srcLabel === "Booked before" && by("h1").state === "suggested" && !("mlWas" in by("h1")), "undo puts the history guess back");
ok(by("a1").ledger === "" && by("a1").state === "attention", "undo empties the line filled from nothing (as before)");

// suggested again (src/js/22 suggestAll): the history guess the wrapped suggestRow gives is replaced the same way, undo keeps it
const row = hist("h1", "", { state: "attention", source: "" });
sug = { ledger: "Office Expenses", level: "suggest", why: "Booked before", label: "Booked before", source: "history" };
const s = G.suggestRow(row);
ok(s.ledger === "Rent" && s.source === "model" && row.mlWas && row.mlWas.ledger === "Office Expenses", "suggested again: the history guess replaced, kept for undo");
sug = { ledger: "Office Expenses", level: "auto", why: "Booked before", label: "Booked before", source: "history" };
ok(G.suggestRow(hist("h1", "")).source === "history", "a sure history guess (made Ready) is left alone");
sug = { ledger: "Rent", level: "suggest", why: "x", label: "x", source: "history" };
ok(G.suggestRow(hist("h1", "")).source === "history", "suggested again, same ledger as the model: left alone");

// auto-fill off: nothing
co = { mlAutofill: false }; bank = { cid: "c1", rows: rows() };
ok(M.fillAll(bank) === 0 && JSON.stringify(bank.rows) === JSON.stringify(rows()), "auto-fill off: nothing filled");
if (fails) { console.log(fails + " failed"); process.exit(1); }
console.log("all ok");
