// The phone app (next-mobile, docs/MOBILE-RELEASE.md): the same build wrapped by Capacitor for iPhone and Android. In a
// browser nothing here does anything: window.Capacitor is put on the page only by the app's own shell, and the native
// part (native/app.js, with the Capacitor plugins) is its own file, fetched only inside the app.
import { useState } from "react";

// asked once, as the page opens (the app's shell has put window.Capacitor there by then)
const NATIVE = (() => { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } })();
export const isNative = () => NATIVE;
export const LOCK_KEY = "fincom:applock";
export const lockOn = () => { try { return localStorage.getItem(LOCK_KEY) === "1"; } catch (e) { return false; } };

// a cover over the whole app (the lock, the offline note); one at a time, by its name. The words are this file's and
// native/app.js's own (never from data), so innerHTML is safe here
export const MARK = '<div aria-hidden="true" style="width:64px;height:64px;border-radius:16px;background:#4F46E5;color:#fff;font:700 40px/64px Geist Variable,system-ui,sans-serif">F</div>';
export function cover(name, html, buttons) {
  uncover(name);
  const d = document.createElement("div");
  d.setAttribute("data-native-cover", name); d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true");
  d.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;background:var(--bg,#fff);color:var(--text,#111827);font:16px/1.5 Inter Variable,system-ui,sans-serif";
  d.innerHTML = html;
  (buttons || []).forEach(([label, go, primary]) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label; b.className = "btn" + (primary ? " primary" : "");
    b.style.cssText = "min-height:44px;min-width:200px"; b.onclick = go; d.appendChild(b);
  });
  document.body.appendChild(d);
  const first = d.querySelector("button"); if (first) first.focus();
}
export const uncover = (name) => document.querySelectorAll('[data-native-cover="' + name + '"]').forEach((e) => e.remove());

if (NATIVE) {
  // with the lock on, nothing is shown until it is unlocked (native/app.js); if that part cannot load, it stays covered
  if (lockOn()) cover("lock", MARK);
  import("./native/app.js").then((m) => m.start(), () => {
    if (lockOn()) cover("lock", MARK + '<h1 style="margin:0;font-size:22px">FinCom is locked</h1><p style="margin:0">The lock could not start. Close FinCom and open it again.</p>');
  });
}

// Settings > Firm account, in the app only: lock FinCom with the phone's fingerprint, face or PIN when it is opened
export function AppLockBox() {
  const [on, setOn] = useState(lockOn);
  if (!NATIVE) return null;
  const flip = (v) => { try { localStorage.setItem(LOCK_KEY, v ? "1" : "0"); } catch (e) { /* stays as it was */ } setOn(lockOn()); };
  return <label className="chk" style={{ marginTop: 10 }} data-app-lock=""><input type="checkbox" checked={on} onChange={(ev) => flip(ev.target.checked)} /> Lock FinCom on this phone with fingerprint, Face ID or the phone’s PIN</label>;
}
