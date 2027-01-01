// Design mockups only (next-oss-designs, 01-Jan-2027). Each function draws one state of a new feature into the staging app's
// own page (its sidebar, top bar, Settings list, cards, tables and dialog), using the app's own class names, so the mockup
// looks like the app does today. Made-up data only. shoot.js loads this into the page and calls MOCK.<scene>(...).
// Not product code: nothing here is wired to Razorpay, the speech server or the status checks.
(function () {
  const svg = (d, s = 16, extra = "") => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
  const I = {
    mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>',
    square: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    spark: '<path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    hist: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    server: '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
    tally: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M8 8h8M12 8v8"/>',
    bank: '<path d="M3 21h18"/><path d="M5 21V10M19 21V10M9 21V10M15 21V10"/><path d="M12 3 2 9h20Z"/>',
    gst: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const phone = () => innerWidth <= 760;
  const title = (t, crumbs) => { const h = $(".tbar-title h2"); if (h) h.textContent = t; const n = $(".tbar-title .note"); if (n && crumbs !== undefined) n.textContent = crumbs; };

  /* ============================== 1. Plan and billing ============================== */
  // PlanCredit (app/src/screens/Account.jsx) grown into "Plan and billing": the same pane, figures, module table and
  // Refresh; plus the subscription (Razorpay Subscriptions), the payment method, GST invoices, and the failed-payment state.
  const INV = [
    ["FC/26-27/01184", "01-Jan-2027", "Jan 2027", "2,499.00", "449.82", "2,948.82", "due"],
    ["FC/26-27/00977", "01-Dec-2026", "Dec 2026", "2,499.00", "449.82", "2,948.82", "paid"],
    ["FC/26-27/00771", "01-Nov-2026", "Nov 2026", "2,499.00", "449.82", "2,948.82", "paid"],
    ["FC/26-27/00563", "01-Oct-2026", "Oct 2026", "999.00", "179.82", "1,178.82", "paid"],
    ["FC/26-27/00402", "01-Sep-2026", "Sep 2026", "999.00", "179.82", "1,178.82", "paid"],
  ];
  function billing(state) {
    const failed = state === "failed";
    const nav = $$(".setnav button");
    nav.forEach((b) => b.removeAttribute("aria-current"));
    const pl = $('.setnav [data-set-item="plan"]');
    if (pl) { pl.setAttribute("aria-current", "page"); pl.innerHTML = "<span>Plan and billing</span><small" + (failed ? ' style="color:var(--bad);font-weight:600">payment failed' : ">Practice · active") + "</small>"; if (failed) pl.classList.add("warn"); }
    const needs = $(".set-needs"); if (needs) needs.remove();
    const body = $(".setbody"); if (!body) throw new Error("no .setbody");
    const back = $(".set-back", body); body.innerHTML = ""; if (back) body.appendChild(back);
    const rows = INV.map((r, i) => { const due = r[6] === "due" && failed, paid = r[6] === "paid" || (r[6] === "due" && !failed);
      return `<tr><td>${r[1]}</td><td class="n">₹${r[5]}</td><td>${r[0]}</td><td>${r[2]}</td><td class="n">₹${r[3]}</td><td class="n">₹${r[4]}</td>
        <td>${due ? '<span class="tag bad">not paid</span>' : paid ? '<span class="tag ok">paid</span>' : ""}</td>
        <td style="white-space:nowrap"><button class="linkbtn">${svg(I.dl, 14)} PDF</button></td></tr>`; }).join("");
    const mods = [["📄 Reading bills", '<span class="tag ok">in the plan</span>', "1,240", "—"], ["🏦 Bank statements", '<span class="tag ok">in the plan</span>', "86", "—"],
      ["✨ Ask FinCom", "₹0.50 a question", "214", "₹107.00"], ["🎙 Voice in Ask FinCom", '<span class="tag ok">in the plan</span>', "39", "—"], ["🧾 GST returns", "included", "18", "—"]]
      .map((m) => `<tr><td>${m[0]}</td><td>${m[1]}</td><td class="n">${m[2]}</td><td class="n">${m[3]}</td></tr>`).join("");
    body.insertAdjacentHTML("beforeend", `
      <header class="sethead"><h2 tabindex="-1">Plan and billing</h2><p>Your plan, the next charge and every GST invoice. Payments go through Razorpay: FinCom never sees your card, bank or UPI PIN.</p></header>
      ${failed ? `<div class="bill-alert" role="alert">${svg(I.alert, 20)}<div><b>The payment for January did not go through</b>
        <p>₹2,948.82 was due on 01-Jan-2027. Your bank declined the UPI Autopay charge (not enough balance in the account). FinCom keeps working as usual until <b>08-Jan-2027</b>.</p>
        <div class="bill-steps"><span>Razorpay tries again: <i>03-Jan</i></span><span>and <i>05-Jan</i></span><span>We email <i>demo.owner@example.com</i> each time</span></div>
        <div class="row" style="gap:8px"><button class="btn small primary">Pay ₹2,948.82 now</button><button class="btn small">Change payment method</button><button class="linkbtn">Why did it fail?</button></div></div></div>` : ""}
      <section class="setcard">
        <div class="bill-plan-h"><b>Practice</b>${failed ? '<span class="tag bad">payment due</span>' : '<span class="tag ok">active</span>'}<span class="note">billed monthly · since 01-Nov-2026</span></div>
        <p class="note" style="margin:0 0 10px">Up to 25 clients, 3 people, reading bills and bank statements, GST and TDS returns.</p>
        <dl class="bill-figs">
          <div><dt>Price</dt><dd>₹2,499<small>a month + 18% GST</small></dd></div>
          <div><dt>${failed ? "Due now" : "Next charge"}</dt><dd${failed ? ' style="color:var(--bad)"' : ""}>₹2,948.82<small>${failed ? "since 01-Jan-2027" : "on 01-Feb-2027"}</small></dd></div>
          <div><dt>Pays with</dt><dd>UPI Autopay<small>demo@okbank · limit ₹5,000</small></dd></div>
          <div><dt>Credit left</dt><dd>₹412.50<small>for Ask FinCom and extra reading</small></dd></div>
        </dl>
        <div class="row" style="gap:8px"><button class="btn small primary">Change plan</button><button class="btn small">Change payment method</button><button class="btn small">Add credit</button><span style="flex:1"></span><button class="linkbtn">Cancel the plan</button></div>
        <div class="bill-lock">${svg(I.lock, 13)} Secured by Razorpay. The mandate can also be paused or cancelled from your UPI app.</div>
      </section>
      <section class="setcard"><h3 class="setcard-h">This month</h3>
        <div class="bill-use">
          <div><b>18 of 25 clients</b><div class="set-bar"><i style="width:72%"></i></div><span class="note">7 more before you need a bigger plan</span></div>
          <div><b>2 of 3 people</b><div class="set-bar"><i style="width:66%"></i></div><span class="note">1 more can be invited</span></div>
        </div>
        <div class="tblwrap" style="margin-top:12px"><table class="data" data-statement=""><thead><tr><th>What</th><th>How it is charged</th><th class="n">This month</th><th class="n">Spent</th></tr></thead><tbody>${mods}</tbody></table></div>
      </section>
      <section class="setcard bill-inv"><h3 class="setcard-h">GST invoices</h3>
        <p class="note">Each charge has a tax invoice in FinCom's name, with your firm's GSTIN <b>27AAAFD0000D1Z2</b> (made up) for input credit. <button class="linkbtn">Change the GSTIN or address</button></p>
        <div class="tblwrap"><table class="data" data-statement=""><thead><tr><th>Date</th><th class="n">Total</th><th>Invoice no.</th><th>For</th><th class="n">Taxable</th><th class="n">GST</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="row" style="margin-top:10px;gap:8px"><button class="btn small">${svg(I.dl, 14)} Download all (FY 2026-27, zip)</button><button class="btn small">Refresh</button><button class="btn small">Show credit history</button></div>
      </section>`);
  }
  function changePlan() {
    billing("active");
    const card = (n, p, u, inc, cls, tag) => `<div class="plan ${cls}">${tag || ""}<h4>${n}</h4><div class="price">₹${p}<small> /month + GST</small></div><ul>${inc.map((x) => "<li>" + x + "</li>").join("")}</ul>${u ? '<p class="note" style="margin:8px 0 0">' + u + "</p>" : ""}</div>`;
    askConfirm({ title: "Change plan", wide: true, ok: "Continue to payment",
      body: `<div class="seg bill-cycle" role="tablist"><button class="on">Monthly</button><button>Yearly · 2 months free</button></div>
        <div class="plans">
          ${card("Solo", "999", "", ["5 clients", "1 person", "Reading bills and bank", "GST and TDS returns"], "")}
          ${card("Practice", "2,499", "", ["25 clients", "3 people", "Everything in Solo", "Voice in Ask FinCom"], "cur", '<span class="tag no">current</span>')}
          ${card("Firm", "5,999", "", ["Unlimited clients", "10 people", "Everything in Practice", "Priority support, call back in 2 hours"], "pick", '<span class="tag ok">chosen</span>')}
        </div>
        <div class="prorate"><span>Today: the rest of January at the new price, less what you paid</span><b>₹2,200.00 + GST = ₹2,596.00</b>
          <span>From 01-Feb-2027, each month</span><b>₹5,999.00 + GST = ₹7,078.82</b></div>
        <p class="note" style="margin:8px 0 0">₹7,078.82 is above your UPI Autopay limit of ₹5,000, so Razorpay asks you to approve a new mandate once. Moving to a smaller plan happens at the end of the month; nothing is refunded for the days already paid.</p>` });
  }

  /* ============================== 2. Voice in Ask FinCom ============================== */
  // The Ask FinCom drawer (parts/Assistant.jsx and assistant.css), with the mic (AssistantVoice.jsx) in three new states.
  const wave = (n, live) => Array.from({ length: n }, (_, i) => { const h = live ? Math.max(3, Math.round(4 + 24 * Math.abs(Math.sin(i * 0.61) * Math.cos(i * 0.23 + 1)))) : 3; return `<i class="${live && i < n * 0.78 ? "" : "q"}" style="height:${i < n * 0.78 ? h : 3}px"></i>`; }).join("");
  function voice(state) {
    const co = "Sunrise Demo Traders Pvt Ltd";
    const w = phone() ? "100vw" : "min(640px,100vw)";
    let ask = "";
    const chips = `<span class="asst-tools"><button type="button" class="asst-tool" title="New conversation">${svg(I.plus, 16)}</button><button type="button" class="asst-tool">${svg(I.hist, 16)}</button></span>`;
    const lang = `<select class="asst-lang" aria-label="Language for voice"><option>Hindi or English · auto</option></select>`;
    if (state === "listening") {
      ask = `<div class="vrec" aria-live="polite"><span class="vdot" aria-hidden="true"></span><span class="vtime">0:07</span><div class="vwave" aria-hidden="true">${wave(phone() ? 46 : 84, true)}</div></div>
        <div class="vlive"><em>Is mahine ka GST kitna banta hai</em> …</div>
        <div class="asst-askbar"><button type="button" class="asst-act">${svg(I.x, 15)} Cancel</button><span class="asst-hint">Listening · tap ■ to stop</span><span class="grow"></span>
          <button type="button" class="asst-act asst-mic rec" aria-pressed="true" title="Stop and show the words">${svg(I.square, 12)}</button></div>`;
    } else if (state === "review") {
      ask = `<div style="display:flex;gap:6px;flex-wrap:wrap;padding:2px 0 4px"><span class="vchip">${svg(I.mic, 12)} Heard in <b>Hinglish</b> · 0:09</span><span class="vchip">Check the words, then Ask</span></div>
        <textarea rows="2" aria-label="Your question">Sunrise Demo Traders ka is mahine ka GST kitna banta hai, aur 2B mein kitna ITC aaya?</textarea>
        <div class="asst-askbar"><button type="button" class="asst-act asst-upbtn">${svg(I.clip, 15)} Attach</button><button type="button" class="asst-act asst-mic big" title="Speak again">${svg(I.mic, 16)}</button>${lang}
          <span class="asst-hint"><kbd>Enter</kbd> to ask</span><span class="grow"></span><button type="submit" class="btn small primary asst-send">${svg(I.send, 14)} Ask</button></div>`;
    } else {
      ask = `<div class="verr" role="alert">${svg(I.alert, 17)}<div><b>FinCom could not hear you</b><br>The microphone is blocked for this site. Click the 🔒 in the address bar, allow Microphone, then tap the mic again.
          <div class="row"><button class="btn small">Try again</button><button class="linkbtn">Type instead</button></div></div></div>
        <textarea rows="1" aria-label="Your question" placeholder="Ask about ${co}'s books, tax, or a notice…"></textarea>
        <div class="asst-askbar"><button type="button" class="asst-act asst-upbtn">${svg(I.clip, 15)} Attach</button><button type="button" class="asst-act asst-mic big" title="Speak">${svg(I.mic, 16)}</button>${lang}
          <span class="asst-hint">Other messages: “Speech server busy, try in a minute” · “Too long: up to 2 minutes” · offline</span><span class="grow"></span><button type="submit" class="btn small primary asst-send" disabled>${svg(I.send, 14)} Ask</button></div>`;
    }
    const thread = `<div class="asst-thread"><div class="asst-empty"><span class="asst-mark big" aria-hidden="true">${svg(I.spark, 18)}</span><p class="asst-empty-t">${co}</p>
      <p class="note">Ask about this client's books, TDS or GST: type or speak, in English, Hindi or Hinglish.</p></div></div>`;
    document.body.insertAdjacentHTML("beforeend", `<div class="asst-panel mock-drawer" data-side="right" style="width:${w};z-index:72" role="dialog" aria-label="FinCom Assistant">
      <div><h2>FinCom Assistant</h2><button class="xbtn" aria-label="Close">${svg(I.x, 16)}</button></div>
      <div style="display:flex;flex-direction:column;flex:1;overflow:hidden"><div class="asst-body">
        <div class="asst-scope"><div class="seg" role="tablist"><button class="on">${co}</button><button>Whole firm</button></div>${chips}</div>
        <div class="asst-scroll" style="flex:1;overflow:auto">${thread}</div>
        <div class="vnote">${svg(I.server, 13)} Speech is turned into text on FinCom's own server in Mumbai. The recording is deleted as soon as the words are back.</div>
        <form class="asst-ask" onsubmit="return false">${ask}</form>
      </div></div></div>`);
  }

  /* ============================== 3. First-run tour ============================== */
  const STEPS = [
    null,
    { sel: () => $(".tb-tally button") || $(".gs-step, .ov-steps *"), t: "1. Connect Tally", p: "FinCom reads this client's books from TallyPrime and posts entries back. Install the small FinCom Bridge on the computer where Tally runs; it takes about 2 minutes.", btn: "Next", side: "bottom" },
    { sel: () => sideLink("Bank"), t: "2. Add a bank account", p: "Upload a statement (PDF or Excel) or forward the bank's email. FinCom reads every line and suggests the Tally ledger for it.", btn: "Next", side: "right" },
    { sel: () => sideLink("GST"), t: "3. GST returns", p: "GSTR-1, 3B and the 2B match are worked out from the books. Connect the GST portal once to download 2B by itself each month.", btn: "Next", side: "right" },
    { sel: () => $(".mock-launch"), t: "4. Ask FinCom", p: "Ask anything about this client's books, in English or Hindi, by typing or with the mic. It reads and works out; it never posts or files by itself.", btn: "Done", side: "top" },
  ];
  function sideLink(w) { const l = $$("#side .side-link").find((e) => e.querySelector(".side-word") && e.querySelector(".side-word").textContent.trim() === w); if (l && l.offsetParent) return l;
    // a phone: the bottom bar's button, else its More (the page is one tap further; the card says so)
    const bar = $$("#side .side-link").filter((e) => e.offsetParent);
    return bar.find((e) => e.textContent.trim().startsWith(w)) || Object.assign(bar.find((e) => /More/.test(e.textContent)) || {}, { viaMore: w }); }
  function tour(step) {
    if (!$(".mock-launch")) document.body.insertAdjacentHTML("beforeend", `<button class="mock-launch" style="${phone() ? "right:12px;bottom:96px;width:48px;height:48px;padding:0;justify-content:center;font-size:0" : ""}">${svg(I.spark, phone() ? 20 : 16)} <span>Ask about Sunrise Demo…</span></button>`);
    const dots = (n) => `<div class="tour-dots" aria-label="Step ${n} of 4">${[1, 2, 3, 4].map((i) => `<i class="${i === n ? "on" : ""}"></i>`).join("")}<span>${n} of 4</span></div>`;
    if (step === 0) {
      document.body.insertAdjacentHTML("beforeend", `<div class="tour-hole" style="left:50%;top:50%;width:0;height:0;outline:0"></div>
        <div class="tour-pop tour-welcome" role="dialog" aria-label="Welcome" style="left:50%;top:50%;transform:translate(-50%,-50%)">
          <button class="tour-x" aria-label="Skip the tour">${svg(I.x, 16)}</button>
          <h3>Welcome to FinCom, Demo Associates</h3><p>Four things to set up for each client. A one-minute tour shows where each one is.</p>
          <div class="tour-ill"><div data-tone="indigo"><i>${svg(I.tally, 16)}</i>Connect Tally</div><div data-tone="sky"><i>${svg(I.bank, 16)}</i>Bank</div><div data-tone="emerald"><i>${svg(I.gst, 16)}</i>GST</div><div data-tone="violet"><i>${svg(I.spark, 16)}</i>Ask FinCom</div></div>
          <div class="tour-foot"><button class="linkbtn tour-skip">Skip, I'll explore myself</button><button class="btn small primary">Show me</button></div>
          <p class="note" style="margin-top:10px;font-size:12px">You can take the tour again any time from Help.</p></div>`);
      return;
    }
    const s = STEPS[step], el = s.sel();
    if (!el || !el.getBoundingClientRect) throw new Error("no element for step " + step);
    const more = el.viaMore ? `<p class="note" style="margin-top:8px">On a phone ${el.viaMore} is under More.</p>` : "";
    const r = el.getBoundingClientRect(), pad = 6;
    const hole = { l: r.left - pad, t: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
    let side = s.side, W = Math.min(340, innerWidth - 24), H = 190;
    if (phone() && side === "right") side = hole.t > innerHeight / 2 ? "top" : "bottom";
    let L, T, arrow;
    if (side === "right") { L = hole.l + hole.w + 14; T = Math.max(12, hole.t + hole.h / 2 - 40); arrow = `left:-7px;top:${hole.t + hole.h / 2 - T - 7}px`; }
    else if (side === "bottom") { L = Math.min(innerWidth - W - 12, Math.max(12, hole.l + hole.w / 2 - W + 40)); T = hole.t + hole.h + 14; arrow = `top:-7px;left:${hole.l + hole.w / 2 - L - 7}px;transform:rotate(135deg)`; }
    else { L = Math.min(innerWidth - W - 12, Math.max(12, hole.l + hole.w / 2 - W + 40)); T = hole.t - H - 14; arrow = `bottom:-7px;left:${hole.l + hole.w / 2 - L - 7}px;transform:rotate(-45deg)`; }
    document.body.insertAdjacentHTML("beforeend", `<div class="tour-hole" style="left:${hole.l}px;top:${hole.t}px;width:${hole.w}px;height:${hole.h}px"></div>
      <div class="tour-pop" role="dialog" aria-label="${s.t}" style="left:${L}px;top:${T}px;width:${W}px"><span class="tour-arrow" style="${arrow}"></span>
        <button class="tour-x" aria-label="Skip the tour">${svg(I.x, 16)}</button><h3>${s.t}</h3><p>${s.p}</p>${more}
        <div class="tour-foot">${dots(step)}<div class="row">${step > 1 ? '<button class="btn small">Back</button>' : ""}<button class="btn small primary">${s.btn}</button></div></div></div>`);
    if (side === "top") { const pop = $$(".tour-pop").pop(); pop.style.top = Math.max(8, hole.t - pop.offsetHeight - 14) + "px"; }
  }

  /* ============================== 4. System status ============================== */
  const COMP = [
    ["Sign-in and your data", "FinCom's cloud (Mumbai)", "ok"], ["Reading bills and statements", "", "ok"], ["Ask FinCom", "", "ok"],
    ["Voice in Ask FinCom", "FinCom's speech server (Mumbai)", "ok"], ["Tally bridge updates", "", "ok"], ["Payments", "Razorpay", "ok"],
    ["GST portal", "run by the government; FinCom only watches it", "ok"], ["Income-tax and TRACES portals", "run by the government; FinCom only watches it", "ok"],
  ];
  const bars = (seed, bad) => Array.from({ length: phone() ? 45 : 90 }, (_, i) => { const x = (i * 37 + seed * 11) % 97; return `<i class="${bad && i === (phone() ? 44 : 89) ? "w" : x === 3 ? "w" : x === 71 && seed % 3 === 0 ? "b" : ""}"></i>`; }).join("");
  function status(state) {
    const inc = state === "incident";
    title("System status", "");
    const app = $("#app");
    const comp = COMP.map((c, i) => { const w = inc && i === 1; return `<div class="st-row"><div class="st-name">${c[0]}${c[1] ? "<small>" + c[1] + "</small>" : ""}</div>
      <span class="st-state ${w ? "warn" : "ok"}">${w ? "Slow" : "Working"}</span><div class="st-bars" aria-label="last ${phone() ? 45 : 90} days">${bars(i, w)}</div>
      <div class="st-axis"><span>${phone() ? 45 : 90} days ago</span><span>${i === 6 ? "99.2%" : i === 1 && inc ? "99.86%" : "99.98%"} working</span><span>Today</span></div></div>`; }).join("");
    app.innerHTML = `<div style="max-width:880px;margin:0 auto">
      <div class="st-hero ${inc ? "inc" : ""}"><span class="st-ic">${svg(inc ? I.alert : I.check, 22, 'stroke-width="2.6"')}</span><div>
        <h2>${inc ? "Reading bills is slow" : "All systems working"}</h2><p>${inc ? "Bills take up to 10 minutes to read instead of 1. Nothing is lost; everything uploaded will be read." : "Checked every minute. Last check 11:42 IST, 01-Jan-2027."}</p></div>
        <button class="btn small st-sub">Get updates by email</button></div>
      ${inc ? `<h3 class="st-h">Now</h3><div class="st-inc"><h4>Reading bills is slow <span class="tag warn">identified</span></h4><ol class="st-tl">
        <li class="now"><b>11:35 IST</b> The reading service's provider is answering slowly. We moved reading to the backup; times are coming down.</li>
        <li><b>11:10 IST</b> Identified: bills are waiting 5 to 10 minutes to be read.</li>
        <li><b>10:52 IST</b> Investigating reports of slow reading.</li></ol></div>` : ""}
      <h3 class="st-h">Parts of FinCom</h3><div class="st-list">${comp}</div>
      <h3 class="st-h">Past problems</h3>
      <div class="st-inc"><h4>GST portal not answering <span class="tag ok">resolved</span><span class="note">27-Dec-2026 · 1 h 40 min</span></h4><p class="note" style="margin:0">The government's GST portal was down for maintenance. 2B downloads waited and ran by themselves when it came back.</p></div>
      <div class="st-inc"><h4>Sign-in slow for some firms <span class="tag ok">resolved</span><span class="note">14-Dec-2026 · 22 min</span></h4><p class="note" style="margin:0">A database update took longer than planned. No data was lost.</p></div>
      <p class="st-foot">This page is also at status.fincom.live, and works even when FinCom itself does not open.</p></div>`;
  }
  function help(state) {
    const inc = state === "incident";
    const top = $$("#app p, #app .note").find((e) => /Search the guide/.test(e.textContent));
    if (!top) throw new Error("no help line");
    top.insertAdjacentHTML("beforeend", ` <span style="white-space:nowrap">·<button class="linkbtn help-status mock-ring ${inc ? "inc" : ""}">${inc ? "Reading bills is slow: see status" : "All systems working"}</button></span>`);
    const gs = $$(".sp-art").find((e) => /Getting started/.test(e.textContent));
    if (gs) gs.insertAdjacentHTML("afterend", '<button class="sp-art mock-ring">Take the tour again</button>');
  }

  window.MOCK = { billing, changePlan, voice, tour, status, help };
})();
