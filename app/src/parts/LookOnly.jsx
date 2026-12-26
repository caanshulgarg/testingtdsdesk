// A look-only member of the firm (role readonly; the cloud refuses their writes): the one check, as Payroll, Integrations
// and Daily Check make it (no role, offline, may change), and the one calm line said where the edit controls would be.
/* global S */
import { useEffect, useRef } from "react";
export const canWrite = () => { try { const r = S.account && S.account.me && S.account.me.role; return !r || r === "owner" || r === "staff"; } catch (e) { return false; } };
export const LOOK_ONLY = "Look-only access: you can view but not change.";
export default function LookOnly({ as: T = "p" }) { return <T className="note look-only" data-look-only="" role="note">{LOOK_ONLY}</T>; }

// a button that changes something, by its words; a row's Edit (it opens the row to read), Close, sort and filter only show
const CHANGES = /^(save|add|remove|delete|create|new|import|upload|bring|confirm|link|unlink|apply|restore|reset|send|post|undo|replace|mark|move|merge|use|choose|change|set|learn|forget|switch|turn|copy|fill|clear|keep|approve|read again|retry|connect|disconnect|update|rename|generate|download json)\b/i;
// The look-only box (the review of 5cbc3dfb1): what is in it can still be read and copied. Text boxes are read-only (not
// switched off), choices and ticks are off, and the buttons that change something are off; a choice that only changes
// what is shown is marked data-view-pick (Suppliers' Tax year) and stays. Kept so as the section draws again.
export function LookOnlyBox({ children, ...rest }) {
  const ref = useRef(null);
  useEffect(() => {
    const box = ref.current; if (!box) return undefined;
    const apply = () => box.querySelectorAll("input, textarea, select, button").forEach((e) => {
      if (e.closest("[data-view-pick]")) return;
      const tag = e.tagName, t = String(e.type || "").toLowerCase();
      if (tag === "TEXTAREA" || (tag === "INPUT" && !/^(checkbox|radio|file|range|color|button|submit|reset|search)$/.test(t))) { if (!e.readOnly) e.readOnly = true; }
      else if (tag === "SELECT" || (tag === "INPUT" && t !== "search")) { if (!e.disabled) e.disabled = true; }
      else if (tag === "BUTTON" && !e.disabled && CHANGES.test(String(e.getAttribute("aria-label") || e.textContent || "").trim())) e.disabled = true;
    });
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "readonly"] });
    return () => mo.disconnect();
  }, []);
  return <div ref={ref} {...rest}>{children}</div>;
}
