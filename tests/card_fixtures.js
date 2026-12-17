// Made-up credit card statements (no real names, numbers or amounts) in the layouts three issuers typically print, a
// savings statement with a "linked credit card" box (never a card statement), and a card statement as a sheet.
// Used by tests/run_card_read.js (as the placed words pdf.js gives) and tests/run_card_e2e.py (printed to real PDFs:
// `node tests/card_fixtures.js html <name>` writes the page as HTML, each word where the layout puts it).
// Each page: rows of [y from the top, [[x, words], ...]].
const P = (rows) => ({rows});
const LAYOUTS = {
  // HDFC style: labels in a row with their values in the row under them; Dr is unmarked, credits end in "Cr"; reward
  // points in a column of their own; a foreign charge with its currency in the description
  hdfc: [P([
    [40, [[40, "HDFC Bank Credit Card Statement"]]],
    [62, [[40, "Name : SAMPLE TRADERS PVT LTD"], [330, "Card No : 4567 XXXX XXXX 1234"]]],
    [90, [[40, "Statement Date"], [150, "Payment Due Date"], [280, "Total Dues"], [400, "Minimum Amount Due"]]],
    [104, [[40, "15/10/2026"], [150, "04/11/2026"], [280, "14,570.40"], [400, "730.00"]]],
    [126, [[40, "Credit Limit"], [150, "2,00,000.00"], [280, "Available Credit Limit"], [420, "1,85,429.60"]]],
    [142, [[40, "Previous Balance"], [150, "5,000.00"], [280, "Statement Period : 16/09/2026 to 15/10/2026"]]],
    [170, [[40, "Date"], [110, "Transaction Description"], [400, "Reward Points"], [480, "Amount (in Rs.)"]]],
    [186, [[40, "16/09/2026"], [110, "AMAZON PAY INDIA BANGALORE"], [420, "12"], [480, "1,234.56"]]],
    [200, [[40, "18/09/2026"], [110, "NEFT PAYMENT RECEIVED THANK YOU"], [480, "5,000.00 Cr"]]],
    [214, [[40, "20/09/2026"], [110, "AWS SERVICES SEATTLE USD 120.00"], [420, "0"], [480, "10,212.40"]]],
    [228, [[40, "25/09/2026"], [110, "SWIGGY BANGALORE"], [420, "3"], [480, "450.00"]]],
    [242, [[40, "02/10/2026"], [110, "ANNUAL FEE"], [480, "1,000.00"]]],
    [256, [[40, "02/10/2026"], [110, "IGST @18% ON ANNUAL FEE"], [480, "180.00"]]],
    [270, [[40, "05/10/2026"], [110, "REFUND AMAZON PAY INDIA"], [480, "300.00 Cr"]]],
    [284, [[40, "10/10/2026"], [110, "FINANCE CHARGES"], [480, "1,203.44"]]],
    [298, [[40, "12/10/2026"], [110, "LATE PAYMENT FEE"], [480, "500.00"]]],
    [312, [[40, "12/10/2026"], [110, "IGST ON LATE PAYMENT FEE"], [480, "90.00"]]],
    [340, [[40, "Reward Points Summary"], [250, "Opening 1,200"], [380, "Earned 15"]]]])],
  // ICICI style: a serial number before the description, a foreign amount column (Intl.# amount), the period written month
  // first, labels with their values on the same line, credits end in "CR"
  icici: [P([
    [40, [[40, "ICICI Bank Credit Card Statement"]]],
    [62, [[40, "MODEL ENTERPRISES"], [330, "Card Number 5241 81XX XXXX 5678"]]],
    [80, [[40, "Statement period : September 20, 2026 to October 19, 2026"]]],
    [98, [[40, "Total Amount due"], [200, "₹ 24,013.82"]]],
    [112, [[40, "Minimum Amount due"], [200, "₹ 1,210.00"]]],
    [126, [[40, "Payment Due Date"], [200, "08/11/2026"]]],
    [140, [[40, "Credit Limit (Including cash)"], [200, "₹ 3,00,000.00"]]],
    [168, [[40, "Date"], [100, "SerNo."], [170, "Transaction Details"], [380, "Reward Points"], [450, "Intl.# amount"], [530, "Amount (in ₹)"]]],
    [184, [[40, "21/09/2026"], [100, "8123456701"], [170, "UBER INDIA MUMBAI IN"], [390, "4"], [530, "349.00"]]],
    [198, [[40, "23/09/2026"], [100, "8123456702"], [170, "ZOOM.US SAN JOSE US"], [390, "10"], [450, "USD 15.99"], [530, "1,365.22"]]],
    [212, [[40, "01/10/2026"], [100, "8123456703"], [170, "BBPS PAYMENT RECEIVED"], [390, "0"], [530, "10,000.00 CR"]]],
    [226, [[40, "03/10/2026"], [100, "8123456704"], [170, "OFFICE CHAIRS DEMO FURNISH"], [390, "24"], [530, "24,000.00"]]],
    [240, [[40, "05/10/2026"], [100, "8123456705"], [170, "EMI CONVERSION OFFICE CHAIRS"], [390, "0"], [530, "24,000.00 CR"]]],
    [254, [[40, "05/10/2026"], [100, "8123456706"], [170, "EMI PRINCIPAL 1 OF 3"], [390, "0"], [530, "8,000.00"]]],
    [268, [[40, "05/10/2026"], [100, "8123456707"], [170, "EMI INTEREST 1 OF 3"], [390, "0"], [530, "220.00"]]],
    [282, [[40, "05/10/2026"], [100, "8123456708"], [170, "IGST ON EMI INTEREST"], [390, "0"], [530, "39.60"]]],
    [296, [[40, "15/10/2026"], [100, "8123456709"], [170, "SAME CAFE PUNE"], [390, "1"], [530, "120.00"]]],
    [310, [[40, "15/10/2026"], [100, "8123456710"], [170, "SAME CAFE PUNE"], [390, "1"], [530, "120.00"]]]])],
  // SBI Card style: dates as "13 Sep 26", every amount ends in D or C; no previous balance printed
  sbi: [P([
    [40, [[40, "SBI Card"], [330, "Credit Card Statement"]]],
    [56, [[40, "SBI Card Credit Card Statement"]]],
    [76, [[40, "SAMPLE RETAIL LLP"], [330, "Credit Card Number XXXX XXXX XXXX 9012"]]],
    [94, [[40, "Statement Date 12 Oct 2026"], [330, "Payment Due Date 01 Nov 2026"]]],
    [110, [[40, "Total Amount Due ( ₹ ) 4,319.00"], [330, "Minimum Amount Due ( ₹ ) 220.00"]]],
    [126, [[40, "Credit Limit ( ₹ ) 1,50,000.00"]]],
    [154, [[40, "Date"], [120, "Transaction Details"], [480, "Amount ( ₹ )"]]],
    [170, [[40, "13 Sep 26"], [120, "FLIPKART INTERNET BANGALORE"], [480, "2,499.00 D"]]],
    [184, [[40, "15 Sep 26"], [120, "PAYMENT RECEIVED 000PT0123456789"], [480, "4,000.00 C"]]],
    [198, [[40, "20 Sep 26"], [120, "DEMO FUELS PETROL PUMP"], [480, "3,000.00 D"]]],
    [212, [[40, "20 Sep 26"], [120, "FUEL SURCHARGE WAIVER"], [480, "30.00 C"]]],
    [226, [[40, "01 Oct 26"], [120, "CASHBACK CREDIT"], [480, "150.00 C"]]],
    [240, [[40, "05 Oct 26"], [120, "ANNUAL FEE"], [480, "499.00 D"]]],
    [254, [[40, "05 Oct 26"], [120, "IGST DB @ 18.00%"], [480, "89.82 D"]]]])],
  // a savings statement with a box about the linked credit card (its number, total due, due date): a bank statement
  savings: [P([
    [40, [[40, "Demo Bank"], [330, "Statement of Account"]]],
    [58, [[40, "Account Number: 50100123454321"], [330, "IFSC: DEMO0001234"]]],
    [74, [[40, "Statement period: 01/10/2026 to 31/10/2026"]]],
    [92, [[40, "Your linked Credit Card"], [330, "Card No: XXXX XXXX XXXX 4321"]]],
    [106, [[40, "Total Amount Due: 12,000.00"], [330, "Payment Due Date: 05/11/2026"]]],
    [120, [[40, "Minimum Amount Due 600.00"], [330, "Your Credit Card Statement for October is ready"]]],
    [136, [[40, "Opening Balance 1,00,000.00"]]],
    [160, [[40, "Date"], [100, "Narration"], [300, "Chq./Ref.No."], [380, "Withdrawal Amt."], [460, "Deposit Amt."], [530, "Closing Balance"]]],
    [176, [[40, "02/10/2026"], [100, "NEFT CR-ALPHA TRADERS"], [300, "AXISN26092000111"], [460, "25,000.00"], [530, "1,25,000.00"]]],
    [190, [[40, "05/10/2026"], [100, "UPI/609512345678/BETA STORES"], [380, "1,200.00"], [530, "1,23,800.00"]]],
    [204, [[40, "09/10/2026"], [100, "CC PAYMENT ICICI CARD 5678"], [380, "10,000.00"], [530, "1,13,800.00"]]],
    // the payment of the HDFC card ··1234 (its statement as a sheet shows it on 18-Oct: CSV.hdfccsv)
    [218, [[40, "18/10/2026"], [100, "NEFT DR-HDFC CARD 1234 BILLDESK"], [380, "14,570.40"], [530, "99,229.60"]]],
    [232, [[40, "28/10/2026"], [100, "INT CREDIT"], [460, "350.00"], [530, "99,579.60"]]]])]
,
  // a current account statement that pays a card ("CC BILLPAY 4375XXXXXXXX1234") and mentions its due date and total due,
  // its table "Date | Particulars | Chq No | Amount | Dr/Cr | Balance" (review of 17-Dec-2026, H1): never a card statement
  billpay: [P([
    [40, [[40, "Demo Bank"], [330, "Statement of Account"]]],
    [58, [[40, "Account No 60200987657788"], [330, "IFSC: DEMO0005678"]]],
    [74, [[40, "Statement period: 01/10/2026 to 31/10/2026"]]],
    [92, [[40, "Your card bill: Total Amount Due 12,000.00"], [330, "Payment Due Date 05/11/2026"]]],
    [116, [[40, "Date"], [100, "Particulars"], [300, "Chq No"], [380, "Amount"], [450, "Dr/Cr"], [510, "Balance"]]],
    [132, [[40, "02/10/2026"], [100, "CC BILLPAY 4375XXXXXXXX1234"], [380, "12,000.00"], [450, "Dr"], [510, "88,000.00"]]],
    [146, [[40, "05/10/2026"], [100, "NEFT CR SAMPLE CO"], [380, "5,000.00"], [450, "Cr"], [510, "93,000.00"]]],
    [160, [[40, "09/10/2026"], [100, "UPI CAFE"], [380, "120.00"], [450, "Dr"], [510, "92,880.00"]]]])]
,
  // (re-review #2) a savings statement of two pages: page 1 a summary naming the linked card (its number, total due, due
  // date, limit), page 2 the table with 0.00 printed in the empty Withdrawal or Deposit column: a bank statement
  savings2: [P([
    [40, [[40, "Demo Bank"], [330, "Account Summary"]]],
    [58, [[40, "Account Number: 50100123454321"], [330, "IFSC: DEMO0001234"]]],
    [80, [[40, "Your linked Credit Card"], [330, "Card No: XXXX XXXX XXXX 1234"]]],
    [96, [[40, "Total Amount Due 12,000.00"], [330, "Payment Due Date 05/11/2026"]]],
    [112, [[40, "Credit Limit 1,00,000.00"]]]]),
    P([
    [40, [[40, "Date"], [100, "Narration"], [380, "Withdrawal"], [460, "Deposit"], [530, "Balance"]]],
    [56, [[40, "02/10/2026"], [100, "NEFT CR-ALPHA TRADERS"], [380, "0.00"], [460, "25,000.00"], [530, "1,25,000.00"]]],
    [70, [[40, "05/10/2026"], [100, "UPI/609512345678/BETA STORES"], [380, "1,200.00"], [460, "0.00"], [530, "1,23,800.00"]]],
    [84, [[40, "09/10/2026"], [100, "CC BILLPAY XXXX1234"], [380, "12,000.00"], [460, "0.00"], [530, "1,11,800.00"]]],
    [98, [[40, "28/10/2026"], [100, "INT CREDIT"], [380, "0.00"], [460, "350.00"], [530, "1,12,150.00"]]]])]};
// a card statement downloaded as a sheet (CSV): headings, then lines with a Dr/Cr column
const CSV = {
  hdfccsv: ["HDFC Bank Credit Card Statement,,,", "Card No : 4567 XXXX XXXX 1234,,,", "Statement Period : 16/10/2026 to 15/11/2026,,,", "Total Dues,\"3,820.00\",,", "Payment Due Date,05/12/2026,,",
    "Date,Description,Amount,Debit/Credit",
    // overlaps the PDF's period by its last two lines (the same lines, printed again)
    "12/10/2026,LATE PAYMENT FEE,500.00,Dr", "12/10/2026,IGST ON LATE PAYMENT FEE,90.00,Dr",
    "18/10/2026,NEFT PAYMENT RECEIVED THANK YOU,14570.40,Cr", "22/10/2026,DEMO STATIONERS PUNE,2350.00,Dr", "30/10/2026,GOOGLE CLOUD INDIA,1470.00,Dr"].join("\n") + "\n"
};
// a layout as the items pdf.js gives (y up from the foot of an A4 page, 842 points)
function items(name){ return LAYOUTS[name].map(p => ({w: 595, items: [].concat(...p.rows.map(([y, cells]) => cells.map(([x, s]) => ({s, x, y: 842 - y, w: s.length * 4.6, h: 8}))))})); }
// a layout as HTML, each word at its place, for a real PDF (A4, 1 pt = 1 px at 96 dpi * 0.75: written in pt)
function html(name){
  return "<!doctype html><html><head><meta charset='utf-8'><style>@page{size:A4;margin:0}body{margin:0;font:8pt Helvetica,Arial,sans-serif}.p{position:relative;width:595pt;height:842pt;page-break-after:always}.p span{position:absolute;white-space:pre}</style></head><body>" +
    LAYOUTS[name].map(p => "<div class='p'>" + p.rows.map(([y, cells]) => cells.map(([x, s]) => "<span style='left:" + x + "pt;top:" + (y - 8) + "pt'>" + s.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</span>").join("")).join("") + "</div>").join("") + "</body></html>";
}
// the same with no table heading at all (only the 0.00 columns and the balances tell)
LAYOUTS.savings2nohead = [LAYOUTS.savings2[0], P(LAYOUTS.savings2[1].rows.slice(1))];
module.exports = {LAYOUTS, CSV, items, html};
if (require.main === module){
  const [cmd, name] = process.argv.slice(2);
  if (cmd === "html") process.stdout.write(html(name));
  else if (cmd === "csv") process.stdout.write(CSV[name]);
  else console.log(Object.keys(LAYOUTS).concat(Object.keys(CSV)).join(" "));
}
