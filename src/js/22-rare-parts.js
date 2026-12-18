/* @react-lazy: begin 22-rare-parts.js (the React app loads this file the first time one of its parts is used: needRare, src/js/00-core.js; window.loadRare, app/src/lib/rareParts.js; build.py react_parts) */
// next-size-room (legacy.js's size budget, tests/run_legacy_room.py): parts of the program seldom used, moved out of legacy.js
// as they were, line for line: the built-in OCR's engine and its test, the approved bills' zip and register, a ledger list's
// and a Tally bank book's file, the Excel of 2B reconciliation and of 24Q. Each caller in legacy.js loads this file first
// (needRare) and says plainly when it could not come; in the one-file site it is part of the page.
// (rarePartsIn: this file is in)
function rarePartsIn(){ return true; }
// (each object's block as tests/harness.js loads it with its object: "// ---- from" then "Object.assign(X, {")
// ---- from src/js/11-section.js (GST2B.toExcel: the Excel of 2B reconciliation)
Object.assign(GST2B, {
  async toExcel(sc, label){
    await ensureXlsx();
    const d = s => String(s).length === 8 ? String(s).slice(6, 8) + "-" + String(s).slice(4, 6) + "-" + String(s).slice(0, 4) : s;
    const rate = x => x.taxable ? Math.round((num(x.igst) + num(x.cgst) + num(x.sgst)) / num(x.taxable) * 100) : "";
    const head = ["AS PER GST-2B", "", "", "", "", "", "", "", "", "", "AS PER TALLY", "", "", "", "", "", "DIFFERENCE", "", "", "", "", ""];
    const cols = ["GSTIN NO.", "PARTY NAME", "INV. NO.", "INV DATE", "INV VALUE", "RATE", "TAXABLE", "IGST", "CGST", "SGST", "INV. NO.", "INV DATE", "TAXABLE", "IGST", "CGST", "SGST",
      "TAXABLE", "IGST", "CGST", "SGST", "Remarks", "2B month / Tally month"];
    const remark = x => x.status === "matched" ? (x.timing ? "Matched, different month" : "Matched") : x.status === "probable" ? "To confirm: " + x.issues.join("; ") : "Difference: " + x.issues.join("; ");
    const line = x => [x.p.gstin, x.p.party, x.p.no, d(x.p.date), x.p.val, rate(x.p), x.p.taxable, x.p.igst, x.p.cgst, x.p.sgst,
      x.books.map(b => b.no).join(", "), d(x.books[0].date), x.sum.taxable, x.sum.igst, x.sum.cgst, x.sum.sgst, x.diff.taxable, x.diff.igst, x.diff.cgst, x.diff.sgst, remark(x),
      GSTR.label(x.p.ym) + " / " + Array.from(new Set(x.books.map(b => GSTR.label(b.ym)))).join(", ")];
    const wb = XLSX.utils.book_new();
    const sheet = (name, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name.slice(0, 31));
    const st = this.state(), noY = new Set(sc.noYear || []);
    sheet("B2B", [head, cols].concat(sc.pairs.filter(x => x.p.dir === 1 && !/^cdnr/.test(x.p.sec)).map(line)));
    sheet("CDNR", [head, cols].concat(sc.pairs.filter(x => /^cdnr/.test(x.p.sec)).map(line)));
    sheet("ITC Taken But Not Shown In 2B", [["GSTIN NO.", "PARTY NAME", "INV. NO.", "INV DATE", "VCH NO.", "VCH TYPE", "RATE", "TAXABLE", "IGST", "CGST", "SGST", "Remarks", "Note"]]
      .concat((sc.unmatched || sc.onlyBooks).map(x => [x.gstin || "not in Tally", x.party, x.no, d(x.date), x.voucher, x.type, rate(x), x.taxable, x.igst, x.cgst, x.sgst, noY.has(x) ? "2B NOT BROUGHT IN" : x.gstin ? "ITC BOOKED IN TALLY" : "ITC BOOKED, NO GSTIN IN TALLY", ((st.tag[x.id] || {}).tag || "")])));
    sheet("In 2B Not In Books", [["GSTIN NO.", "PARTY NAME", "INV. NO.", "INV DATE", "INV VALUE", "RATE", "TAXABLE", "IGST", "CGST", "SGST", "2B month", "Section", "ITC available", "Reason", "IMS", "Supplier filed", "Remarks"]]
      .concat(sc.only2b.map(x => [x.gstin, x.party, x.no, d(x.date), x.val, rate(x), x.taxable, x.igst, x.cgst, x.sgst, GSTR.label(x.ym), x.sec, x.itcavl, this.RSN[x.rsn] || x.rsn, this.IMS[x.ims] || x.ims, x.filedOn,
        ((st.tag[x.key] || {}).tag || "ITC NOT TAKEN")])));
    sheet("Suppliers", [["GSTIN", "Supplier", "Tax in 2B", "Tax in Tally", "Gap", "Matched", "Differences", "To confirm", "In 2B only", "In Tally only"]]
      .concat(this.suppliers(sc).map(s => [s.gstin || "", s.party, s.t2b, s.tbk, s.gap, s.matched, s.diff, s.probable, s.only2b, s.onlyBooks])));
    const out = XLSX.write(wb, {bookType: "xlsx", type: "array"});
    saveFile(CO().name.replace(/[^A-Za-z0-9]+/g, "-") + "-2B-reco-" + String(label || "").replace(/[^A-Za-z0-9]+/g, "-") + ".xlsx", new Blob([out], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  }
});
// ---- from src/js/17-24q.js (TDS24Q.challanSheet, toExcel: the 24Q Excel)
Object.assign(TDS24Q, {
  challanSheet(fy, q){
    const cx = TDSReg.ctx(), k = TDSReg.key("24Q", fy, q), rows = TDS.salaryRows().filter(r => r.fy === fy && r.q === q), chs = TDS.challans();
    const d = (s) => s ? fmtDate(tallyDate(TDS.ymd(s))) : "";
    const used = chs.filter(c => (cx.uses[c.id] || {})[k]);
    const head = [["Challans used by " + TDS.formName("24Q", fy) + " " + q + " " + fy], ["BSR code", "Challan serial", "Date of deposit", "Section", "Tax", "Interest", "Fee and others", "Tax used here", "Deductions here", "Interest allocated here", "Fee allocated here", "Tax left"]]
      .concat(used.map(c => { const u = cx.uses[c.id][k], p = TDSReg.portionFor(c, "24Q", fy, q, cx); return [c.bsr, c.serial, d(c.date), TDSCH.secNorm(c.section), num(c.tax), num(c.interest), TDSReg.feeOf(c), u.tax, u.n, p.interest, p.fee, TDSReg.balance(c, cx).tax]; }));
    const byId = {}; chs.forEach(c => { byId[c.id] = c; });
    return head.concat([[], ["Salary payments and their challans"], ["Employee", "PAN", "Date", "Paid", "TDS", "Challan", "Matched by"]],
      rows.map(r => { const c = byId[r.challan]; return [r.employee || r.party, r.pan || "PANNOTAVBL", d(r.date), r.paid, r.tds, c ? c.bsr + " / " + c.serial + " / " + d(c.date) : r.tds > 0 ? "on no challan" : "", typeof TDSMatch === "object" ? TDSMatch.matchedBy(r.id).words.replace(/^Matched by: /, "") : ""]; }));
  },
  async toExcel(fy, q){
    await ensureXlsx();
    const a1 = this.annexI(fy, q), a2 = this.annexII(fy);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(
      [["Sl.", "Employee", "PAN", "Code", "Months paid", "Amount paid or credited", "TDS deducted"]].concat(
        a1.map((e, i) => [i + 1, e.name, e.pan || "PANNOTAVBL", e.code, e.months, e.paid, e.tds]))), "Annexure I " + q);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(
      [["Sl.", "Employee", "PAN", "Regime", "Gross salary", "Exempt allowances", "Standard deduction", "Professional tax",
        "Chapter VI-A", "Taxable income", "TDS", "Surcharge", "Cess"]].concat(
        a2.map((e, i) => [i + 1, e.name, e.pan || "PANNOTAVBL", e.regime === "N" ? "New" : e.regime === "O" ? "Old" : "", e.gross, e.exempt,
          e.standard, e.profTax, e.chapter6, e.taxable, e.tds, e.surcharge, e.cess]))), "Annexure II " + fy);
    // next-challan-match: the Challans sheet: each challan this return uses (what it pays here, the interest and fee
    // allocated here, what is left), then each salary payment with its challan (or "on no challan")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(this.challanSheet(fy, q)), "Challans");
    const out = XLSX.write(wb, {bookType: "xlsx", type: "array"});
    saveFile(CO().name.replace(/[^A-Za-z0-9]+/g, "-") + "-24Q-" + q + "-" + fy.replace("-", "") + ".xlsx",
      new Blob([out], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  }
});
/* ---------- the built-in OCR's engine (src/js/01: OCR_WORKER, ocrInWorker, loadBuiltInOcr, testFreeOcr) ---------- */
const OCR_WORKER = "let api=null,M=null;const ok=(id,v,t)=>postMessage({id,v},t||[]),bad=(id,e)=>postMessage({id,err:{code:(e&&e.code)||'ocr_worker',message:String((e&&e.message)||e||'')}});" +
  "const png=async(d)=>{if(!d.bmp)return d.png;const c=new OffscreenCanvas(d.bmp.width,d.bmp.height);c.getContext('2d').drawImage(d.bmp,0,0);d.bmp.close();return new Uint8Array(await (await c.convertToBlob({type:'image/png'})).arrayBuffer());};" +
  "onmessage=async(m)=>{const d=m.data||{};try{if(d.op==='init'){if(d.url)importScripts(d.url);M=await TesseractCore({TesseractProgress(){}});" +
  "const bin=atob(d.eng),gz=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)gz[i]=bin.charCodeAt(i);" +
  "const raw=new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());" +
  "M.FS.writeFile('/eng.traineddata',raw);api=new M.TessBaseAPI();if(api.Init('/','eng',1)!==0)throw{code:'init_failed'};" +
  "return ok(d.id,{off:typeof OffscreenCanvas==='function'&&typeof OffscreenCanvas.prototype.convertToBlob==='function'});}" +
  "const p=await png(d);if(d.op==='png')return ok(d.id,p,[p.buffer]);" +
  "M.FS.writeFile('/input',p);api.SetVariable('tessedit_pageseg_mode',d.psm);if(api.SetImageFile(1,0)===1)throw{code:'ocr_image'};api.Recognize(null);" +
  "const v=d.op==='tsv'?api.GetTSVText(0):{text:api.GetUTF8Text(),confidence:api.MeanTextConf()};api.Clear();ok(d.id,v);}catch(e){bad(d.id,e);}};";
async function ocrInWorker(){
  const build = ((String(typeof APP_VERSION === "string" ? APP_VERSION : "").match(/build (\d+)/) || [])[1]) || "";
  const core = document.getElementById("tess-core");
  const url = core ? "" : new URL(window.TDS_ASSETS + "tess-core.js?b=" + build, location.href).href;
  const src = URL.createObjectURL(new Blob([core ? core.textContent + "\n" + OCR_WORKER : OCR_WORKER], {type: "text/javascript"}));
  const w = new Worker(src), wait = new Map();
  let n = 0, dead = null, off = false;
  const call = (msg, moved) => new Promise((res, rej) => {
    if (dead) return rej(dead);
    const id = ++n; wait.set(id, {res, rej}); w.postMessage(Object.assign({id}, msg), moved || []);
  });
  w.onmessage = (m) => { const d = m.data || {}, p = wait.get(d.id); if (!p) return; wait.delete(d.id); if (d.err) p.rej(d.err); else p.res(d.v); };
  w.onerror = (ev) => { try { ev.preventDefault(); } catch (e){} dead = {code: "ocr_worker", message: (ev && ev.message) || "the OCR worker stopped"}; wait.forEach(p => p.rej(dead)); wait.clear(); };
  try { off = !!(await withTimeout(call({op: "init", url, eng: String(await blockText("tess-eng")).trim()}), 45000, "core_timeout")).off; }
  catch (e){ try { w.terminate(); } catch (x){} URL.revokeObjectURL(src); throw e; }
  URL.revokeObjectURL(src);
  // the picture as it is now: an ImageBitmap (made a PNG in the worker), else its PNG made here
  const pic = async (canvas) => {
    if (off && typeof createImageBitmap === "function"){ const bmp = await createImageBitmap(canvas); return [{bmp}, [bmp]]; }
    const b = new Uint8Array(await (await canvasPng(canvas)).arrayBuffer()); return [{png: b}, [b.buffer]];
  };
  return {kind:"built-in", recognize: async (canvas, psm) => {
    const [p, moved] = await pic(canvas);
    return call(Object.assign({op: "rec", psm: String(psm || "3")}, p), moved);
  }, tsv: async (canvas) => {
    const [p, moved] = await pic(canvas);
    const run = ocrChain.then(async () => {
      await new Promise(r => setTimeout(r, 20));
      return parseTsv(await call(Object.assign({op: "tsv", psm: "6"}, p), moved));
    });
    ocrChain = run.catch(() => {});
    return run;
  }, png: async (canvas) => { const [p, moved] = await pic(canvas); return call(Object.assign({op: "png"}, p), moved); }};
}
async function ocrBuiltInLoad(inPage){
  await domReady();
  if (!hasBuiltInOcr()) throw {code:"not_built_in"};
  if (typeof WebAssembly === "undefined") throw {code:"no_wasm"};
  if (!inPage && typeof Worker === "function" && typeof DecompressionStream !== "undefined"){
    try { const eng = await ocrInWorker(); ocrWhereNow = "worker"; return eng; } catch (e){ /* the engine in the page, as before */ }
  }
  if (!inPage) ocrWhereNow = "page";
  if (typeof TesseractCore === "undefined"){
    if (document.getElementById("tess-core")){
      // standalone file: the engine is inside the page
      const el = document.createElement("script");
      el.dataset.injected = "1";
      el.textContent = document.getElementById("tess-core").textContent;
      document.head.appendChild(el);
    } else await loadScriptOnce("tess-core.js?b=" + (((String(typeof APP_VERSION === "string" ? APP_VERSION : "").match(/build (\d+)/) || [])[1]) || ""));
  }
  if (typeof TesseractCore === "undefined") throw {code:"core_blocked"};
  let Mod;
  try { Mod = await withTimeout(TesseractCore({TesseractProgress(){}}), 45000, "core_timeout"); }
  catch (e){ throw {code: e && e.code ? e.code : "wasm_blocked", message: e && e.message}; }
  if (typeof DecompressionStream === "undefined") throw {code:"old_browser"};
  const gz = base64ToBytes(String(await blockText("tess-eng")).trim());
  const raw = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  Mod.FS.writeFile("/eng.traineddata", raw);
  const api = new Mod.TessBaseAPI();
  if (api.Init("/", "eng", 1) !== 0) throw {code:"init_failed"};
  return {kind:"built-in", recognize: async (canvas, psm) => {
    const png = new Uint8Array(await (await canvasPng(canvas)).arrayBuffer());
    Mod.FS.writeFile("/input", png);
    api.SetVariable("tessedit_pageseg_mode", String(psm || "3"));
    if (api.SetImageFile(1, 0) === 1) throw {code:"ocr_image"};
    api.Recognize(null);
    const text = api.GetUTF8Text(), confidence = api.MeanTextConf();
    api.Clear();
    return {text, confidence};
  }, tsv: async (canvas) => {
    const png = new Uint8Array(await (await canvasPng(canvas)).arrayBuffer());
    const run = ocrChain.then(async () => {
      await new Promise(r => setTimeout(r, 20));
      Mod.FS.writeFile("/input", png);
      api.SetVariable("tessedit_pageseg_mode", "6");
      if (api.SetImageFile(1, 0) === 1) throw {code:"ocr_image"};
      api.Recognize(null);
      const t = api.GetTSVText(0);
      api.Clear();
      return parseTsv(t);
    });
    ocrChain = run.catch(() => {});
    return run;
  }};
}
async function ocrFreeTest(){
  S.ocrTest = {busy:true}; render();
  await new Promise(r => setTimeout(r, 50));
  const c = document.createElement("canvas"); c.width = 1000; c.height = 360;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 1000, 360);
  g.fillStyle = "#111"; g.font = "bold 44px Arial, sans-serif";
  g.fillText("TAX INVOICE No: TST-4821", 40, 110); g.fillText("Grand Total 7,350.00", 40, 230);
  const t0 = Date.now();
  const o = await ocrCanvas(c, "3");
  const secs = Math.max(1, Math.round((Date.now() - t0) / 1000));
  if (!o) S.ocrTest = {ok:false, msg:"Free OCR is not working: " + ocrProblem() + "."};
  else {
    const ok = /4821/.test(o.text) && /7,?350/.test(o.text);
    S.ocrTest = {ok, msg: ok ? "Free OCR works (" + (S.ocrKind === "built-in" ? "built into this app, no download" : "downloaded engine") + "): the test image was read correctly in " + secs + " s."
      : "Free OCR started but misread the test image: \u201c" + o.text.replace(/\s+/g, " ").trim().slice(0, 80) + "\u201d."};
  }
  render();
}
/* ---------- the approved bills as a file (src/js/01: exportXml's zip, exportCsv's register) ---------- */
function zipOne(name, text){
  const enc = new TextEncoder(), nameB = enc.encode(name), data = enc.encode(text), crc = crc32(data);
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (Math.floor(now.getSeconds() / 2));
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const lh = new DataView(new ArrayBuffer(30));
  lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
  lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
  lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nameB.length, true); lh.setUint16(28, 0, true);
  const cd = new DataView(new ArrayBuffer(46));
  cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(10, 0, true);
  cd.setUint16(12, dosTime, true); cd.setUint16(14, dosDate, true); cd.setUint32(16, crc, true);
  cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true); cd.setUint16(28, nameB.length, true);
  cd.setUint16(30, 0, true); cd.setUint16(32, 0, true); cd.setUint16(34, 0, true); cd.setUint16(36, 0, true); cd.setUint32(38, 0, true); cd.setUint32(42, 0, true);
  const cdOffset = 30 + nameB.length + data.length, cdSize = 46 + nameB.length;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, 1, true); end.setUint16(10, 1, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, cdOffset, true); end.setUint16(20, 0, true);
  return new Blob([lh.buffer, nameB, data, cd.buffer, nameB, end.buffer], {type:"application/zip"});
}
function registerCsv(list, co){
  const head = ["Client","Invoice date","Invoice no","Deductee","PAN","GSTIN","Payment type","Section (2025 Act)","Old section","Taxable value","Invoice total","TDS base","Rate %","TDS booked","TDS that applies","Reason TDS not booked","Reverse charge","RCM tax","GST credit","Party ledger","Expense ledger","Approved on","Sent to Tally"];
  const rows = list.map(e => { const s = e.snapshot || {}; return [co.name, e.x.invoiceDate, e.x.invoiceNo, e.x.vendorName, s.pan, e.x.vendorGstin, s.label, s.ref, s.old, s.base, s.total, s.applicable ? s.tdsBase : 0, s.rate, s.tds, s.tdsWould != null ? s.tdsWould : s.tds, s.skip ? skipText(s.skip) : "", s.rcm ? catLabel(RCM_CATS, s.rcm.cat) + " @ " + s.rcm.rate + "%" : "No", s.rcm ? s.rcm.tax : 0, s.blocked ? "Blocked: " + catLabel(BLOCK_CATS, s.blocked) : s.noItc ? (s.noItc === "unregistered" ? "No credit: client not registered" : "No credit: billed to another GSTIN") : "Claimed", e.partyLedger, e.expenseLedger, (e.approvedAt || "").slice(0, 10), e.exportedAt ? e.exportedAt.slice(0, 10) : "No"]; });
  return "\uFEFF" + [head].concat(rows).map(r => r.map(csvCell).join(",")).join("\r\n");
}
/* ---------- a ledger list's and a Tally bank book's file (src/js/22-written-rules.js: importLedgerList, importTallyBook) ---------- */
async function ledgerListRead(file){
  const b = B(); if (!b) return;
  let list = [];
  try {
    if (/\.xml$/i.test(file.name) || /^\s*<\??(xml|envelope)/i.test(await file.slice(0, 200).text())){
      let text = await file.text();
      text = text.replace(/&#([0-9]+);/g, (m, n) => { const c = +n; return c < 32 && c !== 9 && c !== 10 && c !== 13 ? "" : m; });
      const doc = new DOMParser().parseFromString(text, "text/xml");
      doc.querySelectorAll("LEDGER").forEach(l => {
        const name = l.getAttribute("NAME") || (l.querySelector("NAME.LIST > NAME, NAME") || {}).textContent || "";
        const q = sel => { const n = l.querySelector(sel); return n ? n.textContent.trim() : ""; };
        if (name.trim()) list.push({name: name.trim(), group: q("PARENT"), pan: q("INCOMETAXNUMBER"), gstin: q("PARTYGSTIN") || q("GSTREGISTRATIONNUMBER")});
      });
      // a group already listed in other capitals takes Tally's own spelling ("Cash-in-hand" for "Cash-in-Hand")
      doc.querySelectorAll("GROUP").forEach(g => { const n = g.getAttribute("NAME"); if (!n) return; const k = TALLY_GROUPS.findIndex(x => x.toLowerCase() === n.toLowerCase()); if (k < 0) TALLY_GROUPS.push(n); else TALLY_GROUPS[k] = n; });
    } else {
      const grids = await gridsFromSheet(file);
      grids.forEach(grid => {
        let hi = -1, cName = 0, cGroup = -1, cPan = -1, cGst = -1, cAc = -1;
        for (let i = 0; i < Math.min(grid.length, 30); i++){
          const r = grid[i].map(cellText);
          const n = r.findIndex(x => /^(ledger\s*name|name(\s*of\s*(the\s*)?(ledger|account))?|account\s*name|particulars|ledger)$/i.test(x));
          if (n >= 0){ hi = i; cName = n; cGroup = r.findIndex(x => /^(under|group|parent|group\s*name)$/i.test(x)); cPan = r.findIndex(x => /pan|income\s*tax/i.test(x)); cGst = r.findIndex(x => /gstin|gst\s*(no|number|registration)/i.test(x)); cAc = r.findIndex(x => /a\/?c\s*no|account\s*(no|number)/i.test(x)); break; }
        }
        // a sheet with no "Ledger name" / "Particulars" heading is not a ledger list (a title, an address, a notes sheet):
        // left out, never read from its first row (next-fix-audit-imports)
        if (hi < 0) return;
        grid.slice(hi + 1).forEach(r => {
          const name = cellText(r[cName]);
          if (!name || /^(total|grand total|list of (ledgers|accounts))/i.test(name)) return;
          list.push({name, group: cGroup >= 0 ? cellText(r[cGroup]) : "", pan: cPan >= 0 ? cellText(r[cPan]) : "", gstin: cGst >= 0 ? cellText(r[cGst]) : "", acNo: cAc >= 0 ? cellText(r[cAc]) : ""});
        });
      });
    }
  } catch (e){ toast("Could not read the ledger list: " + ((e && e.message) || "unknown format")); return; }
  const seen = new Set();
  list = list.filter(l => { const k = l.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length){ toast("No ledger names found in " + file.name + " (a column headed Ledger name or Particulars)."); return; }
  const groupSet = new Set(list.map(l => l.group).filter(Boolean));
  const now = new Date().toISOString();
  Ledgers.take(b.cid, {list, parents: {}, at: now, srcAt: now, src: "file", file: file.name});
  b.ledgers = Object.assign(b.ledgers || {}, {groups: Array.from(new Set((b.ledgers.groups || []).concat(Array.from(groupSet)))).sort()});
  // pending ledgers that now exist in Tally are no longer pending
  b.newLed = b.newLed.filter(n => !seen.has(n.name.toLowerCase()));
  saveBank({ledgers: true, newLed: true});
  // choices that no longer match a Tally ledger go back to review
  b.rows.forEach(r => { if (["ready", "suggested"].includes(r.state) && r.ledger && !exactLedger(r.ledger)){ r.userSet = false; r.state = "attention"; } });
  suggestAll(b.rows, true); saveBank({rows: true});
  const mapped = autoMapCompanyLedgers(CO(b.cid));
  toast(list.length + " ledgers imported from Tally" + (mapped.length ? "; " + mapped.length + " default ledger names matched" : "") + ".");
  render();
}
async function tallyBookRead(file){
  const b = B(), st = curStmt();
  if (!b || !st){ toast("Open a statement first."); return; }
  try {
    const grids = await gridsFromSheet(file);
    const entries = [];
    grids.forEach(grid => {
      let hi = -1, c = {};
      for (let i = 0; i < Math.min(grid.length, 40); i++){
        const r = grid[i].map(cellText);
        const di = r.findIndex(x => /^date$/i.test(x)), dr = r.findIndex(x => /^debit/i.test(x)), cr = r.findIndex(x => /^credit/i.test(x));
        if (di >= 0 && dr >= 0 && cr >= 0){ hi = i; c = {date: di, debit: dr, credit: cr, part: r.findIndex(x => /particulars/i.test(x)), vt: r.findIndex(x => /vch\s*type|voucher\s*type/i.test(x)), vn: r.findIndex(x => /vch\s*no|voucher\s*no/i.test(x))}; break; }
      }
      if (hi < 0) return;
      grid.slice(hi + 1).forEach(r => {
        const date = bankDate(r[c.date]); if (!date) return;
        const dr = bankAmount(r[c.debit]) || 0, cr = bankAmount(r[c.credit]) || 0;
        if (!dr && !cr) return;
        entries.push({date, debit: Math.abs(dr), credit: Math.abs(cr), party: c.part >= 0 ? cellText(r[c.part]) : "", vt: c.vt >= 0 ? cellText(r[c.vt]) : "", vn: c.vn >= 0 ? cellText(r[c.vn]) : ""});
      });
    });
    if (!entries.length){ toast("No vouchers found. In Tally open the bank ledger (Display > Account Books > Ledger), export it to Excel, and upload that file."); return; }
    b.books[st.acctId] = {entries, file: file.name, importedAt: new Date().toISOString()};
    saveBank({books: true});
    const acc = (CO(b.cid).bankAccounts || []).find(a => a.id === st.acctId);
    const n = matchTallyBook(acc, b.rows, true);
    saveBank({rows: true});
    toast(entries.length + " Tally vouchers read; " + n + " statement rows are already in Tally.");
    render();
  } catch (e){ toast("Could not read the Tally bank book: " + ((e && e.message) || "unknown format")); }
}
if (typeof globalThis === "object") Object.assign(globalThis, {rarePartsIn, ocrInWorker, ocrBuiltInLoad, ocrFreeTest, zipOne, registerCsv, ledgerListRead, tallyBookRead});
/* @react-lazy: end */
