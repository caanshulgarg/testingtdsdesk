// The page's main part (#app): the sign-in page, or the banners and the screen of the moment, the bill drawer, the bar
// at the foot and the column filter box. Was the drawing half of render() (renderNow, src/js/01), which put these in the
// page as HTML, with a placeholder for each React screen; render() now only does its other work (what the screen needs
// loaded, the ledger list's box, the tables' funnels) and React draws the page.
//
// Which screen: S.view (home or company), S.tab (a client's part), S.step (collecting), S.homeTab (home's page).
import { Suspense, lazy } from "react";
import Guard from "./Guard.jsx";
import Legacy from "./parts/Legacy.jsx";
import SignIn from "./screens/SignIn.jsx";
import SCREENS from "./screens/index.js";
import PageSkeleton from "./parts/PageSkeleton.jsx";
import OpenLoader, { openingAfterSignIn } from "./parts/OpenLoader.jsx";
import { StatusTabs, uploadKind } from "./TopBar.jsx";
import { UploadLine } from "./parts/StateBar.jsx";
// the register panel: with the registers' engine, only when a register is read
const SheetPanel = lazy(() => import("./parts/SheetPanel.jsx"));
// console phase 1b: the firm paused, or the open company switched off, by FinCom's console (src/js/99 FirmGate)
const GateBanner = lazy(() => import("./parts/GateBanner.jsx"));
// next-assistant (phase 1 design): Daily Check, what last night's checks left, in a file of its own
const DailyCheck = lazy(() => import("./screens/daily/DailyCheck.jsx"));
// next-tax-page: Tax law (#/tax-law), what the tax watcher read on the government sites, in a file of its own
const TaxLaw = lazy(() => import("./screens/taxlaw/TaxLaw.jsx"));
// the new look's pages (newlook/flag.js): Bank with its Statements tab, the one Tally page, the row of a menu item's pages
import { newLook } from "./newlook/flag.js";
import { subSweep, NoAccess } from "./subusers/gate.js";
const NLBank = lazy(() => import("./newlook/Bank.jsx"));
// Purchase › Bills · Purchase register · GSTR-2B · Reconciliation · Final ITC · Credit cards (the owner, 17/18-Dec-2026): the row of Purchase's pages, and Credit cards, the bank
// statements' page for the client's credit cards (S.cardTab; parts/cards/*.jsx)
// (the row in the first file: fetched apart, it came after the page and moved it down)
import PurchaseTabs from "./parts/cards/PurchaseTabs.jsx";
const CardsPage = lazy(() => import("./parts/cards/Card.jsx"));
const NLTally = lazy(() => import("./newlook/Tally.jsx"));
const LinkPage = lazy(() => import("./parts/AutoLink.jsx"));   // next-autolink: #/link, a new firm's first company (board 2)
const HealthPage = lazy(() => import("./parts/Health.jsx"));   // next-health: #/c/<client>/health, the client's health check (board 3)
const NLDue = lazy(() => import("./newlook/Due.jsx"));
const NLTabs = lazy(() => import("./newlook/Shell.jsx").then((m) => ({ default: m.NLTabs })));
const PausedPage = lazy(() => import("./parts/GateBanner.jsx").then((m) => ({ default: m.PausedPage })));

const { Working, Books, Txn, Dash, DocqPanel, PostStep, DoneStep, ClientSetup, Collect, Sales, VendorRecon, ReviewTable, Invoices, Bank, Parties, Export,
  Help, Today, Compliance, InboxAll, TallyHome, FirmSettings, Clients, Drawer, BankBar, SalesBar, ActionBar, Integrations, Meetings } = SCREENS;

// something wrong with reading bills on this computer
function ClientInbox() {
  const has = Cloud.on() && docqFor(S.coId).length;
  // clean-up batch 3: empty, one sentence and one next step; the Inbox for all clients is Today's "To read", one click away
  return has ? <DocqPanel cid={S.coId || ""} /> : <p className="note" data-inbox-empty="">Nothing is waiting for this client. <button className="linkbtn" onClick={() => goSettings("account")}>How to send documents in</button></p>;
}

function Screen() {
  const co = CO(), open = S.view === "company" && co && !S.loadingCo;
  if (open && S.tab === "books") return <Books />;
  if (open && S.tab === "txn") return <Txn />;
  if (open && S.tab === "dash") return <Dash />;
  if (open && S.tab === "health") return <HealthPage />;
  if (open && S.tab === "clientInbox") return <ClientInbox />;
  if (open && S.tab === "export") return <PostStep />;
  // upload-pages: Purchase → In Tally is Post to Tally's list of what is in Tally (the count on the state bar is its rows)
  if (open && S.tab === "done") return docType() === "bills" ? <PostStep /> : <DoneStep />;
  if (open && isSetupTab(S.tab)) return <ClientSetup />;
  if (open && S.step === "collect") return docType() === "sales" ? <Sales /> : <Collect />;
  if (S.view === "company" && co) {
    // stability batch 1: one wait, in the page's shape (the same as the frame before the program loads), not a "Loading…" note
    if (S.loadingCo) return <PageSkeleton what={co.name + "’s work"} />;
    // the vendor reconciliation's old place: Reconciliations → Vendors now (src/js/42 vrOpen)
    if (S.tab === "invoices") return S.reviewTable && S.filter === "draft" ? <ReviewTable /> : <Invoices />;
    if (S.tab === "bank") return S.cardTab ? <CardsPage /> : newLook() ? <NLBank /> : <Bank />;
    if (S.tab === "sales") return <Sales />;
    if (S.tab === "deductees") return <Parties />;
    return <Export />;
  }
  const t = S.homeTab;
  return t === "help" ? <Help /> : t === "today" ? <Today /> : t === "compliance" ? (newLook() ? <NLDue /> : <Compliance />) : t === "inbox" ? <InboxAll /> : t === "tally" ? (newLook() ? <NLTally /> : <TallyHome />) : t === "integrations" ? <Integrations /> : t === "meetings" ? <Meetings /> : t === "daily" ? <DailyCheck /> : t === "tax-law" ? <TaxLaw /> : t === "link" ? <LinkPage force /> : t === "rules" ? <FirmSettings /> : t === "noaccess" && S.noAccess ? <NoAccess /> : <Clients />;
}

// the new look's bank: the bar is the lines' own (not under Statements, Rules or Reconciliation; an Undo waits in b.undo
// for the return to the lines: next-fix-nl-suggest third review)
const nlBankOff = () => S.nlBankTab === "stmts" || S.nlBankTab === "recon" || (typeof bankTab === "function" && bankTab() === "rules");
// the bar at the foot of a client's bank, sales or bills
function Bar() {
  if (S.view !== "company") return null;
  if (S.tab === "bank") return B() && !B().loading && curStmt() && !(newLook() && !S.cardTab && nlBankOff()) ? <BankBar /> : null;
  if (S.tab === "sales") return salesBarOn() ? <SalesBar /> : null;
  return S.tab === "invoices" ? <ActionBar /> : null;
}

export default function Main({ v }) {
  if (!S.firm) return null;   // the frame index.html drew stays until then (App.jsx)
  if (signInNeeded()) return <Guard name="the sign-in page" v={v}><SignIn /></Guard>;
  // just signed in: FinCom opening until the firm's first sync is done (one wait, not an empty list filling in)
  if (openingAfterSignIn()) return <OpenLoader />;
  // billing paused the firm: its work is hidden; Plan and credit and Help still open (src/js/99 FirmGate.blocked)
  if (FirmGate.blocked() && !FirmGate.openWhileBlocked()) return <Suspense fallback={null}><PausedPage /></Suspense>;
  const company = S.view === "company" && CO();
  subSweep();
  return <>
    {/* round 3 (05-Oct-2026): no warnings on the pages; the credit, the storage, the self-test and Tally's alerts are in
        the bell in the top bar (parts/Bell.jsx, AlertHub in src/js/63-alerts.js) */}
    {/* a client's status tabs, the first thing on the page (were a second row of the header: stability batch 1) */}
    {/* tds-layout (14-Oct-2026; the owner: "why is there Overview, Bills, GST, MIS and Settings in TDS?"): no row of the
        client's pages here any more (the sidebar lists them); its Tally chip is on the title line (TopBar.jsx ClientHeader) */}
    {FirmGate.why() && <Suspense fallback={null}><GateBanner /></Suspense>}
    {company && newLook() && <Guard name="the pages of this item" v={v} quiet><Suspense fallback={null}><NLTabs /></Suspense></Guard>}
    {company && (uploadKind() === "bills" || (S.tab === "bank" && S.cardTab) || (S.tab === "books" && /^purch-/.test(booksTab()))) && <Guard name="Purchase's pages" v={v} quiet><PurchaseTabs /></Guard>}
    {company && <Guard name="the status tabs" v={v} quiet><StatusTabs /></Guard>}
    {company && <Guard name="the upload line" v={v} quiet><UploadLine /></Guard>}
    {company && <Guard name="the reading cards" v={v} quiet><Working /></Guard>}
    {/* a screen whose file is still coming (screens/lazy.js) shows the page's shape meanwhile */}
    <Guard name="this screen" v={v} key={S.view + ":" + (company ? S.tab : S.homeTab)}><Suspense fallback={<PageSkeleton what="the page" />}><Screen /></Suspense></Guard>
    {drawerEntry() && <Guard name="the bill drawer" v={v}><Suspense fallback={null}><Drawer /></Suspense></Guard>}
    {company && S.sheetImp && <Guard name="the register panel" v={v}><Suspense fallback={null}><SheetPanel /></Suspense></Guard>}
    <Guard name="the bar" v={v} quiet><Suspense fallback={null}><Bar /></Suspense></Guard>
    <Legacy html={colPopHtml()} />
  </>;
}
