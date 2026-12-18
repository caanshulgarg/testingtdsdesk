// FinCom's Motion for Arc (vite.config.js points "motion/react" here). An accounting tool moves calmly: every Arc
// component takes the reduced-motion path it already has (a short fade, no travel, no spring, no blur), whatever the
// computer's own setting. Everything else is Motion as it is.
// next-size-room (the first file's size budget, tests/run_legacy_room.py): `motion` here is Motion's own component made with
// its animation and gesture features only (what Motion calls domAnimation). Dragging and panning, and layout animation
// (Motion's projection: about a tenth of the first file), come in a file of their own once the page is up
// (calm-motion-max.js), and are then added to every motion component, those already drawn at their next drawing. Until
// then nothing differs on the page: with every animation on its reduced path, a layout change is instant either way, and
// the drawer's pull to close (drawer.tsx: draggable only when motion is not reduced) is off in FinCom whether or not it is in.
import { createMotionProxy } from "../../../node_modules/framer-motion/dist/es/render/components/create-proxy.mjs";
import { createDomVisualElement } from "../../../node_modules/framer-motion/dist/es/render/dom/create-visual-element.mjs";
import { animations } from "../../../node_modules/framer-motion/dist/es/motion/features/animations.mjs";
import { gestureAnimations } from "../../../node_modules/framer-motion/dist/es/motion/features/gestures.mjs";
import { rarePart } from "../../lib/rareParts.js";
export * from "framer-motion";
export const motion = /*@__PURE__*/ createMotionProxy({ ...animations, ...gestureAnimations }, createDomVisualElement);
export const useReducedMotion = () => true;

// the rest of Motion's features, fetched quietly once the page is up (a failed fetch: told to Sentry, tried again after a
// minute and when the line comes back, three times at most)
const getMax = rarePart(() => import("./calm-motion-max.js"), "the drawer's pull and layout animation");
let tries = 0, done = false;
function more() {
  if (done || tries >= 3) return;
  tries++;
  getMax().then((m) => {
    done = true; m.install();
    try { if (window.S && S.firm && typeof window.render === "function") window.render(); } catch (e) { /* the next drawing has them */ }
  }, () => { setTimeout(more, 60000); });
}
if (typeof window === "object") {
  window.addEventListener("online", () => { if (!done) more(); });
  const idle = (f) => (typeof requestIdleCallback === "function" ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 1500));
  setTimeout(() => idle(more), 1000);
}
