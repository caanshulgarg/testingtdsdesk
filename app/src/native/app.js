// The phone app's native part (next-mobile; docs/MOBILE-RELEASE.md). Fetched only inside the app (src/native.jsx), so
// nothing here runs, or is downloaded, in a browser. It joins the phone to what the page already does; no screen of its own
// apart from the lock and the offline cover:
//   camera     "Take photo" (UploadBlock: doAct("camera") clicks #camIn) opens the phone's camera; the photo goes to
//              handleFiles like a chosen file (src/js/27)
//   files      PDFs and statements: the page's own <input type=file> opens the phone's file picker (Capacitor does it)
//   share      Android "Share to FinCom" (ShareInPlugin.java): the shared images and PDFs go to handleFiles once signed in
//   lock       Settings > Firm account: fingerprint, Face ID or the phone's PIN when the app is opened or comes back
//              after a minute away; the screen is covered while the app is in the background
//   back       Android's back button: closes a pop-up, then goes back, then leaves the app
//   links      a link to another site opens in the phone's browser
//   offline    "You're offline": changes made meanwhile are sent by the page's own sync when the line is back (54-live-sync)
//   downloads  an Excel, PDF or Tally file the page saves (a link with download) goes to the phone's share sheet: Save to
//              Files / Drive, WhatsApp, email (a web view cannot save a blob: link)
//   push       ready, but off until the build has the keys (FINCOM_PUSH=1, vite.config.js)
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Camera } from "@capacitor/camera";
import { Browser } from "@capacitor/browser";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { Network } from "@capacitor/network";
import { PushNotifications } from "@capacitor/push-notifications";
import { NativeBiometric } from "@capgo/capacitor-native-biometric";
import { lockOn, cover, uncover, MARK } from "../native.jsx";

const ShareIn = registerPlugin("ShareIn");
const AWAY_MS = 60000;
const say = (t) => { try { if (typeof toast === "function") toast(t); } catch (e) { /* no toast yet */ } };
let busy = false;   // the camera or a share is in front: coming back from it is not "opening the app"

// ---- camera
async function snap() {
  busy = true;
  try {
    const r = await Camera.takePhoto({ quality: 80, correctOrientation: true, saveToGallery: false });
    const blob = await (await fetch(r.webPath)).blob();
    const f = new File([blob], "bill-" + Date.now() + ".jpg", { type: blob.type || "image/jpeg" });
    handleFiles([f], typeof pickMode === "string" ? pickMode : "company");
  } catch (e) {
    if (!/cancel/i.test(String((e && e.message) || e))) say("The camera could not be opened. You can choose a photo with Upload bills instead.");
  } finally { busy = false; }
}

// ---- downloads
export const fileName = (a) => String(a.getAttribute("download") || "FinCom file").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 120) || "FinCom file";
async function saveOut(a) {
  const name = fileName(a);
  busy = true;
  try {
    const blob = await (await fetch(a.href)).blob();
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
    const { uri } = await Filesystem.writeFile({ path: "out/" + name, data, directory: Directory.Cache, recursive: true });
    window.__fincomSaved = { name, uri };   // what was last handed to the share sheet (tests/run_native_noop.py)
    await Share.share({ title: name, files: [uri], dialogTitle: "Save or send " + name });
  } catch (e) {
    if (!/cancel/i.test(String((e && e.message) || e))) say("The file is ready, but the phone could not open Save or share. Please try again.");
  } finally { busy = false; }
}

// ---- share to FinCom (Android): the files wait until FinCom is signed in and has drawn
let shared = [];
const ready = () => { try { return typeof handleFiles === "function" && typeof S === "object" && S && S.firm && !(typeof signInNeeded === "function" && signInNeeded()); } catch (e) { return false; } };
async function takeShared() {
  try {
    const { files = [] } = await ShareIn.take();
    for (const x of files) {
      const blob = await (await fetch(Capacitor.convertFileSrc("file://" + x.path))).blob();
      shared.push(new File([blob], x.name || "shared", { type: x.type || blob.type }));
    }
    if (files.length) await ShareIn.clear();   // the copies in the app's cache go once read
  } catch (e) { /* not Android, or nothing shared */ }
  handOver();
}
function handOver() {
  if (!shared.length) return;
  if (!ready()) { setTimeout(handOver, 1500); return; }
  const files = shared; shared = [];
  say(files.length === 1 ? "Reading the shared file…" : "Reading " + files.length + " shared files…");
  handleFiles(files, S.view === "company" && S.coId ? "company" : "auto");
}

// ---- lock
let locked = false, pausedAt = 0;
async function lock() {
  if (locked || !lockOn()) return;
  let can = false;
  try { can = (await NativeBiometric.isAvailable({ useFallback: true })).isAvailable; } catch (e) { /* none on this phone */ }
  if (!can) { uncover("lock"); return; }   // never locked out: a phone with no fingerprint, face or PIN opens as before
  locked = true; unlock();
}
async function unlock() {
  cover("lock", MARK + "<h1 style=\"margin:0;font-size:22px\">FinCom is locked</h1><p style=\"margin:0\">Unlock with your fingerprint, Face ID or the phone’s PIN.</p>");
  try {
    await NativeBiometric.verifyIdentity({ reason: "Unlock FinCom", title: "Unlock FinCom", useFallback: true, fallbackTitle: "Use the phone’s PIN" });
    locked = false; uncover("lock");
  } catch (e) {
    cover("lock", MARK + "<h1 style=\"margin:0;font-size:22px\">FinCom is locked</h1><p style=\"margin:0\">Not unlocked.</p>", [["Unlock", () => unlock(), true]]);
  }
}

// ---- offline
let offlineSeen = false;
function line(st) {
  if (st && st.connected) { uncover("offline"); offlineSeen = false; return; }
  if (offlineSeen) return;
  offlineSeen = true;
  cover("offline", MARK + "<h1 style=\"margin:0;font-size:22px\">You’re offline</h1><p style=\"margin:0;max-width:320px\">FinCom needs the internet to sync. What you do meanwhile is kept on this phone and sent when you are back online.</p>",
    [["Try again", () => Network.getStatus().then((s) => { offlineSeen = false; line(s); if (!s.connected) say("Still offline."); }), true], ["Keep working offline", () => uncover("offline")]]);
}

// ---- push (off until the keys are in the build)
async function push() {
  if (typeof __FINCOM_PUSH__ === "undefined" || !__FINCOM_PUSH__) return;
  try {
    PushNotifications.addListener("registration", (t) => { window.fincomPushToken = t.value; });
    PushNotifications.addListener("registrationError", () => { window.fincomPushToken = ""; });
    // shortcut: the token is kept on the page only; send it to the server when reminders are built
    const p = await PushNotifications.requestPermissions();
    if (p.receive === "granted") await PushNotifications.register();
  } catch (e) { /* no keys in this build: no reminders, nothing else changes */ }
}

// each part on its own: one plugin missing or failing never stops the others
const safe = (f) => { try { const r = f(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* that part only */ } };

export function start() {
  document.documentElement.classList.add("is-native");
  document.addEventListener("click", (ev) => {
    const t = ev.target;
    if (t && t.id === "camIn") { ev.preventDefault(); snap(); return; }
    const d = t && t.closest && t.closest("a[download]");
    if (d && /^(blob|data):/.test(d.href)) { ev.preventDefault(); saveOut(d); return; }
    const a = t && t.closest && t.closest("a[href]");
    if (!a) return;
    let u; try { u = new URL(a.href, location.href); } catch (e) { return; }
    if (/^https?:$/.test(u.protocol) && u.origin !== location.origin) { ev.preventDefault(); Browser.open({ url: u.href }); }
  }, true);
  const open0 = window.open;
  window.open = function (url, ...rest) {
    try { const u = new URL(String(url), location.href); if (/^https?:$/.test(u.protocol) && u.origin !== location.origin) { Browser.open({ url: u.href }); return null; } } catch (e) { /* as before */ }
    return open0.call(window, url, ...rest);
  };
  safe(() => App.addListener("backButton", ({ canGoBack }) => {
    if (document.querySelector('[data-native-cover="lock"]')) return;
    if (document.querySelector('[data-native-cover="offline"]')) { uncover("offline"); return; }
    const pop = document.querySelector('[role="dialog"], [aria-modal="true"], details.more[open]');
    if (pop) { (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })); return; }
    if (canGoBack) history.back(); else App.minimizeApp();
  }));
  safe(() => App.addListener("pause", () => { pausedAt = Date.now(); if (lockOn() && !busy) cover("lock", MARK); }));
  safe(() => App.addListener("resume", () => { if (!busy && lockOn() && Date.now() - pausedAt > AWAY_MS) lock(); else if (!locked) uncover("lock"); takeShared(); }));
  safe(() => ShareIn.addListener("shared", () => { takeShared(); }));   // iPhone: no share target yet, so this fails quietly
  safe(() => Network.addListener("networkStatusChange", line));
  safe(() => Network.getStatus().then(line));
  safe(lock); safe(takeShared); safe(push);
}
