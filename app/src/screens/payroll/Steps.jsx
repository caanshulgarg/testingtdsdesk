// The path of a month's payroll, at the top of the Payroll page (next-fix-payroll-clear, the owner 04-Dec-2026: "payroll
// is so confusing that I can not understand what to do"): four steps, the one now marked, and one plain line under them
// saying what to do now, with the step's one button where the line needs one (Sign in). Plain props; the page works out
// the step from its own state (Payroll.jsx stepOf).
import { Check } from "lucide-react";

export const STEPS = ["Salaries", "Check", "Save", "Post to Tally"];

export default function Steps({ now, line, next, action }) {
  return <section className="pr-card pr-path" data-pr-steps="" data-pr-now-step={now}>
    <ol className="pr-steps" aria-label="A month's payroll, step by step">
      {STEPS.map((w, i) => { const n = i + 1, state = n < now ? "done" : n === now ? "now" : "later";
        return <li key={w} className={"pr-step " + state} data-pr-step={n} data-state={state} aria-current={state === "now" ? "step" : undefined}>
          <span className="pr-mark" aria-hidden="true">{state === "done" ? <Check width={12} height={12} /> : n}</span>
          <span className="pr-step-w">{w}</span>
        </li>; })}
    </ol>
    {line && <p className="pr-now" data-pr-now="" {...(next ? { "data-next": "" } : {})}>{line}{action ? <> {action}</> : null}</p>}
  </section>;
}
