const { chromium, devices } = require('playwright');
const D = '/tmp/claude-0/s/657745756271/scratchpad/bulkfix2-design/';
const names = ['1-pattern', '2-invoice-renumber', '3-gstin-from-2b', '4-tds-pan', '5-tds-rate-choice'];
(async () => {
  const b = await chromium.launch();
  for (const [tag, opt] of [['desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }], ['phone', devices['iPhone 13']]]) {
    const ctx = await b.newContext(opt);
    for (const n of names) {
      const p = await ctx.newPage();
      await p.goto('file://' + D + n + '.html');
      await p.waitForTimeout(400);
      // list screens: bring the list into view the way the round-1 shots did
      await p.evaluate((ph) => { const el = document.querySelector(ph ? '.bf-bar' : '.dash-card.fx'); if (el) el.scrollIntoView({ block: 'start' }); window.scrollBy(0, ph ? -90 : -80); document.querySelectorAll('.drawer').forEach((d) => d.scrollTop = 0); }, tag === 'phone');
      await p.screenshot({ path: D + tag + '-' + n + '.png' });
      await p.close();
    }
    await ctx.close();
  }
  await b.close();
})();
