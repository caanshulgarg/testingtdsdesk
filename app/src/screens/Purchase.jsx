// next-first-file-room: Purchase (a client's bills: the list, the review table, the bill drawer and the bar at the foot) in
// a file of its own, like the other screens (lazy.js): the app's first file was at its size budget. It is the first
// screen's file fetched once the first page is drawn (screens/index.js puts it first), so the page is drawn at once as
// before; on a slow line, or one that saves data, it comes when Purchase is first opened (the page's shape meanwhile).
// Nothing here is called by the program before it is drawn (no global of its own: the screens are only drawn).
export { default as Invoices } from "./Invoices.jsx";
export { default as BillDetail } from "./Bill.jsx";
export { ReviewTable, ActionBar, Drawer } from "./Review.jsx";
