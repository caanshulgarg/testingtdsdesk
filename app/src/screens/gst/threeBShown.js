// GSTR.threeBShown, put on GSTR by the GST screens that draw a month's 3B (Returns, Month first), so the program every page
// loads does not carry it (next-gst-fixhere: moved out of src/js/12, which keeps the worker and the kept state it reads).
// It works out nothing of its own: the worker's 3B when it still stands, else GSTR.threeB, the same figures.
/* global GSTR, S, BOOKS_REV */
// GSTR-3B's drawing (Gstr3b): the month's 3B the worker worked out with them, while nothing it is worked out from has
// changed (the same books, entries, save, GST's kept state, the carry put in, the year's 2B matching run); else here
GSTR.threeBShown = function (ym, reg) {
    const p = this._work, w = p && p.t ? this.keptState() : null;
    if (w && !p.fail && p.b === S.books && p.V === S.books.vouchers && p.rev === BOOKS_REV && p.all === w.all && p.g === w.g && p.ym === ym && p.reg === (reg || "") && p.ai === this.aiKey(reg) && this._carry === p.carry) return p.t;
    return this.threeB(ym, reg);
  };
