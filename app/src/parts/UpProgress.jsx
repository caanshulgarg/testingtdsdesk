// The one progress card of an upload (the owner, 08-Dec-2026: "Loader while uploading bank statement or sales works very
// terribly..it should be calm and smooth..it should show progress also"; "a loader moves round and round very fast"; the
// look chosen: B, a short checklist of steps), the same on Bank and Sales, in one place: the file's name (and, after 2 s,
// the time taken, "8 s"), then the steps, each a circle and its words:
//   done     a green circle with a white tick
//   now      a blue circle breathing softly (still with reduced motion), its words bold with the live count after a
//            middle dot ("Reading lines · page 3 of 12 · 120 lines so far")
//   waiting  an empty grey ring
//   stopped  a grey circle, with the reason in plain words under it (no warning colours)
// then, when it is over, the result line. No bar, nothing that spins. It fades in. A count changes at most every 200 ms.
// It is the one place the look is decided; it takes the progress as data:
//   <UpProgress p={{file: "statement.pdf", t0: Date.now(), of: "File 1 of 2", result: "",
//     steps: [{label: "File opened", state: "done"}, {label: "Reading lines", state: "now", count: "page 3 of 12"},
//             {label: "Matching ledgers", state: "wait"}]}} />
// The steps are made from what the reading is doing (lib/upProgress.js: bankSteps; SheetPanel.jsx: sheetSteps;
// Sales.jsx for invoices read one by one).
import { useEffect, useRef, useState } from "react";
import "./upProgress.css";

function useCalm(text, now) {
  // a count of the step going on ("page 3 of 12"): at most one change every 200 ms, the last one always shown; else at once
  const shown = useRef({ w: text, at: 0 }), [, tick] = useState(0);
  const t = Date.now(), sw = shown.current, count = (w) => /\d/.test(w || "");
  if (text !== sw.w && (!now || !count(text) || !count(sw.w) || t - sw.at >= 200)) { sw.w = text; sw.at = t; }
  const late = text !== sw.w;
  useEffect(() => { if (!late) return; const id = setTimeout(() => tick((n) => n + 1), Math.max(20, 200 - (Date.now() - shown.current.at))); return () => clearTimeout(id); });
  return sw.w;
}

function Step({ s }) {
  const count = useCalm(s.count || "", s.state === "now");
  return <li className={"upp-step upp-" + s.state} data-up-step={s.state}>
    <span className="upp-dot" aria-hidden="true">{s.state === "done" ? "✓" : ""}</span>
    <span className="upp-words">
      <span data-up-words="">{s.label}{count ? <span className="upp-count">{" · " + count}</span> : null}</span>
      {s.state === "stop" && s.why ? <span className="upp-why" data-up-why="">{s.why}</span> : null}
    </span>
  </li>;
}

export default function UpProgress({ p, children }) {
  const { file, t0, of, steps = [], result } = p || {};
  const [, tick] = useState(0);
  const going = steps.some((s) => s.state === "now");
  useEffect(() => { if (!going) return; const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, [going]);
  const secs = going && t0 ? Math.floor((Date.now() - t0) / 1000) : 0;
  const at = steps.findIndex((s) => s.state === "now"), all = steps.length;
  // how far it is (steps done, half a step for the one going on), for a screen reader and the tests: only ever grows
  const top = useRef(0);
  top.current = Math.max(top.current, steps.filter((s) => s.state === "done").length * 100 + (at >= 0 ? 50 : 0));
  return <div className="upp" data-up-prog="" data-up-pct={Math.round(top.current / Math.max(1, all))} role="status" aria-live="polite">
    <div className="upp-head">
      <b className="upp-file" data-up-title="">{file}</b>
      {of && <span className="upp-of">{of}</span>}
      {secs >= 2 && <span className="upp-time" data-up-time="">{secs + " s"}</span>}
    </div>
    <ol className="upp-steps" aria-label={at >= 0 ? "Step " + (at + 1) + " of " + all + ": " + steps[at].label : "Steps"}>
      {steps.map((s) => <Step key={s.label} s={s} />)}
    </ol>
    {result && <p className="upp-result" data-up-result="">{result}</p>}
    {children}
  </div>;
}
