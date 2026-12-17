// "Download FinCom's format": FinCom's own sales or purchase register format, an Excel to fill in (lib/upTemplates.js,
// loaded only when pressed). Uploaded on Sales or Purchase, a sheet in it is read directly, with no columns to match.
export default function FormatLink({ kind, className = "linkbtn", children }) {
  const go = (ev) => { ev.stopPropagation(); import("../lib/upTemplates.js").then((m) => m.download(kind, { client: (CO() || {}).name }), (e) => toast("Could not load FinCom’s format: " + ((e && e.message) || e))); };
  return <button type="button" className={className} data-fincom-dl={kind} onClick={go}>{children || "Download FinCom’s format"}</button>;
}
