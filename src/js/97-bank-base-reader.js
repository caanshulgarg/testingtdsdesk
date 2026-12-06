/* @react-lazy: begin 97-bank-base-reader.js (the React app loads this file with 96-bank-overlap.js: app/src/lib/bankOverlap.js; build.py react_parts) */
/* ================================================================== */
/* The bank reader as it was before next-fix-bank-plus (staging-next  */
/* 94e7e49ca), kept to check the reader of today against it            */
/* ================================================================== */
// The rule for the reader (owner, review of 05-Dec-2026): a statement the earlier reader read right is read the same way
// now. A line it read and did not hold is never dropped, turned round or held by today's reader. readStatement
// (src/js/21) reads a file both ways, and keeps today's reading only when it proves better (BankBase.keeps): every line
// the earlier reading did not hold is in it, not held, on the same side, unless the file itself states the other side (a
// "+", Dr/Cr, a sign, its own Withdrawal and Deposit columns) or the earlier reader had turned that line round. Otherwise
// the statement is read entirely as the earlier reader read it (meta.baseRead: its own balance check, checkBalances).
// The functions below are the earlier ones as they were, word for word, except that the PDF reader takes the pages already
// read (pdfTextPages) instead of opening the file a second time. Nothing here is used for anything else.
const BankBase = (() => {
  const MONEY_TOKEN = /^-?[\d,]+\.\d{2}(cr|dr|-)?$/i;        // "500.00-": a trailing minus (bankAmount)
  const BANK_NAMES = [["HDFC","HDFC Bank"],["ICIC","ICICI Bank"],["SBIN","State Bank of India"],["UTIB","Axis Bank"],["KKBK","Kotak Mahindra Bank"],["PUNB","Punjab National Bank"],
    ["BARB","Bank of Baroda"],["YESB","Yes Bank"],["IDFB","IDFC First Bank"],["INDB","IndusInd Bank"],["CNRB","Canara Bank"],["UBIN","Union Bank of India"],["BKID","Bank of India"],
    ["CBIN","Central Bank of India"],["IDIB","Indian Bank"],["UCBA","UCO Bank"],["FDRL","Federal Bank"],["RATN","RBL Bank"],["AUBL","AU Small Finance Bank"],["IOBA","Indian Overseas Bank"],["MAHB","Bank of Maharashtra"],["PSIB","Punjab & Sind Bank"]];
  function bankAmount(v){
    if (v == null || v === "") return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    // (a minus as U+2212 or a dash, as PDF-to-Excel copies write it; 1.234,50 is no Indian figure, never read as 1.2345:
    // next-fix-audit-imports)
    if (/\.\d{3},\d{1,2}$/.test(String(v).trim())) return null;
    let s = String(v).replace(/[₹,\s]/g, "").replace(/^(rs\.?|inr)/i, "").replace(/^[\u2212\u2013\u2014](?=\d)/, "-");
    if (!s || /^[-–—]+$/.test(s)) return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)){ neg = true; s = s.slice(1, -1); }
    if (/\d-$/.test(s)){ neg = true; s = s.slice(0, -1); }          // "500.00-": a trailing minus
    if (/dr\.?$/i.test(s)){ neg = true; s = s.replace(/dr\.?$/i, ""); }
    s = s.replace(/cr\.?$/i, "");
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    const n = parseFloat(s);
    return isFinite(n) ? (neg ? -Math.abs(n) : n) : null;
  }
  function fixOcrNumber(s){ return /^[\dOoIlS,.]+$/.test(s) && /\d/.test(s) && /[.,]/.test(s) ? s.replace(/[Oo]/g, "0").replace(/[Il]/g, "1").replace(/S/g, "5") : s; }
  // (review 8) the earlier reader's own column helpers, word for word: today's ones read a '+' before a figure as money
  // (MONEY_TOKEN, bankAmount), so the earlier reading taken through them was not the earlier reader's
  function findHeader(grid){
    for (let i = 0; i < Math.min(grid.length, 80); i++){
      const row = grid[i] || [];
      const next = grid[i + 1] || [];
      const cols = {};
      const width = Math.max(row.length, next.length);
      for (let c = 0; c < width; c++){
        let k = classifyHeader(row[c]);
        // two-line headings: "Withdrawal" / "Amt."
        if (!k && cellText(row[c]) && cellText(next[c]) && !bankDate(next[c]) && bankAmount(next[c]) === null) k = classifyHeader(cellText(row[c]) + " " + cellText(next[c]));
        if (!k) continue;
        if (k === "drcr" && cols.drcr !== undefined) continue;          // Kotak: a second Dr/Cr belongs to the balance
        if (cols[k] === undefined) cols[k] = c;
      }
      if (cols.date === undefined && cols.valueDate !== undefined){ cols.date = cols.valueDate; }
      const hasAmounts = (cols.debit !== undefined && cols.credit !== undefined) || cols.amount !== undefined;
      if (cols.date !== undefined && cols.narr !== undefined && hasAmounts) return {at: i, cols};
    }
    return null;
  }
  function splitPiece(it){
    const words = it.s.split(/\s+/).filter(Boolean);
    const numeric = words.filter(w => MONEY_TOKEN.test(w) || DATE_TOKEN.test(w) || /^(cr|dr)\.?$/i.test(w)).length;
    if (words.length < 2 || numeric < 2 || numeric < words.length - 1) return [it];
    const total = it.s.length, out = [];
    let pos = 0;
    words.forEach(w => {
      const at = it.s.indexOf(w, pos); pos = at + w.length;
      out.push({s: w, x: it.x + it.w * at / total, w: it.w * w.length / total, y: it.y, h: it.h});
    });
    return out;
  }
  function headerBand(items){
    // group into lines
    const lines = [];
    items.slice().sort((a, b) => b.y - a.y).forEach(it => {
      let ln = lines.find(l => Math.abs(l.y - it.y) <= 1.5);
      if (!ln){ ln = {y: it.y, items: []}; lines.push(ln); }
      ln.items.push(it);
    });
    lines.sort((a, b) => b.y - a.y);
    const dataLike = ln => ln.items.some(it => DATE_TOKEN.test(it.s) || MONEY_TOKEN.test(it.s.replace(/\s/g, "")) || /^[\d,]+\.\d{0,2}$/.test(it.s) || /\d{1,2}[\/\-][a-z]{3}[\/\-]\d{2}/i.test(it.s));
    for (let li = 0; li < lines.length; li++){
      if (!lines[li].items.some(it => /balance/i.test(it.s) && it.s.length < 30)) continue;
      // the heading may span a few lines above and below the "Balance" line
      let lo = li, hi = li;
      while (lo > 0 && lines[lo - 1].y - lines[lo].y <= 14 && !dataLike(lines[lo - 1])) lo--;
      while (hi < lines.length - 1 && lines[hi].y - lines[hi + 1].y <= 14 && !dataLike(lines[hi + 1])) hi++;
      const band = [];
      for (let i = lo; i <= hi; i++) lines[i].items.forEach(it => { if (it.s.length < 40) band.push(it); });
      const clusters = [];
      band.slice().sort((a, b) => a.x - b.x).forEach(it => {
        const c = clusters.find(c => it.x < c.r + 3 && it.x + it.w > c.x - 3);
        if (c){ c.items.push(it); c.x = Math.min(c.x, it.x); c.r = Math.max(c.r, it.x + it.w); }
        else clusters.push({x: it.x, r: it.x + it.w, items: [it]});
      });
      clusters.sort((a, b) => a.x - b.x);
      const cols = clusters.map(c => {
        const text = c.items.sort((a, b) => b.y - a.y || a.x - b.x).map(i => i.s).join(" ");
        return {k: classifyHeader(text), x: c.x, r: c.r, text};
      });
      const has = k => cols.some(c => c.k === k);
      if ((has("date") || has("valueDate")) && has("narr") && ((has("debit") && has("credit")) || has("amount"))){
        const seen = new Set();
        cols.forEach(c => { if (c.k && seen.has(c.k)) c.k = ""; else if (c.k) seen.add(c.k); });
        if (!has("date")) cols.forEach(c => { if (c.k === "valueDate") c.k = "date"; });
        const top = Math.max(...band.map(i => i.y + i.h)), bottom = Math.min(...band.map(i => i.y));
        return {cols, top, bottom};
      }
    }
    return null;
  }
  function assignColumn(it, cols){
    const s0 = it.s.replace(/\s/g, "");
    const moneyish = MONEY_TOKEN.test(s0);
    let best = null, bo = 0;
    cols.forEach(c => { const ov = overlapOf(it, c); if (ov > bo){ bo = ov; best = c; } });
    if (moneyish && (!best || !NUMERIC_COLS.includes(best.k))){
      // amounts are right-aligned and may stick out of the heading: nearest right edge among amount columns
      let nb = null, bd = 1e9;
      cols.filter(c => NUMERIC_COLS.includes(c.k)).forEach(c => { const d = Math.abs((it.x + it.w) - c.r); if (d < bd){ bd = d; nb = c; } });
      if (nb && (!best || bd < 40)) return nb.k;
    }
    if (/^(cr|dr)\.?$/i.test(it.s)){ const c = cols.find(c => c.k === "drcr"); if (c) return "drcr"; }
    if (best) return best.k;
    // outside every heading: nearest centre, but only for text columns
    let nb = null, bd = 1e9;
    cols.forEach(c => { const d = Math.abs((it.x + it.w / 2) - (c.x + c.r) / 2); if (d < bd){ bd = d; nb = c; } });
    return nb && bd < 60 ? nb.k : "";
  }
  function joinOcrWords(items){
    const lines = [];
    items.slice().sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => {
      let ln = lines.find(l => Math.abs(l.y - it.y) <= Math.max(l.h, it.h) * 0.5);
      if (!ln){ ln = {y: it.y, h: it.h, items: []}; lines.push(ln); }
      ln.items.push(it);
    });
    const out = [];
    lines.forEach(l => {
      l.items.sort((a, b) => a.x - b.x);
      let cur = null;
      l.items = l.items.filter(it => !/^[|¦!\[\]_]+$/.test(it.s)).map(it => Object.assign({}, it, {s: it.s.replace(/^[|¦]+\s*|\s*[|¦]+$/g, "")})).filter(it => it.s);
      l.items.forEach(it => {
        const numeric = MONEY_TOKEN.test(it.s) || DATE_TOKEN.test(it.s) || /^\d{1,2}$/.test(it.s) || /^(19|20)\d{2}$/.test(it.s) || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?$/i.test(it.s);
        if (cur && !numeric && !cur.numeric && it.x - (cur.x + cur.w) < Math.max(it.h, cur.h) * 0.9){ cur.s += " " + it.s; cur.w = it.x + it.w - cur.x; }
        else { cur = Object.assign({}, it, {numeric}); out.push(cur); }
      });
    });
    return out;
  }
  function statementMeta(lines){
    const txt = lines.join("\n");
    const meta = {};
    const ac = txt.match(/(?:a\/?c|account)\s*(?:no|number|num)?\.?\s*[:\-]?\s*([0-9Xx*]{6,20})/i);
    if (ac) meta.acct = ac[1].toUpperCase();
    // ICICI's "DETAILED STATEMENT" heading: "Transactions List - -<COMPANY> (INR) - <account>"; it wins over an IFSC in a narration
    const icici = txt.match(/transactions?\s+list\s*-.*\([A-Z]{3}\)\s*-\s*(\d{9,18})/i);
    if (icici) meta.acct = icici[1];
    // the IFSC: labelled ("IFSC", "IFS Code"), or one of the bank the statement names: never just any IFSC-shaped word, which
    // may be a party's in a narration (audit of 22-Nov-2026: SBI read as Axis Bank, a new account each statement)
    const byName = BANK_NAMES.find(b => new RegExp("\\b" + b[1].replace(/ /g, "\\s*"), "i").test(txt)), U = txt.toUpperCase();
    const ifsc = U.match(/IFS(?:C)?(?:\s*CODE)?\s*[:\-]?\s*([A-Z]{4}0[A-Z0-9]{6})\b/) || (byName && U.match(new RegExp("\\b(" + byName[0] + "0[A-Z0-9]{6})\\b")));
    if (ifsc && !(icici && ifsc[1].slice(0, 4) !== "ICIC")) meta.ifsc = ifsc[1];
    const byIfsc = meta.ifsc && BANK_NAMES.find(b => b[0] === meta.ifsc.slice(0, 4));
    meta.bank = icici ? "ICICI Bank" : byIfsc ? byIfsc[1] : byName ? byName[1] : "";
    const D = "(\\d{1,2}[\\s\\/.\\-][A-Za-z0-9]{2,9}[\\s\\/.\\-]\\d{2,4}|\\S+)", per = txt.match(new RegExp("(?:from|period)(?:\\s*date)?\\s*[:\\-]?\\s*" + D + "\\s*(?:to|-)(?:\\s*date)?\\s*[:\\-]?\\s*" + D, "i"));
    if (per){ meta.from = bankDate(per[1]); meta.to = bankDate(per[2]); }
    const ob = txt.match(/(?:opening\s*bal(?:ance)?|bal(?:ance)?\s*(?:brought|b\/)\s*f(?:or)?w?(?:ar)?d?|b\/f\s*bal(?:ance)?)[^0-9\-]{0,20}(-?[\d,]+\.\d{2})\s*(dr|cr)?/i);
    if (ob) meta.opening = bankAmount(ob[1] + (ob[2] || ""));
    const cb = txt.match(/closing\s*balance[^0-9\-]{0,20}(-?[\d,]+\.\d{2})\s*(dr|cr)?/i);
    if (cb) meta.closing = bankAmount(cb[1] + (cb[2] || ""));
    // a balance printed with Cr is in credit: never read as an overdraft (checkBalances)
    if ((ob && /cr/i.test(ob[2] || "")) || (cb && /cr/i.test(cb[2] || ""))) meta.crPrinted = true;
    return meta;
  }
  function rowsFromCells(list, cols, getCell, rowText, opts){
    const out = [];
    let lastWasTxn = false, totals = false, cut = false;          // cut: a dated row above was not taken as a line
    for (const raw of list){
      const g = k => cols[k] === undefined ? "" : getCell(raw, cols[k]);
      // the statement's summary (HDFC: "Opening Balance | Debits | Credits | Closing Bal", its figures on the next row) is
      // not a transaction: an opening balance of 38,737.70 read as a date, the year's debits and credits as its amounts
      if (totals){ totals = false; const dc = g("date"); if (!/[a-z]{3}/i.test(rowText ? rowText(raw) : "") && !(typeof dc === "string" && bankDate(dc))){ lastWasTxn = false; continue; } }
      if (/opening\s*bal.*\b(debits?|withdrawals?|dr)\b.*\b(credits?|deposits?|cr)\b.*closing\s*bal/i.test(rowText ? rowText(raw) : "")){ totals = true; lastWasTxn = false; continue; }
      const date = bankDate(g("date"));
      let debit = bankAmount(g("debit")), credit = bankAmount(g("credit")), dirSure = !(opts && opts.guess) && cols.debit !== undefined && cols.credit !== undefined;
      if (cols.amount !== undefined){
        const a = bankAmount(g("amount")), t = cellText(g("drcr")).toUpperCase();
        if (a !== null){
          dirSure = a < 0 || /^[DC]|DR|CR|DEBIT|CREDIT|WITHDRAW|DEPOSIT/.test(t);
          if (/^D|DR|DEBIT|WITHDRAW/.test(t) || (a < 0 && !/CR/.test(t))){ debit = Math.abs(a); credit = null; }
          else { credit = Math.abs(a); debit = null; }
        }
      }
      const balRaw = g("balance");
      let balance = bankAmount(balRaw);
      const narr = cellText(g("narr")), ref = cellText(g("ref"));
      if (!date){
        const hasMoney = (debit || credit || balance !== null);
        const whole = rowText ? rowText(raw) : narr;
        const isFooter = /(opening|closing)\s*bal|total|page\s*\d|statement\s*summary|summary|generated\s*on|dr\s*count|cr\s*count|end\s*of\s*statement|\*{3,}/i.test(whole);
        if (!hasMoney && narr && lastWasTxn && !isFooter && !cellText(g("ref"))) out[out.length - 1].narr += " " + narr;
        else lastWasTxn = false;
        continue;
      }
      if (!debit && !credit){ if (["debit", "credit", "amount"].some(k => /\d/.test(cellText(g(k))) && bankAmount(g(k)) === null)) out.unread = (out.unread || 0) + 1; lastWasTxn = false; cut = true; continue; }
      // a line with money in both its Withdrawal and its Deposit column is no transaction (a totals row): said, never made
      if (debit && credit && cols.debit !== undefined && cols.credit !== undefined){ out.unread = (out.unread || 0) + 1; lastWasTxn = false; cut = true; continue; }
      lastWasTxn = true;
      // dirSure: the file states the direction (checkBalances never turns such a line round)
      out.push({date, valueDate: bankDate(g("valueDate")), narr, ref, page: raw.page || null, debit: debit ? Math.abs(debit) : 0, credit: credit ? Math.abs(credit) : 0, balance, dirSure});
      if (opts && opts.mark) opts.mark(out[out.length - 1], raw, cut);
      cut = false;
    }
    return out;
  }
  async function parseSheetStatement(file){
    const grids = await gridsFromSheet(file);
    for (const grid of grids){
      const h = findHeader(grid);
      if (!h) continue;
      const top = grid.slice(0, h.at).map(r => r.map(cellText).filter(Boolean).join(" "));
      const tail = grid.slice(h.at + 1).filter(r => !bankDate(r[h.cols.date])).map(r => r.map(cellText).filter(Boolean).join(" "));
      const meta = statementMeta(top.concat(tail));
      // each amount is a cell's own value under its own Withdrawal or Deposit heading (r.cell; checkBalances: gaps). Not so:
      // one Amount column with a Dr/Cr or Type column beside it (that column may be the balance's, or name the instrument);
      // a sheet with a second heading row further down (another account's lines pasted under); a row with cells beyond the
      // headings or whose Value Date is no date (its cells shifted: a comma in a CSV's narration)
      const c = h.cols, own = c.debit !== undefined && c.credit !== undefined && c.amount === undefined && !grid.slice(h.at + 1).some(r => classifyHeader((r || [])[c.date]) === "date");
      const wide = Math.max(...[grid[h.at] || [], grid[h.at + 1] || []].map((r, k) => k && r.some(x => bankDate(x)) ? 0 : r.reduce((a, x, i) => cellText(x) ? i + 1 : a, 0)));
      // nor a row with more or fewer cells than the file's dated rows mostly have (shifted inside the headings' width), nor
      // the line after a dated row that was not taken as a line (review 3)
      const last = r => (r || []).reduce((a, x, i) => cellText(x) ? i : a, -1), n = {};
      grid.slice(h.at + 1).forEach(r => { if (bankDate((r || [])[c.date])) n[last(r)] = (n[last(r)] || 0) + 1; });
      const usual = +Object.keys(n).sort((x, y) => n[y] - n[x])[0];
      const mark = (r, raw, cut) => { if (own && !cut && last(raw) === usual && !raw.slice(wide).some(x => cellText(x)) && (c.valueDate === undefined || c.valueDate === c.date || !cellText(raw[c.valueDate]) || bankDate(raw[c.valueDate]))) r.cell = true; };
      const rows = rowsFromCells(grid.slice(h.at + 1), h.cols, (r, c2) => r[c2], r => r.map(cellText).filter(Boolean).join(" "), {mark});
      return {meta, rows, source: "sheet"};
    }
    throw {code: "bank_no_header"};
  }
  function parsePdfStatement(pages){
    let cols = null, textChars = 0, lastRow = null;
    const allRows = [], metaLines = [];
    for (let p = 1; p <= pages.length; p++){
      let raw = pages[p - 1].items;
      textChars += raw.reduce((a, it) => a + it.s.length, 0);
      // page numbers, "End of Statement" and similar footers
      const footY = raw.filter(it => /^page\s*\d+(\s*of(\s*\d+)?)?$/i.test(it.s) || /end\s*of\s*(the\s*)?statement/i.test(it.s)).map(it => it.y);
      raw = raw.filter(it => !footY.some(y => Math.abs(y - it.y) <= 2) && !/^-{4,}.*-{4,}$/.test(it.s));
      const hb = headerBand(raw);
      let body = raw;
      if (hb){
        if (!cols) raw.filter(it => it.y > hb.top).sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => metaLines.push(it.s));
        cols = hb.cols;
        body = raw.filter(it => it.y < hb.bottom - 1);
      } else if (!cols){ raw.forEach(it => metaLines.push(it.s)); continue; }
      const tokens = [];
      body.forEach(it => splitPiece(it).forEach(t => { t.k = assignColumn(t, cols); if (t.k) tokens.push(t); }));
      joinWrappedDates(tokens);          // "01-Sep-" above "2026" (some ICICI statements) is one date
      const anchors = tokens.filter(t => t.k === "date" && bankDate(t.s)).sort((a, b) => b.y - a.y);
      const maxW = Math.max(1, ...tokens.filter(t => t.k === "narr").map(t => t.w));
      // centred cells (text above the date) or top-aligned cells (text runs down from the date)
      const centred = anchors.length && tokens.some(t => (t.k === "narr" || t.k === "ref") && t.y > anchors[0].y + 2 && anchors.length > 1 && t.y < anchors[0].y + (anchors[0].y - anchors[1].y) / 2);
      const rows = anchors.map(a => ({y: a.y, page: p, parts: {}}));
      tokens.forEach(t => {
        let r = null;
        if (!rows.length){ if (lastRow && !centred) r = lastRow; }
        else if (centred){
          let bi = -1, bd = 1e9;
          rows.forEach((x, i) => { const d = Math.abs(x.y - t.y); if (d < bd){ bd = d; bi = i; } });
          const x = rows[bi];
          const prevGap = bi > 0 ? rows[bi - 1].y - x.y : 40, nextGap = bi < rows.length - 1 ? x.y - rows[bi + 1].y : 40;
          if (bd <= Math.max((t.y > x.y ? prevGap : nextGap) * 0.75 + 2, 6)) r = x;
        } else {
          // the nearest date at or above this line; lines above the first date continue the previous page's last row
          for (const x of rows){ if (x.y >= t.y - 2){ r = x; } else break; }
          if (!r && lastRow && t.k !== "date") r = lastRow;
        }
        if (r) (r.parts[t.k] = r.parts[t.k] || []).push(t);
      });
      rows.forEach(r => { r.maxW = maxW; allRows.push(r); });
      if (rows.length) lastRow = rows[rows.length - 1];
    }
    if (textChars < 50) throw {code: "bank_scanned"};
    if (!cols) throw {code: "bank_no_header"};
    allRows.forEach(r => {
      r.cells = {};
      Object.keys(r.parts).forEach(k => {
        const ps = r.parts[k].sort((a, b) => b.y - a.y || a.x - b.x);
        if (k === "date" && ps.length > 1 && ps.every(t => bankDate(t.s))) r.cells.date = ps[0].s;
        else if (k === "date") r.cells.date = ps.find(t => bankDate(t.s)).s;
        else r.cells[k] = joinCell(k, ps, r.maxW);
      });
      r.text = Object.values(r.cells).join(" ");
    });
    const colIdx = {};
    cols.forEach(c => { if (c.k) colIdx[c.k] = c.k; });
    const meta = statementMeta(metaLines);
    const rows = rowsFromCells(allRows, colIdx, (r, k) => r.cells[k] || "", r => r.text, {guess: true});
    return {meta, rows, source: "pdf"};
  }
  function parseByHeadings(pages){
    let cols = null, lastRow = null;
    const allRows = [], metaLines = [];
    pages.forEach((pg, pgi) => {
      const pageNo = pg.page || pgi + 1;
      const raw = joinWrappedDateItems(pg.ocr ? joinOcrWords(pg.items) : pg.items);
      const hb = headerBand(raw);
      let body = raw;
      if (hb){ if (!cols) raw.filter(it => it.y > hb.top).forEach(it => metaLines.push(it.s)); cols = hb.cols; body = raw.filter(it => it.y < hb.bottom - 1); }
      else if (!cols){ raw.forEach(it => metaLines.push(it.s)); return; }
      const tokens = [];
      mergeWrapped(body).forEach(it => splitPiece(it).forEach(t => { t.k = assignColumn(t, cols); if (t.k) tokens.push(t); }));
      joinWrappedDates(tokens);          // "01-Sep-" above "2026" (some ICICI statements) is one date
      const anchors = tokens.filter(t => t.k === "date" && bankDate(t.s)).sort((a, b) => b.y - a.y);
      const rows = anchors.map(a => ({y: a.y, page: pageNo, parts: {}}));
      tokens.forEach(t => {
        let r = null;
        for (const x of rows){ if (x.y >= t.y - t.h * 0.6) r = x; else break; }
        if (!r && !rows.length) r = lastRow;
        if (r) (r.parts[t.k] = r.parts[t.k] || []).push(t);
      });
      rows.forEach(r => { r.page = pageNo; allRows.push(r); });
      if (rows.length) lastRow = rows[rows.length - 1];
    });
    if (!cols) return null;
    allRows.forEach(r => {
      r.cells = {};
      Object.keys(r.parts).forEach(k => {
        const ps = r.parts[k].sort((a, b) => b.y - a.y || a.x - b.x);
        r.cells[k] = k === "date" ? (ps.find(t => bankDate(t.s)) || ps[0]).s : joinCell(k, ps, 1e9);
      });
      r.text = Object.values(r.cells).join(" ");
    });
    const colIdx = {}; cols.forEach(c => { if (c.k) colIdx[c.k] = c.k; });
    return {rows: rowsFromCells(allRows, colIdx, (r, k) => r.cells[k] || "", r => r.text, {guess: true}), meta: statementMeta(metaLines)};
  }
  function parseByLines(pages){
    const rows = [], meta = [];
    let last = null, pageW = 600, curPage = 0;
    pages.forEach((pg, pi) => {
      curPage = pg.page || pi + 1;
      const markPage = r => { if (r && !r.page) r.page = curPage; };
      const items = mergeWrapped(joinWrappedDateItems(pg.items)).flatMap(it => splitPiece(it));
      if (!items.length) return;
      pageW = Math.max(...items.map(it => it.x + it.w), 200);
      const minX = Math.min(...items.map(it => it.x));
      const lines = [];
      items.forEach(it => {
        let ln = lines.find(l => Math.abs(l.y - it.y) <= Math.max(l.h, it.h) * 0.5);
        if (!ln){ ln = {y: it.y, h: it.h, items: []}; lines.push(ln); }
        ln.items.push(it);
      });
      lines.forEach(l => l.items.sort((a, b) => a.x - b.x));
      lines.sort((a, b) => b.y - a.y);
      const leftLimit = minX + (pageW - minX) * 0.45, rightStart = minX + (pageW - minX) * 0.4;
      const isMoney = t => t.x > rightStart && MONEY_TOKEN.test(fixOcrNumber(t.s).replace(/\s/g, ""));
      const dTok = s => DATE_TOKEN.test(s.replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[ap]m)?$/i, ""));
      const dayMon = (toks, i) => /^\d{1,2}$/.test(toks[i].s) && toks[i + 1] && /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?$/i.test(toks[i + 1].s) && !(toks[i + 2] && /^\d{2,4}$/.test(toks[i + 2].s));
      // a date wrapped in its cell: "02 Sep" with "2026" on the line below
      lines.forEach((l, li) => {
        for (let i = 0; i < l.items.length && l.items[i].x < leftLimit; i++){
          const joined = /^\d{1,2}[\s\/\-.]*(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?[\/\-]?$/i.test(l.items[i].s) || /^\d{1,2}[\/\-.]\d{1,2}[\/\-.]?$/.test(l.items[i].s);
          const splitMon = dayMon(l.items, i) || joined;
          if (!splitMon) continue;
          for (let k = li + 1; k < Math.min(lines.length, li + 3); k++){
            if (l.y - lines[k].y > l.h * 2.2) break;
            const yi = lines[k].items.findIndex(t => /^(19|20)\d{2}$/.test(t.s) && Math.abs(t.x - l.items[i].x) < Math.max(20, l.h * 2));
            if (yi >= 0){
              const y = lines[k].items.splice(yi, 1)[0];
              if (joined){ const t = l.items[i]; t.s = t.s.replace(/[\/\-.]$/, "") + (/[\/\-.]/.test(t.s) && !/[a-z]/i.test(t.s) ? "/" : " ") + y.s; t.w = Math.max(t.w, y.x + y.w - t.x); }
              else l.items.splice(i + 2, 0, Object.assign({}, y, {y: l.y}));
              break;
            }
          }
        }
      });
      // centred cells: a line with the date but no amounts, and a nearby line with amounts but no date, are one transaction
      const hasDate = l => l.items.some(t => t.x < leftLimit && (DATE_TOKEN.test(t.s) || bankDate(t.s)));
      const hasDate3 = l => hasDate(l) || l.items.some((t, i) => t.x < leftLimit && i + 2 < l.items.length && /^\d{1,2}$/.test(t.s) && bankDate(t.s + " " + l.items[i + 1].s + " " + l.items[i + 2].s));
      lines.forEach((l, li) => {
        if (!l.items.length || !hasDate3(l) || l.items.some(isMoney)) return;
        let best = -1, bd = 1e9;
        for (let k = Math.max(0, li - 2); k < Math.min(lines.length, li + 3); k++){
          if (k === li || !lines[k].items.some(isMoney) || hasDate3(lines[k])) continue;
          const d = Math.abs(lines[k].y - l.y);
          if (d < bd && d <= Math.max(l.h, lines[k].h) * 1.8){ bd = d; best = k; }
        }
        if (best >= 0){ l.items = l.items.concat(lines[best].items.map(t => Object.assign({}, t, {y: l.y}))).sort((a, b) => a.x - b.x); lines[best].items = []; }
      });
      const txLines = [];
      lines.forEach(l => {
        if (!l.items.length) return;
        const toks = l.items;
        let date = "", dateEnd = -1;
        for (let i = 0; i < toks.length && toks[i].x < leftLimit; i++){
          const one = bankDate(toks[i].s);
          const three = i + 2 < toks.length ? bankDate(toks[i].s + " " + toks[i + 1].s + " " + toks[i + 2].s) : "";
          if (one && (dTok(toks[i].s) || /^\d{1,2}\s+[a-z]{3,9}\.?,?\s+\d{2,4}$/i.test(toks[i].s))){ date = one; dateEnd = i; break; }
          if (three && /^\d{1,2}$/.test(toks[i].s) && /^\d{2,4}$/.test(toks[i + 2].s)){ date = three; dateEnd = i + 2; break; }
        }
        const money = toks.map((t, i) => ({t, i, v: isMoney(t) ? bankAmount(fixOcrNumber(t.s)) : null})).filter(m => m.v !== null);
        if (date && money.length && money[money.length - 1].t.x > minX + (pageW - minX) * 0.6){
          const firstMoney = money[0].i;
          const narr = toks.filter((t, i) => i > dateEnd && i < firstMoney && !dTok(t.s) && !TIME_TOKEN.test(t.s) && !/^(-|cr|dr)$/i.test(t.s)).map(t => t.s).join(" ");
          const bal = money[money.length - 1], cd = toks.find((t, i) => i > dateEnd && i < bal.i && /^(cr|dr)$/i.test(t.s));
          const after = toks[bal.i + 1];
          let balance = bal.v;
          if (after && /^dr\.?$/i.test(after.s)) balance = -Math.abs(balance);
          const amts = money.slice(0, -1).filter(m => Math.abs(m.v) > 0);
          const row = {y: l.y, date, narr, amts, balance, cd: cd ? cd.s.toLowerCase() : "", pi, cont: []};
          row.page = curPage; txLines.push(row); rows.push(row); last = row;
        } else if (!date && !money.length){
          const text = toks.filter(t => !TIME_TOKEN.test(t.s)).map(t => t.s).join(" ");
          if (!rows.length && !txLines.length) meta.push(text);
          l.contText = text;
        } else {
          if (!rows.length) meta.push(toks.map(t => t.s).join(" "));
          if (date && !money.length){ l.dated = 1; l.contText = toks.filter((t, i) => i > dateEnd && !dTok(t.s) && !TIME_TOKEN.test(t.s)).map(t => t.s).join(" "); }
        }
      });
      // attach narration lines: to the transaction at or above (top-aligned), or the nearest one (centred)
      const conts = lines.filter(l => l.contText && txLines.length);
      const centred = conts.some(l => l.y > txLines[0].y + 2 && txLines.length > 1 && l.y < txLines[0].y + (txLines[0].y - txLines[1].y) / 2);
      lines.forEach(l => {
        if (!l.contText || (l.dated && !centred) || /^page\s*\d+|statement\s*summary|end\s*of|opening\s*balance|closing\s*balance|^total|generated|this\s*is\s*a\s*(computer|system)/i.test(l.contText)) return;
        let target = null;
        if (centred){
          let bd = 1e9; txLines.forEach(t => { const d = Math.abs(t.y - l.y); if (d < bd){ bd = d; target = t; } });
          if (bd > Math.max(30, l.h * 2.2)) target = null;
        } else {
          for (const t of txLines){ if (t.y >= l.y - 2) target = t; else break; }
          if (!target && pi > 0 && rows.length && rows[rows.length - 1 - txLines.length]) target = rows[rows.length - 1 - txLines.length];
          if (target && target.y - l.y > 90 && target.page === pi) target = null;
        }
        if (target) target.cont.push({y: l.y, text: l.contText, page: pi});
      });
    });
    // direction from the balance movement; unknown rows by the column their amount sits in
    const out = [];
    rows.forEach(r => { r.cont.sort((a, b) => a.page - b.page || b.y - a.y); });
    let prevBal = null;
    const drEdges = [], crEdges = [];
    rows.forEach(r => {
      const amt = r.amts.length ? Math.abs(r.amts[r.amts.length - 1].v) : 0;
      let dir = "";
      if (prevBal !== null && amt && r.balance !== null && r.balance !== undefined){
        // banks often print an overdrawn balance without its minus sign
        for (const bal of [r.balance, -r.balance]){
          if (Math.abs(r2(prevBal - amt) - bal) <= 0.011){ dir = "dr"; r.balance = bal; break; }
          if (Math.abs(r2(prevBal + amt) - bal) <= 0.011){ dir = "cr"; r.balance = bal; break; }
        }
      }
      if (!dir) dir = r.cd;
      r.dir = dir; r.amt = amt;
      if (dir && r.amts.length){ const e = r.amts[r.amts.length - 1].t; (dir === "dr" ? drEdges : crEdges).push(e.x + e.w); }
      prevBal = r.balance;
    });
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
    const drE = med(drEdges), crE = med(crEdges);
    rows.forEach(r => {
      if (!r.dir && r.amts.length && drE !== null && crE !== null){
        const e = r.amts[r.amts.length - 1].t, x = e.x + e.w;
        r.dir = Math.abs(x - drE) <= Math.abs(x - crE) ? "dr" : "cr";
      }
      if (!r.dir && r.amts.length){ const t = r.amts[r.amts.length - 1].t.s; r.dir = /cr/i.test(t) ? "cr" : "dr"; }
      const up = c => c.page === r.pi && c.y > r.y + 2, narr = r.cont.filter(up).map(c => c.text).concat(r.narr, r.cont.filter(c => !up(c)).map(c => c.text)).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
      out.push({date: r.date, valueDate: "", narr, ref: "", page: r.page || curPage, debit: r.dir === "dr" ? r.amt : 0, credit: r.dir === "cr" ? r.amt : 0, balance: r.balance, noAmt: !r.amt});
    });
    // a missing amount may be filled from the balance change; a printed amount is never replaced
    for (let i = 1; i < out.length; i++){
      const r = out[i], prev = out[i - 1].balance, amt = r.debit || r.credit;
      const fits = amt && (Math.abs(r2(prev - r.debit + r.credit) - r.balance) <= 0.011);
      if (fits) continue;
      const next = out[i + 1];
      const nextOk = !next || (next.debit || next.credit) && Math.abs(r2(r.balance - next.debit + next.credit) - next.balance) <= 0.011 || (!next.debit && !next.credit);
      const diff = r2(r.balance - prev);
      if (!amt && diff && nextOk){ r.debit = diff < 0 ? -diff : 0; r.credit = diff > 0 ? diff : 0; r.repaired = true; continue; }
      // the printed amount disagrees with the balances: keep it, and make someone look
      if (amt) r.balWarn = true;
    }
    const kept = out.filter(r => r.debit || r.credit);
    return {rows: kept, meta: statementMeta(meta)};
  }
  function checkBalances(rows, meta){
    if (rows.length > 1 && rows[0].date > rows[rows.length - 1].date) rows.reverse();    // newest-first statements
    let bad = 0, fixed = 0, known = 0, od = null, gaps = 0;
    const has = v => v !== null && v !== undefined, fits = (p, r, v) => Math.abs(r2(p - r.debit + r.credit) - v) <= 0.011;
    // every line fits with the balances times sg, none turned round: {o: the opening that fits, n: lines checked}
    const chain = sg => {
      let p = meta.opening, o = p, n = 0;
      for (let i = 0; i < rows.length; i++){
        const r = rows[i], v = has(r.balance) ? sg * r.balance : null;
        if (has(v) && has(p)){ if (!fits(p, r, v)){ if (i || !fits(-p, r, v)) return null; o = -p; } n++; }
        p = v;
      }
      return {o, n};
    };
    // the lines that do not fit with the balances times sg, none turned round
    const misfit = sg => { let p = has(meta.opening) && sg < 0 ? -Math.abs(meta.opening) : meta.opening, n = 0; rows.forEach(r => { const v = has(r.balance) ? sg * r.balance : null; if (has(v) && has(p) && !fits(p, r, v)) n++; if (has(v)) p = v; }); return n; };
    // an opening or closing printed with Cr is in credit (statementMeta: crPrinted): a reader that took Deposit for
    // Withdrawal fits as an overdraft as well, so it is never read as one (re-review of the bank audit)
    const sure = rows.some(r => has(r.balance)) && rows.every(r => !has(r.balance) || r.dirSure) && !meta.crPrinted;
    let odMaybe = 0;
    if (sure && !chain(1) && (od = chain(-1)) && od.n >= 2){
      rows.forEach(r => { if (has(r.balance)) r.balance = -r.balance; });
      if (has(meta.opening)) meta.opening = od.o;
      const lb = rows.filter(r => has(r.balance)).pop();
      if (has(meta.closing) && Math.abs(meta.closing + lb.balance) <= 0.011) meta.closing = lb.balance;
    } else {
      od = null;
      // not every line fits as an overdraft, but far more do than as printed: said (BankOverlap.odWords), never guessed
      if (sure && rows.filter(r => has(r.balance)).length >= 3){ const a = misfit(1), z = misfit(-1); if (z && z * 2 < a) odMaybe = z; }
    }
    let seen = null; const same = q => [q.date, q.debit, q.credit, q.balance, q.narr].join("|");
    // a line that does not follow the running balance is held, unless a person checked exactly this amount against the
    // bank's copy (r.amtOk, next-bank-amount-checked: its date, withdrawal and deposit as confirmed; any change drops it):
    // then it is let through and counted apart (okRows), and never makes another line pass (carry, below)
    let okRows = 0, carry = meta.opening;
    const hold = r => {
      const a = r.amtOk;
      if (a && a.date === r.date && +a.debit === +r.debit && +a.credit === +r.credit){ r.balOk = null; okRows++; return; }   // (bankAmtOkValid)
      if (a) delete r.amtOk;
      r.balOk = false; bad++;
    };
    for (let i = 0; i < rows.length; i++){
      const r = rows[i];
      if (seen && i) seen.add(same(rows[i - 1]));
      // the balance after the line before: its own; for a line Claude read without one, the balance before it moved by its
      // amount (never "nothing before, so it fits": the next line is checked all the same); a sheet's empty cell, as before
      if (i){ const q = rows[i - 1]; carry = has(q.balance) ? q.balance : q.needBal && has(carry) ? r2(carry - q.debit + q.credit) : null; }
      r.balOk = null; if (r.gap) delete r.gap;
      // a line Claude read without its balance is held, never left unchecked (next-bank-none-left)
      if (!has(r.balance)){ if (r.needBal) hold(r); continue; }
      // after a line Claude read without its balance: never "nothing known, so it fits", never turned round to fit that
      // line's unchecked amount; nor a line a person checked: as read, or held
      const prev = carry, after = i && rows[i - 1].needBal && !has(rows[i - 1].balance);
      if (!has(prev)){ if (after) hold(r); else { r.balOk = true; known++; } continue; }
      known++;
      if (fits(prev, r, r.balance)){ r.balOk = true; delete r.amtOk; continue; }
      if (after || r.amtOk){ hold(r); continue; }
      if (!r.dirSure && fits(prev, {debit: r.credit, credit: r.debit}, r.balance)){ const d = r.debit; r.debit = r.credit; r.credit = d; r.balOk = true; r.fixedDir = true; fixed++; delete r.amtOk; continue; }
      // a line read from a sheet's own cell (parseSheetStatement: r.cell) whose direction its columns state cannot have been
      // misread: lines of the bank's statement were left out of this file before it (a copy the user filtered). It is not
      // held: its balance is simply not checked (30-Nov-2026: a filtered HDFC sheet was refused whole)
      // (review: never a gap when the line fits turned round, a cell shifted into the other column, or when its balance is
      // the one before it, the same line twice: those are held as before)
      // nor when the same line is in the file already (two exports pasted one under the other), its date is before the
      // line above it, or the line above it is itself held or not a sheet's own cells (its balance is not to be trusted)
      if (r.cell && r.dirSure && !fits(prev, {debit: r.credit, credit: r.debit}, r.balance) && Math.abs(r.balance - prev) > 0.011 && !(i && (r.date < rows[i - 1].date || rows[i - 1].balOk === false || rows[i - 1].amtOk || !rows[i - 1].cell))
        && !(seen = seen || new Set(rows.slice(0, i).map(same))).has(same(r))){ r.balOk = null; r.gap = true; gaps++; seen.add(same(r)); continue; }
      hold(r);
    }
    if (meta.opening === undefined && rows.length && rows[0].balance !== null) meta.opening = r2(rows[0].balance + rows[0].debit - rows[0].credit);
    if (meta.closing === undefined && rows.length && rows[rows.length - 1].balance !== null) meta.closing = rows[rows.length - 1].balance;
    const totDr = r2(rows.reduce((a, r) => a + r.debit, 0)), totCr = r2(rows.reduce((a, r) => a + r.credit, 0));
    const summaryOk = meta.opening !== undefined && meta.closing !== undefined ? Math.abs(r2(meta.opening - totDr + totCr) - meta.closing) <= 0.011 : null;
    return {bad, fixed, known, totDr, totCr, summaryOk, od: !!od, odMaybe, gaps, okRows};
  }
  function scoreParse(p){
    if (!p || !p.rows || !p.rows.length) return -1;
    const rows = p.rows.map(r => Object.assign({}, r));
    const meta = Object.assign({}, p.meta);
    const chk = checkBalances(rows, meta);
    return rows.length - chk.bad * 3;
  }
  // the earlier reader's own choice: of the readings it made, the first with the best score above nothing (null: none)
  function choose(list){ let best = null; list.forEach(p => { const sc = scoreParse(p); if (sc > 0 && (!best || sc > best.score)) best = {p, score: sc}; }); return best && best.p; }
  // the earlier reader on what readStatement read: {pages} of a text PDF, {file, grids} of a sheet, {ocr: [pages]} read by OCR
  // (each reading in its own turn of the page, a long statement never holding the page for all of them at once)
  const pause = () => new Promise(ok => setTimeout(ok, 0));
  async function read(src, file){
    const out = [], copy = pages => pages.map(p => Object.assign({}, p, {items: p.items.map(it => Object.assign({}, it))})), tryIt = async (how, f) => { await pause(); try { const p = f(); if (p){ p.how = how; out.push(p); } } catch (e){} };
    if (src.grids){ try { const p = await parseSheetStatement(file); p.how = "Excel/CSV with headings"; out.push(p); } catch (e){} for (let i = 0; i < src.grids.length; i++) await tryIt("Excel/CSV without headings (sheet " + (i + 1) + ")", () => parseByLines(sheetAsPages(src.grids[i]))); }
    if (src.pages){ await tryIt("PDF with headings", () => parsePdfStatement(copy(src.pages))); if (src.pages.reduce((a, p) => a + p.items.reduce((b, it) => b + it.s.length, 0), 0) >= 50) await tryIt("PDF without headings", () => parseByLines(copy(src.pages))); }
    for (const pg of src.ocr || []){ await tryIt("OCR with headings", () => parseByHeadings(copy(pg))); await tryIt("OCR without headings", () => parseByLines(copy(pg).map(p => ({items: joinOcrWords(p.items)})))); }
    await pause();
    return choose(out);
  }
  // does today's reading (p) prove better than the earlier one (q)? Each read and checked by its own reader, lines matched
  // by date, amount and balance. Every line q holds nothing against must be in p, not held, on the same side; another side only
  // where p's file states it (dirSure, sideSaid, colSide) or q had turned that line round itself, and never one p turned round to fit. A line
  // q held may be read otherwise, but never turned round silently by p onto the other side, and never left out (review 7:
  // a line q held, right, lost while a stray line q held made up the count): every line of q is matched to its own line of p
  // by date and amount (one q held: or read otherwise, by date and the balance after it, or a line p holds that day; or a
  // stray of q's own where p's balances would show a line left out, below), and p has as many lines with an amount.
  // "" when it does; else why not (kept in the reading's report: diag.baseWhy)
  function keeps(p, q){
    const P = p.rows.map(r => Object.assign({}, r)), Q = q.rows.map(r => Object.assign({}, r));
    const pmc = Object.assign({}, p.meta); checkBalancesNow(P, pmc); checkBalances(Q, Object.assign({}, q.meta));
    // (lines matched by date, amount and the balance after them as printed, its sign aside: a misread line whose amount is
    // another real line's is never taken for it)
    const amt = r => r2(num(r.debit) + num(r.credit)), key = r => r.date + "|" + amt(r) + "|" + (r.balance === null || r.balance === undefined ? "" : Math.abs(r2(num(r.balance)))), dr = r => num(r.debit) > 0, held = r => r.balOk === false || !!r.gap || !!r.repaired || !!r.unsure, pool = new Map(), used = new Set();
    // (a side the file states: its sign, Dr/Cr or "+" on the line, its own Withdrawal or Deposit column, or the page's rule
    // for a plain amount)
    const said = r => !!(r.dirSure || r.sideSaid || r.colSide);
    P.forEach(r => { const k = key(r); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(r); });
    if (P.filter(amt).length < Q.filter(amt).length) return "fewer lines";
    // (every line of the earlier reading follows its balance, none held; Qsure: none turned round to fit either)
    const Qok = Q.some(amt) && Q.every(r => !amt(r) || r.balOk === true), Qsure = Qok && !Q.some(r => r.fixedDir);
    // (a line of a reading with its balance that no balance before it checks: the first, no opening read)
    const hasB = v => v !== null && v !== undefined, unchecked = (x, L, m) => { const i = L.indexOf(x); return hasB(x.balance) && !hasB((m || {}).opening) && !L.slice(0, i).some(y => hasB(y.balance)); };
    for (const r of Q){
      if (!amt(r) || held(r)) continue;
      const l = (pool.get(key(r)) || []).filter(x => !used.has(x)), at = r.date + " " + amt(r);
      const x = l.find(x => dr(x) === dr(r)) || l[0] || null;
      if (!x) return "left out " + at;
      used.add(x);
      // (review 8: to the paisa, as printed: a page's footer figure run into an amount, 44,274.89 read as 44,274.893)
      if (Math.abs(num(x.debit) + num(x.credit) - num(r.debit) - num(r.credit)) > 0.001) return "amount " + at;
      if (held(x)) return "held " + at;
      if (dr(x) === dr(r)) continue;
      if (x.fixedDir) return "turned " + at;
      if (!(said(x) || r.fixedDir)) return "other side " + at;
      if (!said(x) && (num(x.balance) < 0) !== (num(r.balance) < 0)) return "other sign " + at;
      // (review 8) nor where today's reading of the line on the other side is checked by no balance before it, and the
      // earlier one, every line following its balance, is: a Dr printed with the balance taken for the amount's)
      if (Qok && unchecked(x, P, p.meta) && !unchecked(r, Q, q.meta)) return "other side " + at;
      // (review 8) nor, its side only the page's rule (sideSaid), where today's reading takes the opening printed with no sign below zero, and the
      // earlier one follows it as printed: "52,197.20 -" (the Deposit column's dash) read as a deposit, the account overdrawn
      if (Qok && x.sideSaid && !x.dirSure && q.meta && q.meta.opening != null && num(q.meta.opening) >= 0 && num(pmc.opening) < 0) return "opening " + at;
    }
    // (a line q held takes no line of p from the others: only never turned round by p onto the other side, nor left out;
    // matched pass by pass, every held line by date, amount and balance first, then by date and balance, by date and amount,
    // then to a line p holds that day)
    const QH = Q.filter(r => amt(r) && held(r)), bal = r => r.balance === null || r.balance === undefined ? null : Math.abs(r2(num(r.balance))), left = new Set(QH);
    for (const r of QH){ const l = (pool.get(key(r)) || []).filter(x => !used.has(x)); if (l.some(x => !held(x) && x.fixedDir && dr(x) !== dr(r))) return "turned " + r.date + " " + amt(r); }
    for (const fit of [(x, r) => key(x) === key(r), (x, r) => bal(r) !== null && bal(x) === bal(r), (x, r) => amt(x) === amt(r), x => held(x)])
      for (const r of QH){ if (!left.has(r)) continue; const x = P.find(x => !used.has(x) && amt(x) && x.date === r.date && fit(x, r)); if (x){ used.add(x); left.delete(r);
        // (review 8) a line the earlier reader held is let through only on a side the file states (its columns' headings
        // too: p.rows.hd): a side only the balances give (no headings, a balance printed without its sign) turned a whole
        // statement round with nothing held
        if (!held(x) && !said(x) && !(p.rows && p.rows.hd)) return "held " + r.date + " " + amt(r); } }
    // (one left over is the earlier reading's own stray, where p's balances would show a line left out: between p's first
    // and last dates, every line of p with its balance; at its first date, p's first line following the opening printed; at
    // its last, p's last balance the closing printed. Else nothing shows it: today's reading lost it)
    const ds = P.filter(amt).map(x => x.date).sort(), lo = ds[0], hi = ds[ds.length - 1], pm = p.meta || {}, B = P.filter(x => amt(x) && bal(x) !== null);
    const chained = B.length === P.filter(amt).length, startOk = pm.opening != null && !!B[0] && B[0] === P.find(amt) && B[0].balOk === true;
    const endOk = pm.closing != null && !!B.length && Math.abs(num(B[B.length - 1].balance) - num(pm.closing)) <= 0.011;
    for (const r of left) if (!((r.date > lo || startOk) && (r.date < hi || endOk) && (r.date <= lo || r.date >= hi || chained))) return "left out " + r.date + " " + amt(r);
    // (review 8) a line today's reading has that the earlier one lacks, where every line of the earlier one follows its
    // balance as read, or one printed with 0.00, or one today's reading holds or reads with no balance where every earlier
    // line follows its balance (a footer's date and page number read as a line):
    // the earlier reading stands (two 0.00 lines under a balance printed without its sign made a line of twice the balance)
    const extra = P.find(x => amt(x) && !used.has(x) && (Qsure || x.zeroAmt || (Qok && (held(x) || !hasB(x.balance)))));
    if (extra) return "extra " + extra.date + " " + amt(extra);
    return "";
  }
  // the bank's summary printed under the lines ("Opening Balance | Debits | Credits | Closing Balance", its figures on the
  // line below it), for today's PDF reader (parsePdfStatement, src/js/20): {y} where it starts, nothing at or below it any
  // line's (review 7: the last line run into it, its amount unread, left out), and the opening and closing it prints when
  // its figures agree (opening - debits + credits = closing). null: none below the lines (below: the last date's height)
  const SUM = /opening\s*bal.*\b(debits?|withdrawals?|dr)\b.*\b(credits?|deposits?|cr)\b.*closing\s*bal/i;
  function summary(items, below){
    const ls = [], txt = l => l.its.map(it => it.s).join(" ");
    items.filter(it => it.y < below - 2).sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => { const l = ls[ls.length - 1]; if (l && Math.abs(l.y - it.y) <= 2) l.its.push(it); else ls.push({y: it.y, its: [it]}); });
    const i = ls.findIndex(l => SUM.test(txt(l)));
    if (i < 0) return null;
    const out = {y: ls[i].y}, f = ls[i + 1] ? txt(ls[i + 1]).split(/\s+/).filter(w => MONEY_TOKEN.test(w)).map(bankAmount) : [];
    if (f.length === 4 && Math.abs(r2(f[0] - f[1] + f[2]) - f[3]) <= 0.011){ out.opening = f[0]; out.closing = f[3]; }
    return out;
  }
  // (today's balance check, for today's reading: the one of src/js/22-bank-guards.js)
  const checkBalancesNow = (rows, meta) => globalThis.checkBalances(rows, meta);
  // (review 9) a statement the earlier reader refused, read today by the heading-free reader with nothing on its pages
  // stating a side or a sign (no Dr/Cr, minus or "+", no headings over the amounts: rows.noSign): an account overdrawn
  // throughout reads exactly as its mirror in credit, so every line is held with that question (as a balance that
  // crosses zero: ambAsk, asked once for the statement), never either way in silence
  function askAll(p){
    if (!p || !p.rows || !p.rows.noSign || p.rows.amb) return;
    let n = 0; p.rows.forEach(r => { if (num(r.debit) || num(r.credit)){ r.unsure = true; r.sideAsk = true; r.ambAsk = true; n++; } });
    if (n) p.rows.amb = n;
  }
  // (check round 1 of 06-Dec-2026) a statement the earlier reader refused is read today only where today's reading follows
  // its own lines: with more than a fifth of them held by the balance check (not asked: askAll) or their amount not read
  // (worked out from the balances), it is no reading; refused as before (lines carrying a minus, brackets or a Type mark
  // under an overdraft printed without its sign were read on the wrong side beside the held ones, with no question)
  function doubt(p){
    if (!p || !p.rows || !p.rows.length) return false;
    const rows = p.rows.map(r => Object.assign({}, r)); checkBalancesNow(rows, Object.assign({}, p.meta));
    return rows.filter(r => (r.balOk === false && !r.sideAsk) || r.repaired || r.noAmt).length * 5 > rows.length;
  }
  return {read, keeps, checkBalances, scoreParse, pause, summary, askAll, doubt};
})();
if (typeof globalThis === "object") globalThis.BankBase = BankBase;
/* @react-lazy: end */
