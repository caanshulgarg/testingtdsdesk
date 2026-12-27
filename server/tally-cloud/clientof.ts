// sub-users (PLAN §2): the client a signed-in person's request to tally-ingest names, for clientGate: body.client, the
// client of the book it names (month_days, pause and resume read or change by the book alone) and the client of the job
// it names (stage_days, upload_fail, upload_done: the tally_jobs row's own client_id, read with the service role). Every
// client so found must be the same one: clash true (refused), else a request could gate on its own client and reach
// another's book or job. client null: a firm-level request (wake for stock names its client; install_log, resume_all and
// the download code name none), or a book or job not of the firm (refused later as before).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Of = (id: string) => Promise<string | null>;
// deno-lint-ignore no-explicit-any
export async function uploadClient(body: any, bookClient: Of, jobClient: Of = async () => null): Promise<{ client: string | null; clash: boolean }> {
  const id = (k: string) => { const v = String((body && body[k]) || ""); return UUID.test(v) ? v : ""; };
  const book = id("book"), job = id("job");
  const found = [body && body.client ? String(body.client) : null, book ? await bookClient(book) : null, job ? await jobClient(job) : null]
    .filter((c): c is string => !!c);
  if (new Set(found).size > 1) return { client: null, clash: true };
  return { client: found[0] || null, clash: false };
}
