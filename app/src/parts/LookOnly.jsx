// A look-only member of the firm (role readonly; the cloud refuses their writes): the one check, as Payroll, Integrations
// and Daily Check make it (no role, offline, may change), and the one calm line said where the edit controls would be.
/* global S */
export const canWrite = () => { try { const r = S.account && S.account.me && S.account.me.role; return !r || r === "owner" || r === "staff"; } catch (e) { return false; } };
export const LOOK_ONLY = "Look-only access: you can view but not change.";
export default function LookOnly({ as: T = "p" }) { return <T className="note look-only" data-look-only="" role="note">{LOOK_ONLY}</T>; }
