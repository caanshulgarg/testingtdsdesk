# Tally stabilisation: web research notes
Researched 2027-01-02 (UTC). Read-only. "Official" means help.tallysolutions.com or tallysolutions.com. Page dates are the "last updated" dates shown on each page.

## 1. Threading and concurrency
- **Tally is single-threaded.** Tally Solutions' own tech blog ("The Battle for the Core", Oct 2025) ran a read operation that held 100% of one logical processor and said "This indicates that the application is single-threaded". https://tallysolutions.com/technology/cpu-sharing-in-multi-instance-environments/ (403 when fetched; quote taken from the search snippet)
- No official page documents request queuing, concurrency limits or timeouts for the HTTP/XML server (checked: pre-requisites page, 22 Aug 2025; XML integration page, 25 Aug 2025; JSON integration page, 20 May 2026).
  - Inference (not in any doc): the same thread handles requests and the UI, so parallel requests queue up or stall. **Send one request at a time.**
- Community evidence from a third-party GitHub guide (puneetkeshav/tally-integration, tally-general-guide.md):
  - send "one voucher per request", one after another, about 50 ms apart
  - a 43-voucher batch created only 7 records
  - "retry Split" errors are transient: back off about 0.5 s, up to about 6 tries
  - Tally "can get GLOBALLY STUCK after a sustained bulk run"
  - https://github.com/puneetkeshav/tally-integration/blob/main/tally-general-guide.md

## 2. Large exports
- tally-database-loader README, the most-used OSS Tally extractor:
  - batchsize 5000 "is found to be stable"
  - "Do not increase this beyond 10000 since as the export might get stuck from tally indefinitely"
  - https://github.com/dhananjay1405/tally-database-loader
- The same README's known issue: after running for days, especially on Windows Server, "Tally fails to return back updated / latest data", and you "may have to restart Tally". It also says don't log off, only disconnect RDP, because Tally is a GUI app.
- Official: a Day Book export can be scoped with the SVFROMDATE/SVTODATE static variables, which makes chunking by period possible. https://help.tallysolutions.com/?p=149540
- Official TDL performance guide (21 Jan 2025): fetch only the needed methods; each extra function call in a repeated line "will trigger an additional server request"; XML from high-volume sites becomes "too bulky".
  - https://help.tallysolutions.com/developer-reference/tallyprime-customisation/how-to-ensure-the-performance-of-tdl-code
- Third party (AssureAI KB, undated): exports slow down past about 15-20k vouchers and are bounded by RAM. https://assureai.zohodesk.in/portal/en/kb/articles/tally-export-takes-a-long-time

## 3. Keeping responses small
- Official: in a TYPE=OBJECT request, FETCHLIST/FETCH names the methods to return. https://help.tallysolutions.com/xml-integration/ and https://help.tallysolutions.com/understanding-tally-xml-tags/
- The Release 7.0 optimisation note says collections now fetch "only the fields required", and advises removing unneeded methods from Fetch.
  - Source: a search snippet of a help.tallysolutions.com page; I could not open it to confirm the exact URL.
- NATIVEMETHOD: no official confirmation found.

## 4. JSON (TallyPrime 7.0+)
- Native JSON and JSONEx are available by default from 7.0.
  - Request headers: tallyrequest, type, id, version=1
  - svExportFormat is mandatory for exports
  - Sources: https://help.tallysolutions.com/tally-prime-integration-using-json-1/ (20 May 2026); https://help.tallysolutions.com/release-notes-tally-prime-developer-7/ (18 Dec 2026)
- The docs say nothing about JSON performance or stability compared with XML.
- Only works on 7.0+, so we would still need the XML path for older installs.
- **This would be a new request type and needs owner OK.**

## 5. Incremental sync (AlterID)
- Official sync FAQ: a voucher's AlterID is regenerated on each alter or re-accept, and Tally uses it to detect changes since the last sync; CreationID does not change. https://help.tallysolutions.com/synchronisation-faq-tally/
- tally-database-loader does incremental sync by polling every N minutes. Its docs don't describe the mechanism. https://raw.githubusercontent.com/dhananjay1405/tally-database-loader/main/docs/incremental-sync.md
- **Filtering by AlterID would need a TDL collection with a filter, likely a new request type. Needs owner OK.**

## 6. Known causes of "Not Responding", disconnects and failures
From the official "Performance – Errors & Resolutions" page (24 Dec 2026), https://help.tallysolutions.com/tallyprime-performance-errors-resolutions/ :
- multiple Gateway Servers enabled
- missing tallyprime.lic (Educational mode)
- many companies loaded at startup
- third-party firewall latency; antivirus exceptions
- data split blocks other users

From the official performance checklist (18 Aug 2026), https://help.tallysolutions.com/checklist-for-troubleshooting-performance-issues-of-tallyprime/ :
- antivirus scanning TMessage.tsf and Transmanager files delays accepting vouchers
- RAM: 8 GB recommended for the server
- data size increases memory use when a company loads

Port 9000 causes (official pre-requisites page plus tallyexperts.co.in, 22 Dec 2026):
- Tally closed or no company loaded
- "TallyPrime acts as" is not Server/Both
- wrong port, port already in use, or two instances on the same port
- firewall
- https://tallyexperts.co.in/tally-xml-port-9000-not-responding/

Modal popup: a modal popup left open in the Tally window stalls imports; recovery is Esc, or restart Tally and reload the company (puneetkeshav guide, community source). Not confirmed in any official doc.

Company loaded and named correctly:
- SVCURRENTCOMPANY must name a company that is currently open
- the official auth-lib docs first fetch the company name from Tally, then reuse it in later requests
- tally-database-loader reports a rare false "company is not loaded" when several companies are open

IPv6: Node 17+ resolves `localhost` to ::1, which gives ECONNREFUSED when the server listens only on IPv4. Use 127.0.0.1. Generic Node issue, not Tally-specific: https://serebrov.github.io/html/2023-07-28-node-econnrefused-localhost.html

Malformed XML: a raw `&` in a name gives "Unknown Request, cannot be processed". https://kiwix.lema.org/stackoverflow.com_en_all_2023-11/questions/55723365/tally-integration-with-xml-and-http-ledger-creation-failure

## 7. Not found (gaps)
None of these turned up in any source:
- official timeout or retry guidance
- a busy-vs-dead signal from Tally
- keep-alive behaviour
- Windows sleep/power guidance
- auto-backup impact
- version-specific hang bug fixes in TallyPrime 2.x-7.x release notes
- ODBC stability trade-offs (only refresh-interval and port-conflict notes)
