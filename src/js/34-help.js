/* ================================================================== */
/* "How this tab works": a guide to every GST and TDS tab, one tap    */
/* away, kept open while you move between tabs                        */
/* ================================================================== */
const Help = {
  // each tab: what it is for, what to do step by step, where its figures come from, what to watch. next-size-room: the words
  // are in src/js/34-help-texts.js, put here (Help.T replaced) when that file comes (Help.load); the keys stay here, so each tab's button is
  // drawn at once (the file's keys are checked against these: Help.loaded)
  T: {},
  KEYS: "gst:r1 gst:r3b gst:qtr gst:cmp08 gst:gstr4 gst:vault gst:inreg gst:r2b gst:itcfinal gst:adv gst:rev gst:amend gst:g9 gst:g9c tds:years tds:year tds:recon tds:traces tds:certs tds:26Q:summary tds:26Q:file tds:24Q:summary tds:24Q:file tds:26Q:challans tds:26Q:deductees tds:26Q:deductions tds:26Q:checks tds:24Q:employees tds:24Q:challans tds:24Q:annex2 tds:24Q:checks".split(" "),
  // review item 37: every screen's "?" opens its own topic. GST and TDS tabs have theirs above; the other screens of a
  // client use the guide's articles (GUIDE.A in src/js/40), as "page:<article>"
  PAGES: {reports: "reports", lookup: "lookup", letters: "letters", mis: "mis", audit: "audit"},
  topic(k){ return this.T[k] || (String(k).startsWith("page:") && typeof GUIDE === "object" ? GUIDE.A[k.slice(5)] : null) || null; },
  // next-size-room: whether the tab has a guide, its words in or not (the button is drawn by this); whether they are in
  has(k){ k = String(k || ""); return k.startsWith("page:") ? typeof GUIDE === "object" && GUIDE.KEYS.includes(k.slice(5)) : this.KEYS.includes(k); },
  loaded(){ return Object.keys(this.T).length > 0; },
  // the words' file (src/js/34-help-texts.js) asked for once; when it cannot come, the panel says so with Try again
  // (window.loadHelpTexts, app/src/lib/rareParts.js: a second ask goes past the failed one, and the failure is reported)
  load(){
    if (this.loaded() || this._p) return this._p || null;
    this.failed = "";
    const go = typeof window === "object" && window.loadHelpTexts;
    if (typeof go !== "function"){ this.failed = "code"; return null; }
    this._p = go().then(() => { this._p = null; this.after(); }, e => { this._p = null; this.failed = e && e.partLoad ? "load" : "code"; this.after(); });
    return this._p;
  },
  key(){
    if (S.view === "company" && S.tab !== "books"){
      if (S.tab === "clientInbox") return "page:inbox";
      if (S.tab === "bank") return "page:" + (typeof bankTab === "function" && S.bank && bankTab() === "rules" ? "bankrules" : "bank");
      if (S.tab === "sales") return "page:sales";
      if (["invoices", "review", "export", "done", "collect"].includes(S.tab) && typeof docType === "function" && docType() === "bills") return "page:bills";
      return "";
    }
    if (S.view === "company" && S.tab === "books" && typeof booksTab === "function" && this.PAGES[booksTab()]) return "page:" + this.PAGES[booksTab()];
    if (S.view !== "company" || S.tab !== "books" || !S.books || S.books.loading) return "";
    const t = typeof booksTab === "function" ? booksTab() : "";
    if (t === "gst") return "gst:" + (S.gstPart || "r1");
    // round 46: the Checks tab's guide is the one of the certificates and rates; the Challans tab's that of a return's challans
    if (t === "tds"){ const v = S.tdsView || "years"; return v === "return" ? "tds:" + (S.tdsForm || "26Q") + ":" + (S.tdsTab || "") : v === "checks" ? "tds:certs" : v === "challans" ? "tds:26Q:challans" : "tds:" + v; }
    return "";
  },
  html(k){
    const x = this.topic(k);
    if (!x){
      if (!this.has(k)) return "";
      const head = '<div class="help-head"><b>How this tab works</b><button class="linkbtn" data-help="close" aria-label="Close">\u2715</button></div>';
      if (this.failed) return head + '<p class="note" data-help-failed>' + (this.failed === "load" ? "The guide couldn\u2019t be loaded. Check the connection and press Try again." : "Something went wrong showing the guide. Press Try again; if it happens again, tell support.") + ' <button class="linkbtn" data-help-retry>Try again</button></p>';
      this.load();
      return head + '<p class="note" data-help-loading>Loading the guide\u2026</p>';
    }
    return '<div class="help-head"><b>How this tab works: ' + esc(x.t) + '</b><button class="linkbtn" data-help="close" aria-label="Close">\u2715</button></div>' +
      "<h4>What it is for</h4><p>" + esc(x.what) + "</p>" +
      (x.steps && x.steps.length ? "<h4>What to do</h4><ol>" + x.steps.map(s => "<li>" + esc(s) + "</li>").join("") + "</ol>" : "") +
      (x.from ? "<h4>Where the figures come from</h4><p>" + esc(x.from) + "</p>" : "") +
      (x.watch && x.watch.length ? "<h4>Watch for</h4><ul>" + x.watch.map(s => "<li>" + esc(s) + "</li>").join("") + "</ul>" : "");
  },
  // after every render: a button beside the tab bar, and the panel kept in step with the tab shown
  after(){
    const k = this.key(), has = this.has(k), at = k + (this.topic(k) ? "" : this.failed ? "!" : "\u2026");
    let p = document.getElementById("helpPanel");
    if (has){
      // on the row of month and downloads under the GST tabs, where there is room; on TDS, the line of years and quarters
      const gnav = document.querySelector('#app nav.sbar[aria-label="GST"]'), grow = gnav && gnav.nextElementSibling && gnav.nextElementSibling.classList.contains("revfilter") ? gnav.nextElementSibling : null;
      const bar = grow || gnav || document.querySelector("#app .tds-crumbs");
      // a bar drawn by React has the button drawn by React (app/src/parts/HelpButton.jsx)
      if (bar && !bar.querySelector("[data-help]") && !(typeof reactOwned === "function" && reactOwned(bar))) bar.insertAdjacentHTML("beforeend", '<button class="help-btn" data-help="open" title="How this tab works">? How this tab works</button>');
    }
    if (S.helpOpen && has){
      if (!p){ p = document.createElement("aside"); p.id = "helpPanel"; p.className = "help-panel"; p.setAttribute("aria-label", "How this tab works"); document.body.appendChild(p); }
      if (p.dataset.k !== at){ p.dataset.k = at; p.innerHTML = this.html(k); }
      // a click outside it, Esc and (a phone) Back close it, like every overlay (app/src/parts/dismiss.js); the
      // "How this tab works" button itself toggles it
      if (!this.undock && typeof window === "object" && window.FCOverlay){
        const el = p; this.undock = window.FCOverlay.add(el, () => { S.helpOpen = false; Help.after(); }, {also: () => Array.from(document.querySelectorAll("[data-help]"))});
      }
    } else {
      if (p) p.remove();
      if (this.undock){ const u = this.undock; this.undock = null; u(); }
    }
    document.body.classList.toggle("help-on", !!(S.helpOpen && has));
  }
};
if (typeof document !== "undefined") document.addEventListener("click", e => {
  // next-size-room: the guide's words could not be loaded: asked for again
  if (e.target.closest("[data-help-retry]")){ Help.failed = ""; const p = document.getElementById("helpPanel"); if (p) p.dataset.k = ""; Help.after(); return; }
  const t = e.target.closest("[data-help]"); if (!t) return;
  S.helpOpen = t.dataset.help === "open" ? !S.helpOpen : false; Help.after();
});
// Esc closes the guide and nothing else: the app's own Esc (which leaves the screen) must not run as well
if (typeof document !== "undefined") document.addEventListener("keydown", e => { if (e.key === "Escape" && S.helpOpen && document.getElementById("helpPanel")){ e.stopImmediatePropagation(); e.preventDefault(); S.helpOpen = false; Help.after(); } }, true);
