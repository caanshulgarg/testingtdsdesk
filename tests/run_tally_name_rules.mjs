// node tests/run_tally_name_rules.mjs - the one rule for linking a client to its Tally company (server/_shared/tallyname.js,
// 23-Oct-2026: Salesify was linked by itself to VMS EVENTS, and its own company "SALESIFY MARKETING LLP - (from 1-Apr-25)"
// never matched "Salesify Marketing LLP"). The names are the firm's own from staging.
import { tallyNameKey, sameTallyName, tallyYearKey, tallyLookKey, autoLinkFor, autoLinkOrder, suggestFor, similarClients, clientNameFromTally, nameScore } from "../server/_shared/tallyname.js";
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

// 1. the normaliser: periods, LLP, Pvt Ltd, &, punctuation, case
const same = [
  ["Salesify Marketing LLP", "SALESIFY MARKETING LLP - (from 1-Apr-25)"],
  ["VMS Events Pvt. Ltd.", "VMS EVENTS PRIVATE LIMITED (2024-25)"],
  ["Master Cad Infra Solutions Pvt Ltd", "Master Cad Infra Solutions Private Limited (FY:25-26)"],
  ["Garg Shekhar and Company", "GARG SHEKHAR & COMPANY"],
  ["M/s Leads Insurance Brokers Private Limited", "LEADS INSURANCE BROKERS PVT LTD"],
  ["Alpha Traders L.L.P.", "ALPHA TRADERS LLP (from 1-Apr-2024)"],
  ["Beta (P) Ltd", "BETA PVT LTD - from 1-Apr-25"],
];
same.forEach(([a, b]) => ok(sameTallyName(a, b), "same company: " + JSON.stringify(a) + " = " + JSON.stringify(b) + " (" + tallyNameKey(a) + " | " + tallyNameKey(b) + ")"));
const differ = [["Salesify Marketing LLP", "VMS EVENTS PRIVATE LIMITED (2024-25)"], ["Alpha Traders", "Alpha Traders Two"], ["GB Texcoat", "GB TEXCOAT SOLUTION PRIVATE LIMITED"]];
differ.forEach(([a, b]) => ok(!sameTallyName(a, b), "not the same: " + JSON.stringify(a) + " / " + JSON.stringify(b)));
ok(clientNameFromTally("SALESIFY MARKETING LLP - (from 1-Apr-25)") === "SALESIFY MARKETING LLP", "a client's name from a Tally company: the period taken off");
ok(clientNameFromTally("Master Cad Infra Solutions Private Limited (FY:25-26)") === "Master Cad Infra Solutions Private Limited", "(FY:25-26) taken off");

// 2. automatic links: only the certain ones
const S1 = { id: "cmvkrssmhbi53l", name: "Salesify Marketing LLP", gstin: "", tallyName: "VMS EVENTS PRIVATE LIMITED (2024-25)" };
const S2 = { id: "cmvkrtpqqr6z9j", name: "Salesify Marketing LLP", gstin: "06AEVFS5010H1ZV", tallyName: "Salesify Marketing LLP" };
const GS = { id: "cmupe4m7upncpy", name: "Garg Shekhar & Company", gstin: "09AANFG3202D1ZR" };
const VMS = { name: "VMS EVENTS PRIVATE LIMITED (2024-25)", gstin: "" }, SAL = { name: "SALESIFY MARKETING LLP - (from 1-Apr-25)", gstin: "" };
ok(autoLinkFor(VMS, [S1, GS], []) === null, "a client whose Tally name (only) is VMS EVENTS is never linked to it by itself (the 23-Oct link)");
ok(autoLinkFor(SAL, [S1, S2, GS], []) === null, "two clients named Salesify Marketing LLP: nothing linked by itself, a person chooses");
const one = autoLinkFor(SAL, [S2, GS], []);
ok(one && one.client.id === S2.id && one.why === "name", "one client named Salesify Marketing LLP: linked by the normalised name (" + JSON.stringify(one) + ")");
ok(autoLinkFor(SAL, [S2, GS], new Set([S2.id])) === null, "not when that client is linked to another company already");
ok(autoLinkFor({ name: "SALESIFY MARKETING LLP - (from 1-Apr-25)", gstin: "09AANFG3202D1ZR" }, [S2, GS], []).client.id === GS.id, "the GSTIN wins over the name (same GSTIN as Garg Shekhar)");
const g = autoLinkFor({ name: "GSC NEW BOOKS 2026", gstin: "09AANFG3202D1ZR" }, [S2, GS], []);
ok(g && g.client.id === GS.id && g.why === "gstin", "same GSTIN, another name: linked (gstin)");
ok(autoLinkFor({ name: "SALESIFY MARKETING LLP", gstin: "09AAAAA0000A1Z5" }, [S2], []) === null, "same name but another PAN's GSTIN: not linked");
ok(autoLinkFor({ name: "GARG SHEKHAR & COMPANY", gstin: "" }, [Object.assign({}, GS, { deleted: true })], []) === null, "a removed client is never linked");

// 3. suggestions: the likely ones on top, others kept; linked to another client: left out
const seen = [
  { company: "VMS EVENTS PRIVATE LIMITED (2024-25)", gstin: "", client: S1.id },
  { company: "SALESIFY MARKETING LLP - (from 1-Apr-25)", gstin: "", client: "" },
  { company: "ABC LTD", gstin: "", client: "" },
  { company: "GARG SHEKHAR & COMPANY", gstin: "09AANFG3202D1ZR", client: GS.id },
];
const sg = suggestFor(S2, seen);
ok(sg.map((x) => x.company).join("|") === "SALESIFY MARKETING LLP - (from 1-Apr-25)|ABC LTD" && sg[0].why === "name", "Salesify (the 2nd): its company on top, ABC LTD after, the linked ones left out (" + sg.map((x) => x.company + ":" + x.why).join(", ") + ")");
const s1 = suggestFor(S1, seen);
ok(s1[0].company === "VMS EVENTS PRIVATE LIMITED (2024-25)" || s1[0].company === "SALESIFY MARKETING LLP - (from 1-Apr-25)", "Salesify (the 1st): its own link kept in the list");
ok(s1.findIndex((x) => x.company.startsWith("SALESIFY")) < s1.findIndex((x) => x.company === "ABC LTD"), "Salesify's company above ABC LTD for the 1st Salesify too");

// 4. duplicates
const d = similarClients("salesify marketing llp.", "", [S2, GS]);
ok(d.length === 1 && d[0].client.id === S2.id && d[0].why === "same", "a new client 'salesify marketing llp.' is the same as Salesify Marketing LLP");
ok(similarClients("Zeta Ltd", "06AEVFS5010H1ZV", [S2, GS])[0].why === "gstin", "the same GSTIN is a duplicate whatever the name");
ok(similarClients("Salesify Marketing", "", [S2])[0].why === "like", "a name much alike is said too");
ok(similarClients("Gamma Industries", "", [S2, GS]).length === 0, "another name: no warning");
// 5. years of one business (24-Oct-2026, next-tally-one-page): a bare year at the end is one more period; the automatic
// rule (tallyNameKey, autoLinkFor) is unchanged
ok(tallyYearKey("Salesify Marketing LLP 2026-27") === tallyYearKey("SALESIFY MARKETING LLP - (from 1-Apr-25)"), "a new year 'Salesify Marketing LLP 2026-27' is the same business as '- (from 1-Apr-25)'");
ok(tallyYearKey("VMS EVENTS PRIVATE LIMITED (2024-25)") === tallyYearKey("VMS Events Pvt Ltd FY 2025-26"), "'FY 2025-26' too");
ok(tallyYearKey("Company 21") !== tallyYearKey("Company") && tallyYearKey("Alpha 123 Traders") === "alpha 123 traders", "a number that is not a year stays");
ok(!sameTallyName("Salesify Marketing LLP 2026-27", "Salesify Marketing LLP"), "tallyNameKey unchanged: FinCom does not link a bare-year company by itself");
// 6. a split company's date (31-Oct-2026; the owner: "this is different tally and splitted.. I need to connect to April 2018
// tally only.. I should have option to choose"): taken off to compare and suggest, never to link by itself
const POST = { id: "c-kestrel", name: "Kestrel Advisory Private Limited", gstin: "" };
[["Kestrel Advisory Private Limited 01 Apr 2018"], ["Kestrel Advisory Private Limited (from 1-Apr-2018)"], ["Kestrel Advisory Private Limited 2024-25"],
 ["Kestrel Advisory Private Limited (2024-25)"], ["Kestrel Advisory Private Limited from 01-04-2018"], ["Kestrel Advisory Private Limited - 1st April 2018"]].forEach(([n]) =>
  ok(clientNameFromTally(n) === "Kestrel Advisory Private Limited", "the split's date off: " + JSON.stringify(n) + " -> " + JSON.stringify(clientNameFromTally(n))));
["Studio 2020 Pvt Ltd", "Hotel 24-7 Services", "Garg Shekhar & Company", "Route 66 Traders"].forEach((n) => ok(clientNameFromTally(n) === n, "a name with a number kept whole: " + JSON.stringify(n)));
const sp = similarClients(clientNameFromTally("Kestrel Advisory Private Limited 01 Apr 2018"), "", [POST, GS]);
ok(sp.length === 1 && sp[0].client.id === POST.id && sp[0].why === "same", "the client of that name is found for the split company (" + JSON.stringify(sp.map((x) => x.why)) + ")");
ok(autoLinkFor({ name: "Kestrel Advisory Private Limited 01 Apr 2018", gstin: "" }, [POST], []) === null, "a split company is never linked by itself (a person chooses which split)");
ok(!sameTallyName("Kestrel Advisory Private Limited 01 Apr 2018", "Kestrel Advisory Private Limited"), "the splits stay different companies to tallyNameKey");
// 7. next-link-choose (11-Nov-2026; a client linked by itself to an empty copy of its company while the real one was open
// too): companies that look alike (case, punctuation, a bracketed word such as "(Depot)", a year) share tallyLookKey, and
// autoLinkFor links nothing by itself when another of the firm's Tally companies looks alike or has the same GSTIN
ok(tallyLookKey("Orion Traders Pvt Ltd") === tallyLookKey("ORION TRADERS PVT. LTD. (Depot)") && tallyLookKey("orion traders private limited 2025-26") === tallyLookKey("Orion Traders Pvt Ltd"),
  "look alike: case, punctuation, (Depot), a year (" + tallyLookKey("ORION TRADERS PVT. LTD. (Depot)") + ")");
ok(tallyLookKey("Orion Traders") !== tallyLookKey("Orion Exports") && tallyLookKey("") === "", "other names do not look alike");
const OR = { id: "c-orion", name: "Orion Traders Pvt Ltd", gstin: "07AAACO1234A1Z5" };
ok(autoLinkFor({ name: "ORION TRADERS PVT LTD", gstin: "" }, [OR], [], []).client.id === OR.id, "no other company: linked by its name as before");
ok(autoLinkFor({ name: "ORION TRADERS PVT LTD", gstin: "" }, [OR], [], [{ company: "Orion Traders Pvt Ltd (Depot)", gstin: "", client: "" }]) === null, "another company looks alike (Depot): nothing linked by itself");
ok(autoLinkFor({ name: "ORION TRADERS PVT LTD", gstin: "" }, [OR], [], [{ name: "orion traders pvt. ltd.", gstin: "" }]) === null, "another company of the same name but for case and dots: nothing linked by itself");
ok(autoLinkFor({ name: "OT BOOKS", gstin: "07AAACO1234A1Z5" }, [OR], [], [{ company: "OT BOOKS COPY", gstin: "07AAACO1234A1Z5" }]) === null, "another company with the same GSTIN: nothing linked by itself");
ok(autoLinkFor({ name: "ORION TRADERS PVT LTD", gstin: "" }, [OR], [], [{ company: "Orion Traders Pvt Ltd (Depot)", client: "c-other" }]).client.id === OR.id, "a look-alike linked to another client is not a candidate");
ok(autoLinkFor({ name: "ORION TRADERS PVT LTD", gstin: "" }, [OR], [], [{ company: "ORION TRADERS PVT LTD" }, { company: "Vega Exports" }]).client.id === OR.id, "the company itself and other names are not candidates");
// review: "(P) Ltd" is Pvt Ltd; a look-alike with another GSTIN is another business, not a second candidate
ok(tallyLookKey("Rhea Mills (P) Ltd") === tallyLookKey("RHEA MILLS PVT LTD"), "(P) Ltd and Pvt Ltd look alike (" + tallyLookKey("Rhea Mills (P) Ltd") + ")");
const RH = { id: "c-rhea", name: "Rhea Traders", gstin: "07AAACR1111A1Z5" };
ok((autoLinkFor({ name: "RHEA TRADERS", gstin: "07AAACR1111A1Z5" }, [RH], [], [{ company: "Rhea Traders (Depot)", gstin: "07AAACR2222B1Z5" }]) || {}).client === RH,
  "the same GSTIN as the client: a look-alike with ANOTHER GSTIN does not block it");
ok(autoLinkFor({ name: "RHEA TRADERS", gstin: "07AAACR1111A1Z5" }, [RH], [], [{ company: "Rhea Traders (Depot)", gstin: "" }]) === null, "a look-alike whose GSTIN is not known still blocks it");

// 8. the PAN step (22-Dec-2026, Tally connect; review of tally-connect-w1): after the name; one unlinked client with the PAN
// AND a name alike the company's AND no other unlinked client alike; else a person
const PA = { id: "c-pan-a", name: "Lyra Foods Pvt Ltd", gstin: "09AAACL5555K1Z2" };
const br = autoLinkFor({ name: "Lyra Foods Pvt Ltd (Delhi)", gstin: "07AAACL5555K1Z4" }, [PA, GS], []);
ok(br && br.client.id === PA.id && br.why === "pan", "another state's branch of the client (same PAN, alike name): linked (pan) (" + JSON.stringify(br && br.why) + ")");
const PC = { id: "c-pan-c", name: "Nova Traders", gstin: "", pan: "aaacn7777q" };
const pc = autoLinkFor({ name: "NOVA TRADERS (Books)", gstin: "09AAACN7777Q1Z8" }, [PC, GS], []);
ok(pc && pc.client.id === PC.id && pc.why === "pan", "a client given only its PAN, alike name: linked (pan)");
const RK = { id: "c-ramesh", name: "Ramesh Kumar", gstin: "", pan: "ABCPK1234D" }, KE = { id: "c-kumar", name: "Kumar Exports", gstin: "" };
const rk = autoLinkFor({ name: "Kumar Exports", gstin: "09ABCPK1234D1Z5" }, [RK, KE, GS], []);
ok(rk && rk.client.id === KE.id && rk.why === "name", "Ramesh Kumar's PAN on Kumar Exports, a client of that name too: the name wins, never Ramesh (" + JSON.stringify(rk && rk.client.id) + ")");
ok(autoLinkFor({ name: "Kumar Exports", gstin: "09ABCPK1234D1Z5" }, [RK, GS], []) === null, "the proprietor's PAN on a business of another name: a person chooses");
ok(autoLinkFor({ name: "Lyra Foods Pvt Ltd (Delhi)", gstin: "07AAACL5555K1Z4" }, [PA, { id: "c-x", name: "Other", gstin: "", pan: "AAACL5555K" }, GS], []) === null, "two unlinked clients with the PAN: a person");
ok(autoLinkFor({ name: "Lyra Foods Pvt Ltd (Delhi)", gstin: "07AAACL5555K1Z4" }, [PA, { id: "c-y", name: "Lyra Foods (Delhi)", gstin: "" }, GS], []) === null, "another unlinked client alike by name (GSTIN unknown): a person");
ok(autoLinkFor({ name: "Lyra Foods Pvt Ltd (Delhi)", gstin: "07AAACL5555K1Z4" }, [PA, GS], new Set([PA.id])) === null, "the PAN's client linked to another company already: a person");
ok(autoLinkFor({ name: "Lyra Foods Pvt Ltd (Delhi)", gstin: "07AAACL5555K1Z4" }, [PA, GS], [], [{ company: "Lyra Foods Pvt Ltd (Delhi) Copy", gstin: "07AAACL5555K1Z4" }]) === null, "another company with the same GSTIN: a person");
ok(autoLinkFor({ name: "Lyra Foods Pvt Ltd", gstin: "07AAACZ9999K1Z4" }, [PA], []) === null, "the client's name but another PAN's GSTIN: never");
ok(autoLinkFor({ name: "Lyra Foods Pvt Ltd (Delhi)", gstin: "07AAACL5555K1Z4" }, [Object.assign({}, PA, { deleted: true })], []) === null, "a removed client's PAN: never");

// 9. (review 2) the client's own company and a branch of the same PAN in one report, in either order: the client's own
// (its GSTIN) is linked, the branch is left for a person
const ABC = { id: "c-abc", name: "ABC Traders", gstin: "07AAAPA1234A1Z5" };
const own = { name: "ABC Traders", gstin: "07AAAPA1234A1Z5" }, mum = { name: "ABC Traders (Mumbai)", gstin: "27AAAPA1234A1Z1" };
const run = (report) => { const taken = new Set(), got = {}, others = report.map((c) => ({ company: c.name, gstin: c.gstin, client: "" }));
  for (const c of autoLinkOrder(report, [ABC, GS], taken)) { const m = autoLinkFor(c, [ABC, GS], taken, others); got[c.name] = m ? m.client.id : null; if (m) taken.add(m.client.id); }
  return got; };
for (const [w, rep] of [["Mumbai first", [mum, own]], ["own first", [own, mum]]]) {
  const g = run(rep); ok(g["ABC Traders"] === ABC.id && g["ABC Traders (Mumbai)"] === null, "ABC Traders and its Mumbai branch, " + w + ": the client's own linked, Mumbai left (" + JSON.stringify(g) + ")");
}
ok(autoLinkOrder([mum, { name: "Zeta", gstin: "" }, own], [ABC, GS], new Set()).map((c) => c.name).join("|") === "ABC Traders|ABC Traders (Mumbai)|Zeta", "the report in order: by GSTIN first, then the rest as it came");
ok(autoLinkFor(mum, [ABC, GS], [], [{ company: "ABC Traders", gstin: "07AAAPA1234A1Z5", client: "" }]) === null, "the PAN step alone: another company has the client's own GSTIN: a person");
ok(autoLinkFor(mum, [Object.assign({}, ABC, { gstin: "", pan: "AAAPA1234A" })], [], [{ company: "ABC Traders Pune", gstin: "27AAAPA1234A2Z0", client: "" }]) === null, "another unlinked company of the same PAN: a person");
ok(autoLinkFor(mum, [ABC, GS], [], [{ company: "ABC Traders", gstin: "07AAAPA1234A1Z5", client: "c-other" }]) === null, "the client's own GSTIN on a company of another client: still a person");

// 7. two clients whose names start with the same initials (staging, 31-Dec-2026: a client "<XY> Space" was offered
// "<XY> DESIGNS PRIVATE LIMITED", another client's books, as a similar name, level with its own company "<XY> SPACES"):
// a shared word of one or two letters alone is not a likeness; a plural "s" is not another word. Made-up names.
const QS = { id: "c-qs", name: "QX Space", gstin: "" }, QD = { id: "c-qd", name: "QX Designs Private Limited", gstin: "" };
const qcos = [{ company: "QX DESIGNS PRIVATE LIMITED - (from 1-Apr-2021)", gstin: "", client: "" }, { company: "QX SPACES", gstin: "", client: "" },
  { company: "QX DESIGNS PRIVATE LIMITED - (from 1-Apr-25)", gstin: "", client: "" }, { company: "QX SOLUTIONS INDIA PRIVATE LIMITED", gstin: "", client: "" }];
const likely = (co) => suggestFor(co, qcos).filter((x) => x.score > 0).map((x) => x.company);
ok(likely(QS).join("|") === "QX SPACES", "QX Space: only its own company is likely (" + suggestFor(QS, qcos).map((x) => x.company + ":" + x.score).join(", ") + ")");
ok(likely(QD).length === 2 && likely(QD).every((c) => c.startsWith("QX DESIGNS")), "QX Designs: only its own two companies are likely (" + likely(QD).join(", ") + ")");
ok(nameScore("QX Space", "QX DESIGNS PRIVATE LIMITED") === 0 && nameScore("JK Tyres", "JK Cement") === 0, "initials alone: no likeness");
ok(nameScore("QX Space", "QX SPACES") === 1 && nameScore("AB Traders", "AB Traders Pvt Ltd") === 1, "a plural, or Pvt Ltd: the same words");
ok(nameScore("QX", "QX Pvt Ltd") === 1 && nameScore("JK & Co", "JK") === 1 && nameScore("7Q", "7Q Private Limited") === 1, "a name of short words only, and the same plus Pvt Ltd / Co: still the same (" + [nameScore("QX", "QX Pvt Ltd"), nameScore("JK & Co", "JK"), nameScore("7Q", "7Q Private Limited")] + ")");
ok(similarClients("QX Spaces India", "", [QS, QD]).every((d) => d.client.id !== QD.id), "a new 'QX Spaces India' is never said to be like QX Designs");
console.log(fails ? "\n" + fails + " failed" : "\nall passed");
process.exit(fails ? 1 : 0);
