"""The tests never reach the real Sentry (04-Dec-2026: run_self_heal.py's runs sent 17 "FinCom healed itself" reports to
the real staging project). A test build reports to TEST_INGEST only (app/vite.config.js; tests/run_sentry_noleak.py);
a test that checks reporting answers that address itself. Two more guards for a browser of a test:
  NO_SENTRY_DNS   a Chromium argument: no *.sentry.io name is ever looked up (a beacon past every route goes nowhere)
  guard(ctx, leaks)  any request to a *.sentry.io address refused and noted in `leaks` (Playwright tries the routes
                     added last first, so add a test's own routes after this)"""
import re
TEST_INGEST = "https://sentry-test.fincom.invalid"
NO_SENTRY_DNS = "--host-resolver-rules=MAP *.sentry.io ~NOTFOUND, MAP sentry.io ~NOTFOUND"
SENTRY_ANY = re.compile(r"^https?://([^/]*\.)?sentry\.io(:\d+)?/")
def guard(ctx, leaks):
    ctx.route(SENTRY_ANY, lambda r: (leaks.append(r.request.url), r.abort()))
    ctx.on("request", lambda r: leaks.append(r.url) if SENTRY_ANY.match(r.url) and r.url not in leaks else None)
    return ctx
