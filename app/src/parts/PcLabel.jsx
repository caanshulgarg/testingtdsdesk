// A computer's label as a small link ("Computer 2", "This computer"): a click opens what the person may know of it (the
// owner: its name and its logins; staff: ask the firm's owner, or Help & support): lib/pcLabels.js pcWho, through the one
// click handler for every [data-pc-label] (src/js/49). next-fix-no-names
export default function PcLabel({ id, children }) {
  return <button type="button" className="linkbtn pc-label" data-pc-label={id || ""} title="Which computer is this?">{children}</button>;
}
