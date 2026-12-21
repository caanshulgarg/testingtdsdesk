// "me": who is signed in, their role and the actions it allows (the console draws its menus from this), and whether the
// authenticator code is required (migration 267; false: the console shows owners a banner and Settings' "back on")
import { requireCode } from "../core/router.ts";
import { ALL, type Module } from "../core/types.ts";

export const module: Module = {
  name: "me",
  actions: {
    "me": {
      roles: ALL, kind: "read",
      run: async (ctx) => ({ user_id: ctx.caller.id, email: ctx.caller.email, role: ctx.caller.role, actions: ctx.allowed, require_code: await requireCode(ctx.deps) }),
    },
  },
};
