// The path of a month's payroll, at the top of the Payroll page (next-fix-payroll-redesign, the owner's approved design of
// 10-Dec-2026): one page, three steps, 1 Salary sheet, 2 Match to Tally, 3 Post to Tally, each a card saying where it
// stands (done, the step now, needs attention, later) in one short line. Shown only: it reads the page's state and changes
// nothing (no button, no save, nothing kept).
import { Check } from "lucide-react";

export const STEPS = ["Salary sheet", "Match to Tally", "Post to Tally"];

// items: [{state?: "done" | "now" | "attention" | "later", sub: one short line}] for the three steps
export default function Steps({ now, items = [] }) {
  return <ol className="pr-stepper" data-pr-steps="" data-pr-now-step={now} aria-label="A month’s payroll, step by step">
    {STEPS.map((w, i) => {
      const n = i + 1, it = items[i] || {}, state = it.state || (n < now ? "done" : n === now ? "now" : "later");
      return <li key={w} className={"pr-stepc " + state} data-pr-step={n} data-state={state} aria-current={n === now ? "step" : undefined}>
        <span className="pr-mark" aria-hidden="true">{state === "done" ? <Check width={16} height={16} strokeWidth={2.5} /> : state === "attention" ? "!" : n}</span>
        <span className="pr-stepc-w"><b>{n} · {w}</b>{it.sub ? <span className="pr-stepc-sub" data-pr-sub="">{it.sub}</span> : null}</span>
      </li>;
    })}
  </ol>;
}
