// Settings (Owner only): a stub for the billing module. Platform defaults (trial credit, low-credit warning, grace
// days, ...) will live here, in a table its own migration (119-123 are reserved) makes; until then it reads nothing.
import { type Module } from "../core/types.ts";

export const module: Module = {
  name: "settings",
  actions: {
    "settings.get": { roles: ["owner"], kind: "read", run: async () => ({ ready: false, groups: [] }) },
    // the authenticator code back on (migration 267). Off is not offered here: only by a migration, on the owner's request
    "settings.signin_code_on": {
      roles: ["owner"], kind: "write", audit: "self",
      run: (ctx, p) => ctx.deps.rpc("console_signin_code_on", { p_by: ctx.caller.id, p_reason: p.reason || null, p_ip: ctx.caller.ip || null, p_ua: ctx.caller.ua || null }),
    },
  },
};
