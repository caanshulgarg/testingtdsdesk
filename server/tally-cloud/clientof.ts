// sub-users (PLAN §2): the client a signed-in person's request to tally-ingest names, for clientGate: body.client, else
// the client of the book it names (month_days, pause and resume). null: a firm-level request (wake for stock names its
// client; install_log, resume_all and the download code name none) or a book not of the firm (refused later as before).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// deno-lint-ignore no-explicit-any
export async function uploadClient(body: any, bookClient: (book: string) => Promise<string | null>): Promise<string | null> {
  if (body && body.client) return String(body.client);
  const book = String((body && body.book) || "");
  return UUID.test(book) ? await bookClient(book) : null;
}
