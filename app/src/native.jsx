// The phone app (next-mobile, docs/MOBILE-RELEASE.md): the same build wrapped by Capacitor for iPhone and Android. In a
// browser nothing here does anything: window.Capacitor is put on the page only by the app's own shell, and the native
// part (native/app.js, with the Capacitor plugins) is its own file, fetched only inside the app.
import { useState } from "react";

// asked once, as the page opens (the app's shell has put window.Capacitor there by then)
const NATIVE = (() => { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } })();
export const isNative = () => NATIVE;
export const LOCK_KEY = "fincom:applock";
const get = () => { try { return localStorage.getItem(LOCK_KEY) === "1"; } catch (e) { return false; } };

if (NATIVE) import("./native/app.js").then((m) => m.start(), () => { /* the page works as the website does */ });

// Settings > Firm account, in the app only: lock FinCom with the phone's fingerprint, face or PIN when it is opened
export function AppLockBox() {
  const [on, setOn] = useState(get);
  if (!isNative()) return null;
  const flip = (v) => { try { localStorage.setItem(LOCK_KEY, v ? "1" : "0"); } catch (e) { /* stays as it was */ } setOn(get()); };
  return <label className="chk" style={{ marginTop: 10 }} data-app-lock=""><input type="checkbox" checked={on} onChange={(ev) => flip(ev.target.checked)} /> Lock FinCom on this phone with fingerprint, Face ID or the phone’s PIN</label>;
}
