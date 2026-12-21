// Settings (Owner only): platform defaults, one section per module. Billing (migration 119): the starting credit, the
// low-credit warning, the grace and paused-after days, trial days. Sign-in (migration 267): while the owner has the
// authenticator code switched off, "Turn it back on" (owner only, in the change history). Off is never offered here.
import { Settings as Cog } from "lucide-react";
import { ErrorNote, Loading, Page, ReasonButton } from "../../ui/bits.jsx";
import { useAction } from "../../ui/use.js";
import { BillingSettings } from "../billing/settings.jsx";

function Settings({ me }) {
  const { loading, data, error, reload } = useAction("settings.get");
  return (
    <Page title="Settings" sub="Platform defaults for every firm. Only an owner can change them.">
      <ErrorNote error={error} onRetry={reload} />
      {loading && <Loading />}
      {me.require_code === false && me.actions.includes("settings.signin_code_on") && (
        <section className="card" data-testid="signin-settings"><h2>Sign-in</h2>
          <p>The authenticator code is <b>off</b>: admins sign in with their password only (the owner's choice).</p>
          <div className="row-end">
            {/* reloaded: an aal1 tab is then asked for its code; an aal2 tab just loses the banner */}
            <ReasonButton me={me} action="settings.signin_code_on" label="Turn the authenticator code back on" onDone={() => location.reload()} />
          </div>
        </section>
      )}
      {me.actions.includes("settings.billing.get") && <BillingSettings me={me} />}
    </Page>
  );
}
export const module = { id: "settings", label: "Settings", icon: Cog, action: "settings.get", routes: [{ path: /^settings$/, render: (_, me) => <Settings me={me} /> }] };
