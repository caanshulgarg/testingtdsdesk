// ux wave 3, speed (Sentry "Page blocked", FINCOM-APP-STAGING-K and its family; the audit: "loading 4,620 vouchers takes
// 2.85 s on the main thread"): a client's books read from this browser's store (Books.read, src/js/04: the records
// "bke:<cid>" {s, v: the entries}, "bkw:<cid>" {s, d: the rest} and the older single "books:<cid>", in one transaction)
// came out of the store in one task: the browser made every entry an object of the page there and then (14,788 made-up
// entries: 400-500 ms at a 4x slower CPU, the longest task of a client's opening). Now a small worker of its own reads the
// same records in the same one transaction and hands them over in parts (the entries PART at a time, the rest key by
// key), each part its own task here. The same records, the same values (the browser's own copy, as the store gives
// them): Books.read goes on with them exactly as before. No worker, a store the worker cannot open, or any failure: read
// here as before (IDBStore.gets). tests/run_speed_w3.py
const PART = 1000, WAIT_MS = 30000;

// the worker: opens the page's database (never makes one: a database it would have to make is given up), reads the keys
// in one read-only transaction, closes it, and sends what it read in parts
function worker() {
  const say = (m) => self.postMessage(m);
  self.onmessage = (ev) => {
    const { id, name, keys, part } = ev.data || {};
    let made = false, db = null;
    const fail = (why) => { try { if (db) db.close(); } catch (e) { /* closed */ } say({ id, t: "err", why: String(why || "") }); };
    let r;
    try { r = indexedDB.open(name); } catch (e) { fail(e && e.message); return; }
    r.onupgradeneeded = () => { made = true; try { r.transaction.abort(); } catch (e) { /* given up */ } };
    r.onerror = () => fail(made ? "no such database" : r.error && r.error.message);
    r.onblocked = () => {};
    r.onsuccess = () => {
      db = r.result; db.onversionchange = () => { try { db.close(); } catch (e) { /* closed */ } };
      let st;
      try { st = db.transaction("docs").objectStore("docs"); } catch (e) { fail(e && e.message); return; }
      const out = []; let n = keys.length;
      keys.forEach((k, i) => {
        const q = st.get(k);
        q.onerror = () => fail(q.error && q.error.message);
        q.onsuccess = () => { out[i] = q.result; if (--n) return; try { db.close(); } catch (e) { /* closed */ } send(out); };
      });
    };
    // each record: its own fields first (the big one left out: an entries list, or the rest's object), then the big one in parts
    const send = (out) => {
      try {
        out.forEach((x, i) => {
          if (!x || typeof x !== "object" || Array.isArray(x)) { say({ id, t: "rec", i, x, big: "" }); return; }
          const big = Array.isArray(x.v) ? "v" : x.d && typeof x.d === "object" && !Array.isArray(x.d) ? "d" : "";
          const top = {}; Object.keys(x).forEach((k) => { if (k !== big) top[k] = x[k]; });
          say({ id, t: "rec", i, x: top, big });
          if (big === "v") for (let j = 0; j < x.v.length; j += part) say({ id, t: "v", i, v: x.v.slice(j, j + part) });
          if (big === "d") Object.keys(x.d).forEach((k) => say({ id, t: "d", i, k, v: x.d[k] }));
        });
        say({ id, t: "end", n: out.length });
      } catch (e) { say({ id, t: "err", why: String((e && e.message) || e) }); }
    };
  };
}

const R = { w: null, off: false, nid: 0, jobs: new Map() };
function start() {
  if (R.w || R.off) return R.w;
  try {
    const url = URL.createObjectURL(new Blob(["(" + worker.toString() + ")()"], { type: "text/javascript" }));
    R.w = new Worker(url);
    R.w.onmessage = (ev) => { const m = ev.data || {}, j = R.jobs.get(m.id); if (j) j.take(m); };
    R.w.onerror = (e) => { try { e.preventDefault(); } catch (x) { /* */ } stop(); };
    R.w.onmessageerror = () => stop();
  } catch (e) { R.off = true; R.w = null; }
  return R.w;
}
// the worker gone: every read waiting on it is read here instead
function stop() { R.off = true; try { if (R.w) R.w.terminate(); } catch (e) { /* */ } R.w = null; const js = [...R.jobs.values()]; R.jobs.clear(); js.forEach((j) => j.fall()); }

// [records] as IDBStore.gets gives them, read by the worker; null when it could not (then read here)
function readThere(keys) {
  const db = IDBStore.db, w = db && start();
  if (!w) return Promise.resolve(null);
  return new Promise((ok) => {
    const id = ++R.nid, out = [], timer = setTimeout(() => { if (R.jobs.get(id)) { R.jobs.delete(id); ok(null); } }, WAIT_MS);
    const end = (v) => { clearTimeout(timer); R.jobs.delete(id); ok(v); };
    R.jobs.set(id, {
      fall: () => end(null),
      take: (m) => {
        if (m.t === "err") { end(null); return; }
        if (m.t === "rec") { out[m.i] = m.big === "v" ? Object.assign(m.x, { v: [] }) : m.big === "d" ? Object.assign(m.x, { d: {} }) : m.x; return; }
        if (m.t === "v") { const a = out[m.i].v; for (let k = 0; k < m.v.length; k++) a.push(m.v[k]); return; }
        if (m.t === "d") { Object.defineProperty(out[m.i].d, m.k, { value: m.v, enumerable: true, writable: true, configurable: true }); return; }
        if (m.t === "end") { out.length = m.n; end(out); }
      },
    });
    try { w.postMessage({ id, name: db.name, keys, part: PART }); } catch (e) { end(null); }
  });
}

// the books' records only (Books.read: bke, bkw, books), on the store the page has open
export function installBooksRead() {
  if (typeof IDBStore !== "object" || !IDBStore || IDBStore.gets.viaWorker || typeof Worker !== "function" || typeof Blob !== "function") return;
  const here = IDBStore.gets;
  const gets = function (keys) {
    if (!Array.isArray(keys) || !/^bke:/.test(String(keys[0] || "")) || !this.db || R.off) return here.call(this, keys);
    return readThere(keys).then((got) => { if (!got) return here.call(this, keys); gets.took++; return got; });
  };
  // (took: the reads the worker answered; here: the read of before. Both for tests/run_speed_w3.py)
  gets.viaWorker = true; gets.here = here; gets.took = 0;
  IDBStore.gets = gets;
}
