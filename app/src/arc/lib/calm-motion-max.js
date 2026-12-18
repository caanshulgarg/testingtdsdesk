// next-size-room: Motion's dragging, panning and layout animation (its projection), out of the first file (calm-motion.js
// fetches this file once the page is up and calls install): added to Motion's features as its own LazyMotion does
import { loadFeatures } from "../../../node_modules/framer-motion/dist/es/motion/features/load-features.mjs";
import { drag } from "../../../node_modules/framer-motion/dist/es/motion/features/drag.mjs";
import { layout } from "../../../node_modules/framer-motion/dist/es/motion/features/layout.mjs";
export function install() { loadFeatures({ ...drag, ...layout }); }
