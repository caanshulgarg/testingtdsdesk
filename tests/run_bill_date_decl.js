// node run_bill_date_decl.js - a purchase bill's date is the one under "Dated" / "Invoice Date" (or the e-invoice's Ack
// Date), never a date inside the declaration about income-tax returns ("Ack no for FY 2022-23-... dt 17.10.2023") or the
// "Digitally signed on" line. A Tally e-invoice, read by the built-in OCR, lost its "Dated" label (page layout) or put
// the date four lines below it (scattered text), and the date of the IT-return declaration was taken: 17.10.2023 for a
// bill of 1-Nov-26 (owner, Dec 2026). The bill below is made up; it has the same layout and the same trap.
const fs = require("fs");
const read = f => fs.readFileSync(__dirname + "/../src/js/" + f, "utf8");
const docs = read("01-documents-in-the-firm-account.js"), bills = read("01-reading-bills.js");
function grab(src, name){
  let i = src.indexOf("\nfunction " + name + "(");
  if (i >= 0){ const j = src.indexOf("\n}\n", i); return src.slice(i, j + 3); }
  i = src.indexOf("\nconst " + name + " ");
  if (i < 0) throw new Error("not found: " + name);
  return src.slice(i, src.indexOf("\n", i + 1) + 1);
}
const names = [[docs, "MONTHS"], [docs, "toIsoDate"], [bills, "datesIn"], [bills, "OTHER_DATES"]];
for (const n of ["DECL_DATES", "STAMP_DATES", "NOT_BILL_DATES", "NOT_BILL_LABELS", "findDate", "checkAiDate"]) if (bills.indexOf("\nconst " + n + " ") >= 0 || bills.indexOf("\nfunction " + n + "(") >= 0) names.push([bills, n]);
const code = names.map(([s, n]) => grab(s, n)).join("\n");
const api = new Function(code + "\nreturn {datesIn, findDate, checkAiDate: typeof checkAiDate === 'function' ? checkAiDate : null};")();
const lines = t => t.split(/\n/).map(l => l.replace(/[|]/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);

// the built-in OCR's page layout: the "Dated" label is lost, its date is on the next line beside the bill number
const LAYOUT = `Tax Invoice e-Invoice
IRN : 5b0c7e1d9a2f44c6a8e3d1f0b9c27a64e8d5f3a1c0b2e7d4-
91af3c2e7b6d
Ack No. : 192650000012345
Ack Date : 1-Nov-26
Sunrise Facility Services Private Limited Invoice No. | |
Plot 7, Industrial Area, Lucknow SFS/2627/0458 1-Nov-26
Ring Road, Reference No. & Date. Other References
GSTIN/UIN: 09ABCDE1234F1Z5 |
Buyer (Bill to)
Example Traders Private Limited
GSTIN/UIN : 09PQRST6789K1Z3
Sl Description of Services HSN/SAC Amount
1 Maintenance Charges 997221 50,000.00
CGST 9% 4,500.00
SGST 9% 4,500.00
Total 59,000.00
Remarks:
Maintenance charges for the M/o Nov 2026
Declaration
1.We declare that we have filed our IT Returns for last two
FY, Ack no for FY 2022-23-112233445566778 dt 14.09.2023 Bank Name : Example Bank
and Ack No for FY 2023-24-998877665544332 dt 21.09. A/c No. : 000111222333
2024. Don't deduct any extra TDS.
Digitally signed on 03-11-2026 19:21:28
Authorised Signatory`;
// the built-in OCR's scattered text: every block on its own line, the date four lines under "Dated", "Date" at a line's end
const SCATTERED = `Tax Invoice
e-Invoice
Ack No.
192650000012345
Ack Date
1-Nov-26
Sunrise Facility Services Private Limited
Invoice No.
Dated
[
Plot 7, Industrial Area, Lucknow
SFS/2627/0458
1-Nov-26
Reference No. & Date
Other References
GSTIN/UIN: 09ABCDE1234F1Z5
Total 59,000.00
FY, Ack no for FY 2022-23-112233445566778 dt 14.09.2023 Bank Name
and Ack No for FY 2023-24-998877665544332 dt 21.09.
Digitally signed on 03-11-2026 19:21:28`;
// the same scattered text without the e-invoice header: the bill-number block still gives the date
const SCATTERED_NO_ACK = SCATTERED.replace(/Ack No\.\n\d+\nAck Date\n1-Nov-26\n/, "");
// the PDF's own text (a text PDF): label and value side by side
const TEXT = LAYOUT.replace("Invoice No. | |", "Invoice No. Dated");
// a bill whose only date is after "dt." in the bill line still reads (the "dt" label is kept for real bills)
const DT_BILL = `Example Hardware Store
GSTIN 09ABCDE1234F1Z5
Bill No. 77 dt. 05.11.2026
Total 1,180.00`;

let bad = 0;
const check = (name, got, want) => { const ok = got === want; console.log((ok ? "  ok   " : "  FAIL ") + name + ": " + got + (ok ? "" : " (want " + want + ")")); if (!ok) bad++; };
check("1-Nov-26 is 1 Nov 2026", api.datesIn("Dated 1-Nov-26")[0], "2026-11-01");
check("OCR page layout (Dated label lost)", api.findDate(lines(LAYOUT)), "2026-11-01");
check("OCR scattered text (date 4 lines below Dated)", api.findDate(lines(SCATTERED)), "2026-11-01");
check("OCR scattered text, no e-invoice Ack Date", api.findDate(lines(SCATTERED_NO_ACK)), "2026-11-01");
check("PDF text", api.findDate(lines(TEXT)), "2026-11-01");
check("bill dated only with dt.", api.findDate(lines(DT_BILL)), "2026-11-05");
check("declaration only: no bill date", api.findDate(lines("Declaration\nAck no for FY 2022-23-112233 dt 14.09.2023\nDigitally signed on 03-11-2026 19:21:28")), "");
// the other dates of a bill's header (review of the first fix): the look-ahead stops at an order's, a challan's or a
// reference's row; a bill number is not its date; the e-invoice's Ack Date comes before a "dt"
const F = t => api.findDate(lines(t));
check("Dated lost, look-ahead reaches Buyer's Order No. Dated", F("Invoice No. Dated\nSFS/2627/0458\nDelivery Note Mode/Terms\nBuyer's Order No. Dated\nPO9 15-10-2026"), "");
check("Invoice No. only, then Buyer's Order No.", F("Invoice No.\nSFS/2627/0458\nDelivery Note\nBuyer's Order No.\nPO9 15-10-2026"), "");
check("Tally header with reference and order dates", F("Invoice No. Dated\nSFS/2627/0458 1-Nov-26\nDelivery Note Mode/Terms of Payment\nReference No. & Date. Other References\nRF22 dt 20-10-2026\nBuyer's Order No. Dated\nPO9 15-10-2026"), "2026-11-01");
check("label line goes on to an order number", F("Invoice No. A1 Buyer's Order No. 77\n15-10-2026\nDelivery Note"), "");
check("PO dated vs Invoice Date", F("Invoice No. A1\nPO No 77 dated 15-10-2026\nInvoice Date 05-11-2026"), "2026-11-05");
check("bill number like a date is not the date", F("Invoice No. 12/11/26\nItem"), "");
check("Ack Date before a challan's dt", F("Ack Date: 02-11-2026\nChallan no 5 dt 10-10-2026"), "2026-11-02");
check("Ack Date before an order's dt", F("Ack Date : 02-11-2026\nOrder no 77 dt 15-10-2026"), "2026-11-02");
check("Ack Date alone", F("Ack No. 1234 Ack Date : 2-Nov-26\nBill To: ABC"), "2026-11-02");
check("Dated before Ack Date", F("Ack Date : 2-Nov-26\nInvoice No. Dated\nX/1 1-Nov-26"), "2026-11-01");
// a declaration or stamp word on the bill-date line cuts the line there, it does not drop it
check("Invoice Date ... TDS applicable", F("Tax Invoice\nInvoice Date 05-11-2026 TDS applicable\nTotal 100.00"), "2026-11-05");
check("Date ... FY 2026-27", F("Invoice No: A12 Date: 05/11/2026 FY 2026-27\nTotal"), "2026-11-05");
check("Date ... IT return filed", F("Date 05-11-2026 IT return filed"), "2026-11-05");
check("Dated ... Declaration", F("Invoice No. 45 Dated 05-11-2026 Declaration: We declare"), "2026-11-05");
check("Due Date on the bill-number line", F("Invoice No: 45 Due Date: 20-11-2026\nDate: 05-11-2026"), "2026-11-05");
check("Digitally signed ... Date: only", F("Digitally signed by XYZ Date: 2026.11.05"), "");
// Claude's reading: a date that the bill's text shows only in the declaration or the signature line is replaced
if (!api.checkAiDate){ console.log("  FAIL checkAiDate missing"); bad++; }
else {
  const j1 = {invoiceDate: "2023-09-14", uncertainFields: []};
  api.checkAiDate(j1, [LAYOUT]);
  check("Claude took the declaration's date: replaced", j1.invoiceDate, "2026-11-01");
  check("... and marked for checking", (j1.uncertainFields || []).includes("invoiceDate"), true);
  const j2 = {invoiceDate: "2026-11-03", uncertainFields: []};
  api.checkAiDate(j2, [SCATTERED]);
  check("Claude took the signature's date: kept (signing is not a declaration)", j2.invoiceDate + " " + j2.uncertainFields.length, "2026-11-03 0");
  const j3 = {invoiceDate: "2026-11-01", uncertainFields: []};
  api.checkAiDate(j3, [LAYOUT]);
  check("Claude's right date kept", j3.invoiceDate + " " + j3.uncertainFields.length, "2026-11-01 0");
  const ai = (d, t) => { const j = {invoiceDate: d, uncertainFields: []}; api.checkAiDate(j, [].concat(t)); return j.invoiceDate + (j.uncertainFields.length ? " unsure" : ""); };
  check("Claude's date also on the Dated line: kept", ai("2026-11-05", "Invoice No. Dated\nX 05-11-2026\nDeclaration ... dt 05-11-2026"), "2026-11-05");
  check("signed the same day (no labelled date): kept", ai("2026-11-05", "Invoice X\nDigitally signed on 05-11-2026\nGSTIN"), "2026-11-05");
  check("TDS words on the date row: kept", ai("2026-11-05", "Invoice No. 1 Date 05-11-2026 TDS @2% deducted\nTotal"), "2026-11-05");
  check("declaration date, only a challan dt in the text: not replaced, marked", ai("2023-09-14", "Challan no 5 dt 10-10-2026\nAck no for FY 2022-23-1122 dt 14.09.2023"), "2023-09-14 unsure");
  const j4 = {invoiceDate: "2026-11-01", uncertainFields: []};
  api.checkAiDate(j4, []);
  check("no text (scan): Claude's date kept", j4.invoiceDate, "2026-11-01");
}
console.log(bad ? "\nFAILED: " + bad : "\nall passed"); process.exit(bad ? 1 : 0);
