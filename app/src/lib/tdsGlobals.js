// The TDS screens' own program, kept out of legacy.js (its size budget, tests/run_stability.py) and loaded with them
// (next-challan-match): the one challan matcher's rules, shared with the tds-challan-match function
// (server/_shared/tdsmatch.js, an ES module here, its names put on globalThis as the one-file site has them), TDSMatch
// (src/js/86) and the deductees' PANs (PANCheck, TDSPanFix: src/js/87), each marked @react-lazy (build.py lazy_files).
import "../../../src/js/99-screen-parts.js";
import * as TM from "../../../server/_shared/tdsmatch.js";
Object.assign(globalThis, TM);
// 24Q's text file and its download (TDS24Q_FILE, payFvuDownload: src/js/73-tds-24q-file.js)
import "../../../src/js/73-tds-24q-file.js";
// speed part 2: AS26 (26AS / AIS against the books, src/js/69-tds-26as.js), out of legacy.js, with the TDS screens
import "../../../src/js/69-tds-26as.js";
import "../../../src/js/70-traces-files.js";
import "../../../src/js/86-tds-match.js";
import "../../../src/js/87-pan-check.js";
import "../../../src/js/88-tds-added.js";
import "../../../src/js/89-tds-adjust.js";
import "../../../src/js/91-tds-audit.js";
import "../../../src/js/92-tds-file.js";
import "../../../src/js/93-tds-autoplace.js";
import "../../../src/js/94-tds-remarks.js";
