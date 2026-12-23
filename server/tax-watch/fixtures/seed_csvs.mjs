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
    "IT Act 1961,,194Q,TDS,Purchase of goods,any,,5000000,0.1,5,,,,https://incometaxindia.gov.in/z,primary,2026-12-20\n");
  fs.writeFileSync(path.join(dir, "gst_rates.csv"),
    "kind,hsn_sac,description,rate_pct,cess_pct,conditions,rcm,effective_from,effective_to,notification,source_url,source_quality,checked_on\n" +
    "goods,2106,Namkeens,12,,,no,2017-07-01,2025-09-21,1/2017-CT(R),https://cbic-gst.gov.in/a.pdf,primary,2026-12-20\n" +
    "goods,2106,Namkeens,5,,,no,2025-09-22,,9/2025-CT(R),https://cbic-gst.gov.in/b.pdf,primary,2026-12-20\n");
  fs.writeFileSync(path.join(dir, "income_tax.csv"),
    "item,applies_to,value,effective_from,effective_to,source_url,source_quality,checked_on\n" +
    "Standard deduction,new regime salaried,75000,2024-04-01,,https://incometaxindia.gov.in/sd,primary,2026-12-20\n");
  fs.writeFileSync(path.join(dir, "payroll_dues.csv"),
    "item,applies_to,value,effective_from,effective_to,source_url,source_quality,checked_on,state\n" +
    "Professional tax monthly,salary over 10000,200,2023-04-01,,https://mahagst.gov.in/pt,primary,2026-12-20,MH\n");
  return dir;
}
