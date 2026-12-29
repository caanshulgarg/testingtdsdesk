# Builds the bulk-fix round-2 design mockups (static HTML) from the round-1 snapshot of the real app shell + CSS,
# with staging-next's built bulkfix.css appended. Made-up data only.
import re, subprocess, pathlib
SP = pathlib.Path('/tmp/claude-0/s/657745756271/scratchpad')
OUT = SP / 'bulkfix2-design'
base = (SP / 'bulkfix-design/a-list-selection.html').read_text()
bfcss = subprocess.run(['git', '-C', '/home/user/testingtdsdesk', 'show', 'origin/staging-next:app/src/screens/gst/bulkfix.css'],
                       capture_output=True, text=True, check=True).stdout
EXTRA = """
.bf-legend{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin:8px 0 4px;font-size:13px;color:var(--muted)}
.bf-steps{display:flex;flex-wrap:wrap;gap:6px 18px;margin:6px 0 10px;font-size:13px;color:var(--muted)}
.bf-steps b{color:var(--ink,inherit)}
.bf-tag.type{background:var(--info-soft);color:var(--info)}
.bf-tag.new{background:#FEE2E2;color:#991B1B}
.bf-sugg{display:inline-block;border:1px dashed var(--brand);border-radius:8px;padding:2px 8px;font-size:12.5px;color:var(--brand);background:var(--brand-tint);margin-top:4px}
.bf-in{font:inherit;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.04em;border:1px solid var(--rule);border-radius:8px;padding:5px 8px;width:150px;background:var(--sheet)}
.bf-in.ok{border-color:#86EFAC;background:var(--ok-soft)}
.bf-in.bad{border-color:#FCA5A5;background:var(--bad-soft)}
.bf-mini{font-size:12px;color:var(--muted);display:block;margin-top:2px}
.bf-off{opacity:.6}
.bf-x .bf-opt{margin:6px 0}
.bf-card .bf-in{display:block;width:100%;box-sizing:border-box;margin:4px 0}
"""
head_end = base.index('</style>') + len('</style>')
idx_css = (SP / 'dist-sm/assets/index-vTDeOR5I.css').read_text()
st = base.index('<style>')
HEAD = base[:st] + '<style>/* built app index css (dist-sm) */\n' + idx_css + '</style>' + base[st:head_end] + '<style>/* staging-next app/src/screens/gst/bulkfix.css */\n' + bfcss + EXTRA + '</style>'
m0 = base.index('<main class="wrap" id="app">')
SHELL = base[head_end:m0]
pfx = base[m0:base.index('<section class="dash-card fx"')]
after_main = base[base.index('</main>'):base.index('<div id="react-root"></div>') + len('<div id="react-root"></div>')]

def gst_prefix(ret='GSTR-1', fixn=104):
    p = pfx.replace('What to fix (104)', 'What to fix (%d)' % fixn)
    if ret != 'GSTR-1':
        p = p.replace('>GSTR-1 · Mar-2026<', '>%s · Mar-2026<' % ret).replace('Download GSTR-1 JSON', 'Download %s JSON' % ret)
        p = p.replace('<option value="r1" data-part="r1">GSTR-1</option><option value="r3b" data-part="r3b">GSTR-3B</option>',
                      '<option value="r3b" data-part="r3b">GSTR-3B</option><option value="r1" data-part="r1">GSTR-1</option>')
    return p

def tds_prefix(fixn=23):
    p = pfx.replace('data-nl-tab="gst" aria-current="page"', 'data-nl-tab="gst"').replace('data-nl-tab="tds">', 'data-nl-tab="tds" aria-current="page">')
    p = re.sub(r'<div data-phone-scroll="" data-gst-page="">.*$', '<div data-phone-scroll="">', p, flags=re.S)
    card = ('<section class="ret-card ret-slim ret-pro ret-one"><div class="ret-head"><h2 class="sr-only">26Q · Q3 2025-26</h2>'
            '<select class="ret-pick" aria-label="Return"><option>26Q (payments other than salary)</option></select>'
            '<div class="fbar tg-bar" role="group"><span class="fb-slot"><label class="fb-f"><span class="fb-l">Financial Year</span><select><option>2025-26</option></select></label>'
            '<label class="fb-f"><span class="fb-l">Quarter</span><select><option>Q3 (Oct–Dec)</option></select></label></span>'
            '<span class="fb-slot"><label class="fb-f"><span class="fb-l">TAN</span><select><option>DELT12345E</option></select></label></span></div>'
            '<div class="ret-acts"><button type="button" class="btn small">Check before filing</button><button class="btn small primary">Make the FVU file</button></div></div>'
            '<div class="ret-sub ret-line2"><span>Due 31-Jan-2026 · not filed</span><span class="tag bad">%d to fix</span></div></section>'
            '<div class="tg-tabrow"><nav class="sbar rp-tabs" aria-label="Return"><button aria-selected="false">Deductions</button><button aria-selected="false">Challans</button>'
            '<button aria-selected="true">Validate &amp; file (%d)</button><button aria-selected="false">Deductees</button><button aria-selected="false">Files</button></nav></div>') % (fixn, fixn)
    return p + card

def page(name, main_pfx, section, drawer='', crumb='GST'):
    shell = SHELL if crumb == 'GST' else SHELL.replace('<h2>GST</h2>', '<h2>%s</h2>' % crumb).replace('<span data-crumb-page="">GST</span>', '<span data-crumb-page="">%s</span>' % crumb)
    html = HEAD + shell + main_pfx + section + '</div></div>' + after_main + drawer + '</body></html>'
    (OUT / (name + '.html')).write_text(html)

def tag(k, w=None):
    return '<span class="bf-tag %s">%s</span>' % (k, w or {'auto': 'Fix automatically', 'ask': 'Needs your choice', 'man': 'Cannot fix here', 'type': 'Type once', 'new': 'New Tally request: owner'}[k])
def ba(b, a): return '<span class="bf-before">%s</span><span class="bf-arrow">→</span><span class="bf-after">%s</span>' % (b, a)
def nr(t): return '<small class="nr" style="display:block">%s</small>' % t
def cb(on=False, dis=False): return '<input type="checkbox"%s%s>' % (' checked' if on else '', ' disabled' if dis else '')

# ---------- 1. the pattern: any list gets ticks, chips, the bar ----------
rows1 = [
 (1, '04-Mar-2026', 'SR/2025-26/000412', 'Marigold Caterers', 'GSTIN 08AAKFM2231L1Z9', '₹12,400.00', ba('SR/2025-26/000412', 'SR/000412'), 'auto'),
 (1, '06-Mar-2026', 'SR/2025-26/000421', 'Banyan Tent House', 'GSTIN 07AAHFB4410Q1Z2', '₹40,000.00', ba('SR/2025-26/000421', 'SR/000421'), 'auto'),
 (1, '09-Mar-2026', 'SR/2025-26/000433', 'Lotus Light &amp; Sound', 'GSTIN 09AAMFL8812D1ZQ', '₹21,800.00', ba('SR/2025-26/000433', 'SR/000433'), 'auto'),
 (1, '12-Mar-2026', 'EXP/2025-26/LUT/0007', 'Saffron Weddings', 'GSTIN 03AAJFS5521H1ZV', '₹73,300.00', '<span class="bf-ch">Two ways to shorten it: drop the year, or drop "LUT" · <b>you pick</b></span>', 'ask'),
 (0, '15-Mar-2026', 'SR/2025-26/000458', 'Jasmine Events Pvt Ltd', 'GSTIN 29AACCJ6612R1ZT', '₹18,000.00', '<span class="bf-ch">E-invoice (IRN) made: the IRN carries this number, so it cannot change here. Cancel the IRN (within 24 h) and issue it again</span>', 'man'),
]
def trow(r):
    on, d, no, party, sub, amt, chg, k = r
    return ('<tr class="%s"><td>%s</td><td class="dt">%s</td><td class="no">%s</td><td>%s%s</td><td class="n">%s</td><td>%s</td><td>%s</td><td><button class="linkbtn">Open</button></td></tr>'
            % ('sel' if on else '', cb(on, k == 'man'), d, no, party, nr(sub), amt, chg, tag(k)))
def crow(r):
    on, d, no, party, sub, amt, chg, k = r
    return ('<div class="bf-card%s">%s<div class="m"><div class="r1"><span>%s</span><span>%s</span></div><div class="r2">%s · %s</div><div class="r3">%s</div><div style="margin-top:6px">%s</div></div></div>'
            % (' sel' if on else '', cb(on, k == 'man'), party, amt, no, d, chg.replace('<span class="bf-arrow">', '<br><span class="bf-arrow" style="padding-left:0">'), tag(k)))
groups = [
 ('Tax type does not match the place of supply — 39 invoices', 'auto', 'Live: fixed in FinCom, Tally unchanged (done)'),
 ('Place of supply missing — 6 invoices', 'auto', 'State from the buyer\'s GSTIN; no GSTIN → you pick one state for all'),
 ('Buyer GSTIN missing or not valid — 5 invoices, 3 parties', 'type', 'Type the GSTIN once per party: fixes every invoice of that party'),
 ('Invoice number used twice in the year — 2 pairs', 'ask', 'Pick which invoice keeps the number; the other gets "/A"'),
 ('Missing HSN — 41 invoices', 'auto', 'One code per sales ledger (the one Tally uses most)'),
 ('Summary entries with an e-invoice (IRN) — 3', 'ask', '"Not a summary: report as B2B", one tap for all'),
 ('Advances: rate assumed 18% — 4', 'ask', 'One rate for all ticked'),
 ('Tax does not fit a GST rate — 2 invoices', 'man', 'Money: change the rate or the value in Tally. Not changed here'),
 ('E-invoice (IRN) missing — 2 invoices', 'man', 'Only the IRP makes an IRN'),
]
sec1 = ('<section class="dash-card fx"><h3>What to fix (104)</h3><p class="note">GSTR-1 for Mar-2026: 104 errors before filing, by kind. <b>Every list works the same way:</b></p>'
 '<div class="bf-steps"><span><b>1</b> Tick rows, or Select all</span><span><b>2</b> Fix selected</span><span><b>3</b> One choice, if FinCom cannot tell</span><span><b>4</b> Check before → after (totals unchanged)</span><span><b>5</b> Fixed / Failed / Waiting, with Undo</span></div>'
 '<div class="bf-legend">' + tag('auto') + ' FinCom knows the one answer ' + tag('ask') + ' one choice from you ' + tag('type') + ' a GSTIN / PAN typed once per party ' + tag('man') + ' stays manual, the reason said</div>'
 '<div class="fx-g"><button class="fx-h" aria-expanded="true"><span aria-hidden="true">▾</span> <b>Invoice number longer than 16 characters — 5 invoices</b></button><div class="fx-b">'
 '<p class="note">The portal takes at most 16 characters. <b>3 can be shortened automatically</b> (drop the year: still unique in 2025-26), 1 needs your choice, 1 has an e-invoice and stays manual.</p>'
 '<div class="gf-chips"><button class="gf-chip on">All <b>5</b></button><button class="gf-chip">Fix automatically <b>3</b></button><button class="gf-chip warn">Needs your choice <b>1</b></button><button class="gf-chip">Cannot fix here <b>1</b></button>'
 '<span class="note" style="margin-left:8px">Search <input class="bf-sel" placeholder="party, number…" style="width:150px"></span></div>'
 '<div class="bf-bar"><label>' + cb() + ' Select all 4 in this list</label><span class="note">4 selected · 3 can be fixed automatically · 1 needs your choice</span><span class="sp"></span><button class="linkbtn">Clear</button><button class="btn primary">Fix selected (4)</button></div>'
 '<div class="bk-tablewrap"><table class="bk-table tg-fit bf-t"><thead><tr><th style="width:34px">' + cb() + '</th><th class="dt">Date</th><th>Number</th><th>Party</th><th class="n">Taxable</th><th>What FinCom will change</th><th>Fix</th><th></th></tr></thead><tbody>'
 + ''.join(trow(r) for r in rows1) + '</tbody></table></div><div class="bf-cards">' + ''.join(crow(r) for r in rows1) + '</div></div></div>'
 '<h4 style="margin:16px 0 6px">Other lists this month — the same ticks and Fix selected in each</h4>'
 + ''.join('<div class="bf-g"><span aria-hidden="true">▸</span><b>%s</b>%s<span class="note">%s</span></div>' % (t, tag(k), w) for t, k, w in groups) + '</section>')
page('1-pattern', gst_prefix(), sec1)

# ---------- 2. invoice number: renumber preview ----------
prev = [
 ('SR/2025-26/000412', '04-Mar-2026', 'Marigold Caterers', 'SR/2025-26/000412', 'SR/000412', '₹14,632.00', 'Year dropped · unique in 2025-26'),
 ('SR/2025-26/000421', '06-Mar-2026', 'Banyan Tent House', 'SR/2025-26/000421', 'SR/000421', '₹47,200.00', 'Year dropped · unique in 2025-26'),
 ('SR/2025-26/000433', '09-Mar-2026', 'Lotus Light &amp; Sound', 'SR/2025-26/000433', 'SR/000433', '₹25,724.00', 'Year dropped · unique in 2025-26'),
 ('EXP/2025-26/LUT/0007', '12-Mar-2026', 'Saffron Weddings', 'EXP/2025-26/LUT/0007', 'EXP/LUT/0007', '₹86,494.00', 'Your choice: year dropped'),
 ('SR/0388', '22-Mar-2026', 'Peacock Decor LLP', 'SR/0388', 'SR/0388/A', '₹14,750.00', 'Used twice: SR/0388 of 02-Mar-2026 keeps the number'),
]
drw2 = ('<div class="drawer-scrim bf-x"></div><aside class="drawer bf-x"><div class="drawer-head"><div><b>Renumber 5 invoices in FinCom — check first</b><div class="note">Invoice numbers · GSTR-1 Mar-2026</div></div><button class="btn small">✕ Close</button></div>'
 '<div class="bf-sum"><div class="g"><b>5</b>new numbers in FinCom\'s GSTR-1</div><div class="y"><b>0</b>left for you</div><div class="r"><b>1</b>not changed (e-invoice)</div><div><b>₹1,88,800.00</b>invoice totals: no change</div></div>'
 '<div class="bf-box how"><h4>What FinCom does</h4><ul class="note" style="margin:0;padding-left:18px">'
 '<li>GSTR-1 and its JSON carry the new number. <b>Tally and the customer\'s copy still show the old number</b>; each row says so until Tally changes.</li>'
 '<li>Every new number is checked: 16 characters or fewer, only letters, digits, / and -, not only zeros, and used once in 2025-26 (sales, credit and debit notes together).</li>'
 '<li>Never on an invoice with an e-invoice (IRN) or e-way bill: the IRP holds that number. Filed months are asked first.</li>'
 '<li>A credit note that cites an invoice you renumber cites the new number too. <b>Undo</b> per row or all.</li></ul></div>'
 '<div class="bk-tablewrap"><table class="bk-table tg-fit bf-t"><thead><tr><th>Invoice</th><th>Party</th><th>Number: before → after</th><th class="n">Invoice total</th><th>Why this number</th></tr></thead><tbody>'
 + ''.join('<tr><td class="no">%s%s</td><td>%s</td><td>%s</td><td class="n">%s%s</td><td class="bf-ch">%s</td></tr>' % (n, nr(d), p, ba(b, a), t, nr('unchanged'), w) for n, d, p, b, a, t, w in prev)
 + '</tbody></table></div><div class="bf-cards">'
 + ''.join('<div class="bf-card sel">%s<div class="m"><div class="r1"><span>%s</span><span>%s</span></div><div class="r2">%s · %s</div><div class="r3">%s</div></div></div>' % (cb(1), p, t, d, w, ba(b, a).replace('<span class="bf-arrow">', '<br><span class="bf-arrow" style="padding-left:0">')) for n, d, p, b, a, t, w in prev)
 + '</div><div class="bf-box"><h4>Used twice: which one keeps SR/0388?</h4>'
 '<label class="bf-opt on"><input type="radio" name="d" checked><span><b>The earlier one keeps it</b> — SR/0388 of 02-Mar-2026 (Coral Florists, ₹9,250.00)<small>The later one, of 22-Mar-2026 (Peacock Decor LLP), becomes SR/0388/A. Tell Peacock Decor: their copy says SR/0388.</small></span></label>'
 '<label class="bf-opt"><input type="radio" name="d"><span><b>The later one keeps it</b><small>Coral Florists\' invoice becomes SR/0388/A.</small></span></label></div>'
 '<p class="note bf-off"><label>' + cb(False, True) + ' Also change the number in Tally</label> — off: the owner has not switched on Tally changes from here (approved request, not in use yet).</p>'
 '<div class="bf-foot"><label class="note">' + cb(True) + ' I have checked these 5 new numbers</label><span class="sp"></span><button class="btn">Cancel</button><button class="btn primary">Renumber 5 in FinCom</button></div></aside>')
page('2-invoice-renumber', gst_prefix(), sec1, drw2)

# ---------- 3. 2B GSTIN pick ----------
sec3 = sec1.replace('What to fix (104)', 'What to fix (12)').replace('GSTR-1 for Mar-2026: 104 errors', 'GSTR-3B for Mar-2026: 12 errors')
drw3 = ('<div class="drawer-scrim bf-x"></div><aside class="drawer bf-x"><div class="drawer-head"><div><b>6 purchase bills with no supplier GSTIN — 3 suppliers</b><div class="note">GSTR-2B for Mar-2026 has bills with the same number and amount. Pick the supplier\'s GSTIN once; it fixes all their bills.</div></div><button class="btn small">✕ Close</button></div>'
 '<div class="bk-tablewrap"><table class="bk-table tg-fit bf-t"><thead><tr><th>Supplier in Tally</th><th>Bills</th><th>Found in 2B (same bill no. and amount)</th><th>GSTIN to use</th></tr></thead><tbody>'
 '<tr class="sel"><td>Shree Ganesh Packaging<small class="nr" style="display:block">no GSTIN on the ledger</small></td><td>3 bills · ₹1,41,600.00<small class="nr" style="display:block">PG/1182, PG/1190, PG/1207</small></td>'
 '<td><b>07AAQFS3318K1ZB</b> · SHREE GANESH PACKAGING CO<small class="nr" style="display:block">3 of 3 bills match · Delhi (07): CGST + SGST fits</small></td><td>' + tag('auto', 'Use 07AAQFS3318K1ZB') + '</td></tr>'
 '<tr class="sel"><td>Om Sai Transport<small class="nr" style="display:block">no GSTIN on the ledger</small></td><td>2 bills · ₹38,940.00<small class="nr" style="display:block">OST-77, OST-81</small></td>'
 '<td><label class="bf-opt on" style="margin:0 0 6px"><input type="radio" name="o" checked><span><b>06AAJPO4471C1ZD</b> · OM SAI TRANSPORT<small>2 of 2 match · Haryana (06): IGST fits</small></span></label>'
 '<label class="bf-opt" style="margin:0"><input type="radio" name="o"><span><b>06AAJPO4471C2ZC</b> · OM SAI TRANSPORT (BRANCH)<small>1 of 2 match · same PAN, another registration</small></span></label></td><td>' + tag('ask', 'Pick one') + '</td></tr>'
 '<tr><td>Raj Electricals<small class="nr" style="display:block">GSTIN on the ledger not valid: 07AABFR2209J1Z<b>X</b></small></td><td>1 bill · ₹11,800.00<small class="nr" style="display:block">RE/0921</small></td>'
 '<td class="bf-ch">Nothing in 2B with this bill number and amount.<span class="bf-sugg">07AABFR2209J1Z5 is one character away and valid</span></td>'
 '<td><input class="bf-in" value="07AABFR2209J1Z5"><span class="bf-mini">Type or paste · the check digit is checked</span></td></tr>'
 '</tbody></table></div><div class="bf-cards">'
 '<div class="bf-card sel">' + cb(1) + '<div class="m"><div class="r1"><span>Shree Ganesh Packaging</span><span>3 bills</span></div><div class="r2">₹1,41,600.00 · PG/1182, PG/1190, PG/1207</div><div class="r3"><b>07AAQFS3318K1ZB</b> in 2B · 3 of 3 match</div><div style="margin-top:6px">' + tag('auto', 'Use this GSTIN') + '</div></div></div>'
 '<div class="bf-card sel">' + cb(1) + '<div class="m"><div class="r1"><span>Om Sai Transport</span><span>2 bills</span></div><div class="r2">₹38,940.00 · OST-77, OST-81</div><div class="r3"><label class="bf-opt on" style="margin:4px 0"><input type="radio" name="o2" checked><span><b>06AAJPO4471C1ZD</b><small>2 of 2 match</small></span></label><label class="bf-opt" style="margin:4px 0"><input type="radio" name="o2"><span><b>06AAJPO4471C2ZC</b><small>1 of 2 match · branch</small></span></label></div></div></div>'
 '<div class="bf-card">' + cb() + '<div class="m"><div class="r1"><span>Raj Electricals</span><span>1 bill</span></div><div class="r2">₹11,800.00 · RE/0921 · not in 2B</div><div class="r3"><input class="bf-in" value="07AABFR2209J1Z5"><span class="bf-sugg">one character away and valid</span></div></div></div>'
 '</div><div class="bf-box how"><h4>What FinCom does</h4><ul class="note" style="margin:0;padding-left:18px">'
 '<li>Keeps the GSTIN with the client\'s books for these suppliers: 2B matching and the credit in GSTR-3B use it. <b>Tally still shows no GSTIN</b> on the ledger until it is entered there.</li>'
 '<li>If the GSTIN\'s state does not fit the tax charged (IGST vs CGST + SGST), the bill goes to "Tax type does not match" — it is not changed here.</li>'
 '<li>Bill amounts and credit are not changed by this; the credit follows 2B as usual. Filed months are asked first. <b>Undo</b> per supplier.</li></ul></div>'
 '<p class="note bf-off"><label>' + cb(False, True) + ' Also put the GSTIN on the ledger in Tally</label> — off until the owner switches it on.</p>'
 '<div class="bf-foot"><span class="note">3 suppliers · 6 bills · next you see each bill before → after</span><span class="sp"></span><button class="btn">Back</button><button class="btn primary">Apply to 3 suppliers</button></div></aside>')
page('3-gstin-from-2b', gst_prefix('GSTR-3B', 12), sec3, drw3)

# ---------- TDS list (behind the sheets) ----------
trows = [
 (1, 'Arvind Kumar Sharma', 'No PAN', '194C', '18-Nov-2025', '₹48,000.00', '<span class="bf-ch">20% due without a PAN (206AA); 2% deducted</span>', 'type'),
 (1, 'Kavya Interiors', 'PAN AAKFK7781 (9 characters)', '194C', '02-Dec-2025', '₹1,20,000.00', '<span class="bf-ch">PAN has 9 characters</span>', 'type'),
 (1, 'Nimbus Softech LLP', 'No PAN · GSTIN 07AAPFN6612D1ZS', '194J(b)', '11-Dec-2025', '₹2,40,000.00', ba('no PAN', 'AAPFN6612D (from the GSTIN)'), 'auto'),
 (0, 'Rohit Bansal', 'PAN BQRPB4410K · inoperative', '194I(b)', '01-Oct-2025', '₹60,000.00', '<span class="bf-ch">PAN inoperative (not linked to Aadhaar): only he can fix it</span>', 'man'),
]
def ttr(r):
    on, p, sub, s, d, a, chg, k = r
    return '<tr class="%s"><td>%s</td><td>%s%s</td><td>%s</td><td class="dt">%s</td><td class="n">%s</td><td>%s</td><td>%s</td></tr>' % ('sel' if on else '', cb(on, k == 'man'), p, nr(sub), s, d, a, chg, tag(k))
tsec = ('<section class="dash-card fx"><h3>Before the file is made (23)</h3><p class="note">26Q Q3 2025-26: the same ticks and Fix selected as GST. TDS fixes stay in FinCom; the TDS deducted and paid is never changed by them.</p>'
 '<div class="fx-g"><button class="fx-h" aria-expanded="true"><span aria-hidden="true">▾</span> <b>Deductees without a valid, operative PAN — 4 deductees, 9 deductions</b></button><div class="fx-b">'
 '<div class="gf-chips"><button class="gf-chip on">All <b>4</b></button><button class="gf-chip">From the GSTIN <b>1</b></button><button class="gf-chip warn">Type once <b>2</b></button><button class="gf-chip">Cannot fix here <b>1</b></button></div>'
 '<div class="bf-bar"><label>' + cb() + ' Select all 3 in this list</label><span class="note">3 selected · 1 automatic · 2 to type</span><span class="sp"></span><button class="linkbtn">Clear</button><button class="btn primary">Fix selected (3)</button></div>'
 '<div class="bk-tablewrap"><table class="bk-table tg-fit bf-t"><thead><tr><th style="width:34px">' + cb() + '</th><th>Deductee</th><th>Section</th><th class="dt">Last deduction</th><th class="n">Paid</th><th>What FinCom will change</th><th>Fix</th></tr></thead><tbody>'
 + ''.join(ttr(r) for r in trows) + '</tbody></table></div><div class="bf-cards">' + ''.join('<div class="bf-card%s">%s<div class="m"><div class="r1"><span>%s</span><span>%s</span></div><div class="r2">%s · %s · %s</div><div class="r3">%s</div><div style="margin-top:6px">%s</div></div></div>' % (' sel' if on else '', cb(on, k == 'man'), p, a, sub, sc, d, chg, tag(k)) for on, p, sub, sc, d, a, chg, k in trows) + '</div></div></div>'
 '<h4 style="margin:16px 0 6px">Other lists in this return</h4>'
 + ''.join('<div class="bf-g"><span aria-hidden="true">▸</span><b>%s</b>%s<span class="note">%s</span></div>' % (t, tag(k), w) for t, k, w in [
   ('Rate questions — 7 deductions', 'ask', 'Section wrong, certificate, or the booked rate is right: one choice'),
   ('Split deductions gone stale — 2', 'auto', 'Undo and split again by the same rule'),
   ('Challan used beyond its tax — 1', 'ask', 'Take the newest deductions off, or move them'),
   ('Payment code to confirm — 3', 'ask', 'One code for all ticked'),
   ('Interest ₹1,840.00 due (201(1A))', 'man', 'Worked out, not an error: pay it on a challan'),
   ('TRACES defaults — 1', 'man', 'Pay and file a correction on TRACES')]) + '</section>')

# ---------- 4. TDS PAN sheet ----------
drw4 = ('<div class="drawer-scrim bf-x"></div><aside class="drawer bf-x"><div class="drawer-head"><div><b>PAN for 3 deductees — type once, fixes every deduction</b><div class="note">26Q · Q3 2025-26 · 7 deductions</div></div><button class="btn small">✕ Close</button></div>'
 '<div class="bk-tablewrap"><table class="bk-table tg-fit bf-t"><thead><tr><th>Deductee</th><th>Deductions</th><th>PAN</th><th>Check</th><th>Then</th></tr></thead><tbody>'
 '<tr class="sel"><td>Nimbus Softech LLP' + nr('Firm · GSTIN 07AAPFN6612D1ZS') + '</td><td>3 · ₹24,000.00 TDS</td><td><input class="bf-in ok" value="AAPFN6612D"><span class="bf-sugg">From the GSTIN on its ledger</span></td>'
 '<td>' + tag('ok', 'Valid · F = firm') + '<span class="bf-mini">Not checked with the portal</span></td><td class="bf-ch">Rate question goes away: 10% deducted, 10% due</td></tr>'
 '<tr class="sel"><td>Arvind Kumar Sharma' + nr('Individual · no PAN anywhere') + '</td><td>2 · ₹960.00 TDS</td><td><input class="bf-in ok" value="BHXPS2207Q"><span class="bf-mini">Typed</span></td>'
 '<td>' + tag('ok', 'Valid · P = person') + '<span class="bf-mini">5th letter S: fits "Sharma"</span></td><td class="bf-ch">20% no longer due: 1% for an individual. <b>₹960.00 was deducted (2%)</b> — kept as deducted</td></tr>'
 '<tr class="sel"><td>Kavya Interiors' + nr('Firm · PAN in Tally AAKFK7781') + '</td><td>2 · ₹2,400.00 TDS</td><td><input class="bf-in bad" value="AAKFK7781"><span class="bf-sugg">Last year\'s 26Q had AAKFK7781M</span></td>'
 '<td>' + tag('bad', '9 characters') + '<span class="bf-mini">Tap the suggestion or type it</span></td><td class="bf-ch">Waits until the PAN is valid</td></tr>'
 '</tbody></table></div><div class="bf-cards">'
 '<div class="bf-card sel">' + cb(1) + '<div class="m"><div class="r1"><span>Nimbus Softech LLP</span><span>3 rows</span></div><div class="r2">Firm · from the GSTIN</div><div class="r3"><input class="bf-in ok" value="AAPFN6612D"> ' + tag('ok', 'Valid') + '<span class="bf-mini">Rate question goes away</span></div></div></div>'
 '<div class="bf-card sel">' + cb(1) + '<div class="m"><div class="r1"><span>Arvind Kumar Sharma</span><span>2 rows</span></div><div class="r2">Individual · typed</div><div class="r3"><input class="bf-in ok" value="BHXPS2207Q"> ' + tag('ok', 'Valid') + '<span class="bf-mini">20% no longer due; TDS as deducted</span></div></div></div>'
 '<div class="bf-card sel">' + cb(1) + '<div class="m"><div class="r1"><span>Kavya Interiors</span><span>2 rows</span></div><div class="r2">Firm · Tally has 9 characters</div><div class="r3"><input class="bf-in bad" value="AAKFK7781"> ' + tag('bad', '9 characters') + '<span class="bf-sugg">Last year: AAKFK7781M</span></div></div></div>'
 '</div><p class="note">Many at once? <button class="linkbtn">Paste names and PANs, or an Excel</button></p>'
 '<div class="bf-box how"><h4>What FinCom does</h4><ul class="note" style="margin:0;padding-left:18px">'
 '<li>Keeps the PAN in FinCom\'s PAN book for this client: the 26Q file, Form 16A and the rate checks use it. <b>Tally still shows the old PAN</b> on the ledger.</li>'
 '<li>The TDS deducted and paid is not changed. If less was deducted than due, the row stays "short ₹…" with its interest.</li>'
 '<li>FinCom checks the form (10 characters, the 4th letter fits the deductee type) but cannot see if a PAN is operative: check it on the portal.</li>'
 '<li>A filed quarter is not changed here: it is listed as "file a correction (PAN)". <b>Undo</b> per deductee.</li></ul></div>'
 '<p class="note bf-off"><label>' + cb(False, True) + ' Also put the PAN on the ledger in Tally</label> — off until the owner switches it on.</p>'
 '<div class="bf-foot"><label class="note">' + cb(True) + ' I have checked these PANs</label><span class="sp"></span><button class="btn">Cancel</button><button class="btn primary">Save 2 PANs in FinCom</button></div></aside>')
page('4-tds-pan', tds_prefix(), tsec, drw4, crumb='TDS')

# ---------- 5. TDS section / rate choice ----------
rq = [
 ('Pixel Studio', 'AAGFP3321H', '12-Nov-2025', '₹50,000.00', '194C · 2%', '₹1,000.00', 'Design work: 194J(b) 10% would be ₹5,000.00'),
 ('Pixel Studio', 'AAGFP3321H', '10-Dec-2025', '₹35,000.00', '194C · 2%', '₹700.00', '194J(b) 10% would be ₹3,500.00'),
 ('Metro Facility Services', 'AAECM5512L', '05-Oct-2025', '₹1,80,000.00', '194C · 1%', '₹1,800.00', 'Certificate 197 MFS/24 at 0.5% on file'),
 ('Green Leaf Caterers', 'ABKPG8890M', '21-Dec-2025', '₹42,000.00', '194C · 1%', '₹420.00', 'Individual: 1% is the law\'s rate; Tally\'s nature says 2%'),
]
drw5 = ('<div class="drawer-scrim bf-x"></div><aside class="drawer bf-x"><div class="drawer-head"><div><b>4 rate questions: FinCom cannot tell which is right</b><div class="note">The TDS deducted does not fit the section\'s rate. The TDS itself never changes here.</div></div><button class="btn small">✕ Close</button></div>'
 '<p style="margin:12px 0 4px"><b>For all 4 selected, what is right?</b></p>'
 '<label class="bf-opt"><input type="radio" name="r"><span><b>The section is wrong</b> — change the section, keep the TDS<small>Pick the section: <select class="bf-sel"><option>194J(b) professional / technical, 10%</option></select> · rows that then fall short show "short ₹…" with interest</small></span></label>'
 '<label class="bf-opt on"><input type="radio" name="r" checked><span><b>As FinCom suggests for each</b> — section for Pixel Studio, the certificate for Metro, the rate written for Green Leaf<small>Each row\'s suggestion is in the table; change any row on its own.</small></span></label>'
 '<label class="bf-opt"><input type="radio" name="r"><span><b>The booked rate is right</b> — give the reason once<small>Lower rate under a certificate, or a declaration (remark A / B / T); kept with the rows</small></span></label>'
 '<label class="bf-opt"><input type="radio" name="r"><span><b>Leave these</b> — I will check them<small>They stay in the list.</small></span></label>'
 '<div class="bk-tablewrap" style="margin-top:12px"><table class="bk-table tg-fit bf-t"><thead><tr><th style="width:34px">' + cb(1) + '</th><th>Deductee</th><th class="dt">Date</th><th class="n">Paid</th><th>Booked</th><th class="n">TDS</th><th>Why asked</th><th>For this one</th></tr></thead><tbody>'
 + ''.join('<tr class="sel"><td>%s</td><td>%s%s</td><td class="dt">%s</td><td class="n">%s</td><td>%s</td><td class="n">%s%s</td><td class="bf-ch">%s</td><td><select class="bf-sel"><option>%s</option></select></td></tr>'
           % (cb(1), p, nr(pan), d, a, bk, t, nr('unchanged'), w, s) for (p, pan, d, a, bk, t, w), s in zip(rq, ['Section → 194J(b) · short ₹4,000.00', 'Section → 194J(b) · short ₹2,800.00', 'Certificate MFS/24 · 0.5% · remark A', 'Rate written 1% · Tally nature 2%']))
 + '</tbody></table></div><div class="bf-cards">'
 + ''.join('<div class="bf-card sel">%s<div class="m"><div class="r1"><span>%s</span><span>%s</span></div><div class="r2">%s · %s · TDS %s</div><div class="r3">%s</div><div style="margin-top:6px"><select class="bf-sel"><option>%s</option></select></div></div></div>'
           % (cb(1), p, a, d, bk, t, w, s) for (p, pan, d, a, bk, t, w), s in zip(rq, ['Section → 194J(b)', 'Section → 194J(b)', 'Certificate MFS/24', 'Rate written 1%']))
 + '</div><div class="bf-box"><h4>Before you apply</h4><ul class="note" style="margin:0;padding-left:18px"><li>TDS total ₹3,920.00 before and after: <b>no change</b>. Short deduction shown: ₹6,800.00 (Pixel Studio) — deduct it from the next payment; interest under 201(1A) is worked out.</li>'
 '<li>Certificate MFS/24: ₹1,80,000.00 of its ₹10,00,000.00 limit used, valid to 31-Mar-2026, PAN matches.</li><li>Tally\'s nature of payment still says 194C for Pixel Studio: FinCom\'s return uses 194J(b).</li></ul></div>'
 '<div class="bf-foot"><span class="note">Applied to 4 · next you see the before → after of each</span><span class="sp"></span><button class="btn">Back</button><button class="btn primary">Apply to 4 selected</button></div></aside>')
tsec5 = tsec.replace('<b>Rate questions — 7 deductions</b>', '<b>Deductees without a valid PAN — 4</b>').replace('Section wrong, certificate, or the booked rate is right: one choice', 'Type the PAN once per deductee').replace('Deductees without a valid, operative PAN — 4 deductees, 9 deductions', 'Rate questions — 7 deductions')
page('5-tds-rate-choice', tds_prefix(), tsec5, drw5, crumb='TDS')
print('ok')
