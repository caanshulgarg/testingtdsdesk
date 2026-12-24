// The government sites the tax law watcher trusts (the owner, 23-Dec-2026: "only government websites, ever"). A change
// is applied by itself only when its document came from one of these hosts (or its www. form) over https; anything else
// waits for a person. Seed rows whose source is not on a .gov.in or .nic.in host are loaded as not verified.
// Plain module: read by the edge function (Deno) and by seed.js (node).
export const CENTRAL_HOSTS = [
  "cbic-gst.gov.in", "taxinformation.cbic.gov.in", "cbic.gov.in",   // CBIC: its notifications moved to taxinformation
  "gstcouncil.gov.in",
  "incometaxindia.gov.in", "egazette.gov.in",
  "wm.incometaxindia.gov.in",                                         // the department's own subdomain its /w/ pages move to
  "incometax.gov.in",                                                 // the e-filing portal's notices (answers when incometaxindia does not)
  "indiabudget.gov.in",                                               // Budget and Finance Bill texts
  "thc.nic.in",                                                       // copies of Gazette notifications
  "epfindia.gov.in", "epfo.gov.in", "epfindia.nic.in", "pmvbry-cdn.epfindia.gov.in", "pmvbry.epfindia.gov.in",                // EPFO: site on epfo.gov.in, NIC host, its PDFs
  "esic.gov.in",
  "labour.gov.in", "indiacode.nic.in",                               // the Labour Codes and their rules; the Acts as in force
];
// state tax departments (GST and professional tax)
export const STATE_HOSTS = [
  "mahagst.gov.in",        // Maharashtra
  "dvat.gov.in",           // Delhi
  "ctd.tn.gov.in",         // Tamil Nadu
  "comtax.up.nic.in",      // Uttar Pradesh
  "gst.kar.nic.in",        // Karnataka
  "keralataxes.gov.in",    // Kerala
  // the state sites the payroll research cites for professional tax
  "odishatax.gov.in", "tax.assam.gov.in", "gst.karnataka.gov.in", "comtax.wb.gov.in", "tgct.gov.in", "apct.gov.in",
  "commercialtax.gujarat.gov.in", "mptax.mp.gov.in", "lsgkerala.gov.in", "chennaicorporation.gov.in",
];
export const OFFICIAL_HOSTS = [...CENTRAL_HOSTS, ...STATE_HOSTS];

// true for https on a listed host or its www. form; never for a look-alike (cbic-gst.gov.in.example.com)
export function isOfficial(url) {
  let u;
  try { u = new URL(String(url)); } catch { return false; }
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase().replace(/^www\./, "");
  return OFFICIAL_HOSTS.includes(h);
}
// any .gov.in or .nic.in host (the seed's test for "a government source")
export function isGovernment(url) {
  try { return /(^|\.)(gov|nic)\.in$/i.test(new URL(String(url)).hostname); } catch { return false; }
}
