// The path of a month's payroll, at the top of the Payroll page (next-fix-payroll-clear, the owner 04-Dec-2026: "payroll
// is so confusing that I can not understand what to do"): four steps, the one now marked, and one plain line under them
// saying what to do now. Shown only: it reads the page's state and changes nothing (no button, no save, nothing kept).
// (next-fix-payroll-flow, the owner 09-Dec-2026: "every step should have clear submit button") the steps as the page's
// cards are numbered: 1 Upload sheet (Save this layout / Use these), 2 Check (Keep with the books), 3 Settings (Save
// settings), 4 Post to Tally (Approve and post to Tally / Make the journal now)
import { Check } from "lucide-react";

export const STEPS = ["Upload sheet", "Check", "Settings", "Post to Tally"];

export default function Steps({ now, line }) {
  return <section className="pr-card pr-path" data-pr-steps="" data-pr-now-step={now}>
    <ol className="pr-steps" aria-label="A month’s payroll, step by step">
      {STEPS.map((w, i) => { const n = i + 1, state = n < now ? "done" : n === now ? "now" : "later";
        return <li key={w} className={"pr-step " + state} data-pr-step={n} data-state={state} aria-current={state === "now" ? "step" : undefined}>
          <span className="pr-mark" aria-hidden="true">{state === "done" ? <Check width={12} height={12} /> : n}</span>
          <span className="pr-step-w">{w}</span>
        </li>; })}
    </ol>
    {line && <p className="pr-now" data-pr-now="">{line}</p>}
  </section>;
}
