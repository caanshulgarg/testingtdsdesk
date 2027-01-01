// Sub-users (PLAN §2, §7.3): who is a sub-user, and the small hooks the first file needs. Everything drawn is in Sub.jsx,
// its own file. Shown while the console flag "subusers" is on: on for every firm since migration 313 (a firm rule false in
// the console turns one firm off); off, every page is exactly as before. Hiding here is a convenience: the server refuses anyway.
import { lazy } from "react";
import { flag } from "../lib/flags.js";

export const subFlag = () => flag("subusers", false);
const me = () => (typeof S === "object" && S && S.account && S.account.me) || null;
export const isAdmin = () => !!(S.account && (S.account.superadmin === true || (me() && me().role === "owner")));
// a member who is not an Admin sees only the clients given to them (role staff, or readonly: look only)
export const subUser = () => subFlag() && !!me() && !isAdmin();

const sub = (name) => lazy(() => import("./Sub.jsx").then((m) => ({ default: m[name] })));
export const SubLine = sub("SubLine"), NoAccess = sub("NoAccess"), HeldPosts = sub("HeldPosts");
// an Admin, flag on: the postings held for an Admin (Tally page, bell) and the access asks (bell)
export const subAdmin = () => subFlag() && !!me() && isAdmin();

// the local copy of clients no longer given to this person goes: at each sign-in (a new account answer) and each return
// to the page (Main.jsx calls this on every drawing; it asks the server at most every 10 minutes)
let last = null, at = 0;
export function subSweep() {
  if (!subUser() || (S.account === last && Date.now() - at < 600000)) return;
  last = S.account; at = Date.now();
  import("./Sub.jsx").then((m) => m.sweep()).catch(() => {});
}
if (typeof window === "object") {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") at = 0; });
  // 42501 not_your_client from the server: that client's copy goes (once the server confirms it is not theirs)
  window.addEventListener("fincom:not-your-client", (e) => { if (subFlag()) import("./Sub.jsx").then((m) => m.lost(e.detail)).catch(() => {}); });
  // a link to a client not in this person's list (src/js/52-routes.js): the no-access page, never its name
  // the bell's items for an Admin (parts/Bell.jsx); Sub.jsx is fetched on the first ask
  let mod = null;
  window.FCSubBell = () => { if (!subAdmin()) return []; if (mod) return mod.bellItems(); import("./Sub.jsx").then((m) => { mod = m; render(); }).catch(() => {}); return []; };
  window.FCSub = { noAccess: (cid) => { if (!subUser()) return false; S.noAccess = { cid }; navHome("noaccess"); return true; } };
}
