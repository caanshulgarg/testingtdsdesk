// Post automatically: the rules and the run (src/js/90-autopost.js, marked @react-lazy: kept out of legacy.js and its size
// budget), loaded when a client has it on or a page shows it (lib/autopostBoot.js loadAP)
import "../../../src/js/99-screen-parts.js";
import "../../../src/js/90-autopost.js";
import "../../../src/js/96-bank-sent-heal.js";
// (a credit card's lines are posted with the card's vouchers: src/js/96-bank-card.js)
import "./bankCard.js";
import "../../../src/js/98-link-record.js";
import "../../../src/js/97-postto-link.js";
import "../../../src/js/98-post-register.js";
// next-problem-tabs: what did not go through is never sent by itself (lib/notThrough.js: postRegHeld, bankSendWhy)
import "./notThrough.js";
export const AutoPost = globalThis.AutoPost;
