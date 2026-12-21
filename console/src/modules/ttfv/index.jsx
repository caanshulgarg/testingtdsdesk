// Time to first value (design board 4), the console's Owner only: from sign-up to the first client health check, each
// step's median time and who stops there, and the firms stuck right now. Figures from ttfv.report (server/console/modules/ttfv.ts).
import { useState } from "react";
import { Timer } from "lucide-react";
import { ErrorNote, Loading, Page } from "../../ui/bits.jsx";
import { useAction } from "../../ui/use.js";
import { fmtNum, fmtTime } from "../../lib/format.js";

// seconds as a clock under an hour (9:05), else hours and minutes; null: not known yet
export function clock(s) {
  if (s === null || s === undefined) return "–";
  s = Math.round(s);
  if (s < 3600) return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h < 48 ? h + " h " + String(m).padStart(2, "0") + " min" : Math.round(s / 86400) + " days";
}
export function forHow(min) {
  if (min < 60) return min + (min === 1 ? " minute" : " minutes");
  if (min < 48 * 60) { const h = Math.round(min / 60); return h + (h === 1 ? " hour" : " hours"); }
  return Math.round(min / 1440) + " days";
}
const pct = (a, b) => (b ? Math.round((100 * a) / b) + "%" : "–");

function Tile({ label, value, sub, tone, testid }) {
  return <div className={"tile" + (tone ? " tile-" + tone : "")} data-testid={testid}><span className="tile-label">{label}</span><span className="tile-value">{value}</span>{sub && <span className="tile-sub">{sub}</span>}</div>;
}

function Ttfv() {
  const [days, setDays] = useState(30);
  const { loading, data: d, error, reload } = useAction("ttfv.report", { days });
  return (
    <Page title="Time to first value" sub={"Owner only · last " + days + " days. From sign-up to the first health check. Target: 10 minutes."}
          actions={<>
            <div className="seg" role="group" aria-label="Period">
              {[30, 90].map((n) => <button key={n} type="button" className={"seg-b" + (days === n ? " on" : "")} aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</button>)}
            </div>
            <button className="btn ghost" onClick={reload}>Refresh</button>
          </>}>
      <ErrorNote error={error} onRetry={reload} />
      {loading && !d && <Loading />}
      {d && (
        <>
          <div className="tiles" data-testid="ttfv-tiles">
            <Tile testid="ttfv-median" label="Median time to first value" value={clock(d.ttfv_median_s)} sub="Target 10:00"
                  tone={d.ttfv_median_s === null ? "" : d.ttfv_median_s <= d.target_s ? "good" : "warn"} />
            <Tile testid="ttfv-share" label="Firms that reached the health check" value={pct(d.reached_health, d.firms)}
                  sub={fmtNum(d.reached_health) + " of " + fmtNum(d.firms) + " firms that signed up"} />
            <Tile testid="ttfv-slowest" tone="words" label="Slowest step" value={d.slowest ? d.slowest.label : "–"} sub={d.slowest ? "where most time goes · median " + clock(d.slowest.median_s) : "where most time goes"} />
          </div>
          <section className="card" aria-label="Steps">
            <h2>Each step: how long, and who stops there</h2>
            <table className="table" data-testid="ttfv-steps">
              <thead><tr><th scope="col">Step</th><th scope="col" className="end">Median time</th><th scope="col" className="end">Firms reaching it</th><th scope="col" className="end">Stopped here</th></tr></thead>
              <tbody>
                {d.steps.map((s) => (
                  <tr key={s.step}>
                    <td data-label="Step">{s.step} · {s.label}</td>
                    <td data-label="Median time" className="end">{clock(s.median_s)}</td>
                    <td data-label="Firms reaching it" className="end">{fmtNum(s.reached)} of {fmtNum(d.firms)}</td>
                    <td data-label="Stopped here" className="end">{s.stopped === null ? "—" : fmtNum(s.stopped)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted small">A step's time runs from the step before it. A time FinCom could not work out for an older firm is left out of the median, never counted as zero.</p>
          </section>
          <section className="card" aria-label="Firms stuck right now" data-testid="ttfv-stuck">
            <h2>Firms stuck right now</h2>
            <p className="muted">A firm that has not moved on for 30 minutes shows here with the step it stopped at and its last message, so you can call them the same day.</p>
            {d.stuck.length === 0 ? <p className="muted">No firm is stuck right now.</p> : (
              <ul className="list">
                {d.stuck.map((f) => (
                  <li key={f.id}>
                    <b>{f.name}</b>
                    <span>Stopped at: {f.where}</span>
                    <span className="muted">for {forHow(f.min)}{f.last ? " · last message: " + f.last.words + " (" + forHow(f.last.min_ago) + " ago)" : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <p className="muted small">As of {fmtTime(d.as_of)}. Firms FinCom marks as test firms are left out.</p>
        </>
      )}
    </Page>
  );
}

export const module = { id: "ttfv", label: "Time to first value", icon: Timer, action: "ttfv.report", routes: [{ path: /^ttfv$/, render: () => <Ttfv /> }] };
