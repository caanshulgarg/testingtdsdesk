// A sentence that names a computer by its label ("Open Tally on Computer 2."): the labels in it are links, as in the
// tables (a click: what the person may know of that computer; lib/pcLabels.js pcWho); the words unchanged. One helper for
// every list of such lines (the tell lines, the held lines, the bell). next-fix-no-names
import { pcParts } from "../lib/pcName.js";

export default function PcText({ text }) {
  const ps = pcParts(text);
  if (ps.length === 1 && typeof ps[0] === "string") return <>{ps[0]}</>;
  return <>{ps.map((p, i) => (typeof p === "string" ? p : <button key={i} type="button" className="linkbtn pc-label" data-pc-label={p.id}>{p.w}</button>))}</>;
}
