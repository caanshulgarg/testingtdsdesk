// Small made-up CSVs in the research files' columns, for the seed loader's tests (seed_test.mjs, tests/run_tax_watch.py).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function madeUp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "taxseed-"));
  fs.writeFileSync(path.join(dir, "tds_tcs.csv"),
    "act,section_new,section_old,kind,nature,payee_type,threshold_single_inr,threshold_aggregate_inr,rate_pct,rate_no_pan_pct,conditions,effective_from,effective_to,source_url,source_quality,checked_on\n" +
    "IT Act 1961,,194J,TDS,Fees for technical services,any,50000,,2,20,\"made up, with a comma\",2025-04-01,,https://incometaxindia.gov.in/x,primary,2026-12-20\n" +
    "IT Act 1961,,194C,TDS,Contractor payments,individual,30000,100000,1,20,,2025-04-01,,https://example-blog.test/194c,primary,2026-12-20\n" +
    "IT Act 1961,,194H,TDS,Commission,any,20000,,2,20,,2025-04-01,,https://incometaxindia.gov.in/y,secondary,2026-12-20\n" +
    "IT Act 1961,,194Q,TDS,Purchase of goods,any,,5000000,0.1,5,,,,https://incometaxindia.gov.in/z,primary,2026-12-20\n" +
    "IT Act 1961,,194IA,TDS,Transfer of immovable property (previous rule),any,5000000,,1,20,,,2025-03-31,https://incometaxindia.gov.in/w,primary,2026-12-20\n" +
    "2025,393(1),194T,TDS,Payments to partners,any,20000,,10,20,,2026-04-01,,https://www.indiabudget.gov.in/doc/Finance_Bill.pdf,primary_bill,2026-12-20\n" +
    "2025,392(1),192,TDS,Salary,any,,,average rate (slab),20,,2026-04-01,,https://thc.nic.in/act.pdf,primary,2026-12-20\n");
  fs.writeFileSync(path.join(dir, "gst_rates.csv"),
    "kind,hsn_sac,description,rate_pct,cess_pct,conditions,rcm,effective_from,effective_to,notification,source_url,source_quality,checked_on\n" +
    "goods,2106,Namkeens,12,,,no,2017-07-01,2025-09-21,1/2017-CT(R),https://cbic-gst.gov.in/a.pdf,primary,2026-12-20\n" +
    "goods,2106,Namkeens,5,,,no,2025-09-22,,9/2025-CT(R),https://cbic-gst.gov.in/b.pdf,primary,2026-12-20\n" +
    "goods,8703,Three wheeled vehicles,18,0,,N,2025-09-22,,9/2025-CT(R) Sch II,https://taxinformation.cbic.gov.in/view-pdf/1010436/ENG/Notifications,official,2026-12-23\n" +
    "goods,8703,\"Motor cars, other than those above\",40,0,,N,2025-09-22,,9/2025-CT(R) Sch III,https://taxinformation.cbic.gov.in/view-pdf/1010436/ENG/Notifications,official,2026-12-23\n" +
    "goods,\"0101 21 00, 0101 29\",Live horses,5,0,,N,2025-09-22,,9/2025-CT(R) Sch I,https://taxinformation.cbic.gov.in/view-pdf/1010436/ENG/Notifications,official,2026-12-23\n" +
    "goods,\"0910 [other than 0910 11 10,\",\"Ginger other than fresh ginger 0910 30 10] than fresh turmeric\",5,0,,N,2025-09-22,,9/2025-CT(R),https://taxinformation.cbic.gov.in/view-pdf/1010436/ENG/Notifications,official,2026-12-23\n" +
    "goods,1701 or1702,Sugar,5,0,,N,2025-09-22,,9/2025-CT(R),https://taxinformation.cbic.gov.in/view-pdf/1010436/ENG/Notifications,official,2026-12-23\n" +
    "goods,\"0203, 0204, All goods, fresh or chilled 0207\",,0,0,Exempt (sec 11).,N,2025-09-22,,10/2025-CT(R),https://taxinformation.cbic.gov.in/view-pdf/1010437/ENG/Notifications,official,2026-12-23\n" +
    "goods,Any chapter,Goods in a made-up any-chapter entry,5,0,,N,2025-09-22,,9/2025-CT(R),https://taxinformation.cbic.gov.in/view-pdf/1010436/ENG/Notifications,official,2026-12-23\n");
  fs.writeFileSync(path.join(dir, "gst_rcm.csv"),
    "id,kind,sl_no,hsn_sac,description,supplier,recipient,effective_from,effective_to,notification,source_url,source_quality,checked_on,notes\n" +
    "G-1-2017-07-01,goods,1,0801,\"Cashew nuts, not shelled or peeled\",Agriculturist,Any registered person,2017-07-01,,4/2017-CT(R) S.1,https://taxinformation.cbic.gov.in/view-pdf/1001005/ENG/Notifications,official,2026-12-23,\n" +
    "S-2-2017-07-01,service,2,9967,Goods transport agency services,A goods transport agency,A registered person,2017-07-01,,13/2017-CT(R),https://taxinformation.cbic.gov.in/view-pdf/1001234/ENG/Notifications,official,2026-12-23,made-up note\n");
  fs.writeFileSync(path.join(dir, "income_tax.csv"),
    "item,applies_to,value,effective_from,effective_to,source_url,source_quality,checked_on\n" +
    "Standard deduction,new regime salaried,75000,2024-04-01,,https://incometaxindia.gov.in/sd,primary,2026-12-20\n");
  fs.writeFileSync(path.join(dir, "payroll_dues.csv"),
    "item,applies_to,state,value,effective_from,effective_to,source_url,source_quality,checked_on\n" +
    "Professional tax monthly,salary over 10000,MH,200,2023-04-01,,https://mahagst.gov.in/pt,primary,2026-12-20\n" +
    "Professional tax - salary slabs (half-yearly),Salaried,Tamil Nadu,made-up slabs,2024-04-01,,https://chennaicorporation.gov.in/pt,official,2026-12-20\n" +
    "EPF employer contribution,Covered employees,All India,12% of wages,2026-06-29,,https://egazette.gov.in/x.pdf,official,2026-12-20\n");
  return dir;
}
