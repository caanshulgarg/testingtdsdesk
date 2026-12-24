// The console's switches, checked at the door of every function that writes a firm's data with the service role on a
// person's request (console phase 1b, 27-Oct-2026; migration 118). The database refuses a paused firm's writes through
// can_write() and its posting to Tally through console_post_guard, but a function using the service role skips both, so
// each one asks here first:
//   firms.status      'active' | 'suspended' | 'closed'  (suspended or closed: the firm is read-only)
//   clients.status    'active' | 'deactivated'           (a switched-off company: no uploads, no posting)
//   subscriptions.status (billing, migration 119)        read_only, paused or cancelled: the firm is read-only too
//                                                        (integ-console); past_due and trial do not block anything
// Answer: null (go ahead) or {status: 403, reason, error} in plain words, the same words the app shows.
// Before migration 118 runs the columns are missing: the read fails and the answer is null (as before). Any other failure
// to read is also null, logged: the database's own guards still hold for everything that goes through can_write().
const BILLING_BLOCKS = new Set([
  "read_only",
  "paused",
  "cancelled"
]);
export const pausedWords = (reason)=>"Your firm's FinCom account is paused" + (reason ? ": " + String(reason).slice(0, 300) : "") + ". You can still view your work. Contact FinCom.";
export const billingWords = (stage)=>stage === "paused" ? "Your firm's FinCom account is paused: the monthly fee is unpaid. Add credit or enter a coupon in Settings › Plan and credit to open it again." : stage === "cancelled" ? "Your firm's FinCom subscription is cancelled, so FinCom is read-only. Contact FinCom, or enter a coupon in Settings › Plan and credit." : "Your firm's FinCom account is read-only: the monthly fee could not be taken. Add credit or enter a coupon in Settings › Plan and credit.";
export const companyOffWords = (name, reason)=>(name ? String(name).slice(0, 120) : "This company") + " is switched off by FinCom" + (reason ? ": " + String(reason).slice(0, 300) : "") + ". You can still view its work; uploads and posting to Tally are off.";
// a PostgREST reader: rest(path, token) gives the rows (and throws on an error answer), as the functions' own helpers do
export const viaRest = (rest, token)=>async (t, cols, eq)=>{
    const f = Object.entries(eq).map(([k, v])=>"&" + k + "=eq." + encodeURIComponent(v)).join("");
    const rows = await rest("/rest/v1/" + t + "?select=" + cols + f + "&limit=1", token);
    return Array.isArray(rows) ? rows[0] || null : null;
  };
// a supabase-js client (the service role's)
// deno-lint-ignore no-explicit-any
export const viaClient = (db)=>async (t, cols, eq)=>{
    let q = db.from(t).select(cols);
    for (const [k, v] of Object.entries(eq))q = q.eq(k, v);
    const { data, error } = await q.maybeSingle();
    if (error) throw new Error(error.message || String(error));
    return data || null;
  };
export async function firmGate(read, firm, client) {
  if (!firm) return null;
  const quiet = (e)=>{
    const m = String(e?.message || e);
    if (!/status|does not exist|42703|PGRST204|schema cache/i.test(m)) console.error("firmGate: could not read the firm's status", m.slice(0, 200));
    return null;
  };
  // both at once (one round trip, not two: the functions count their waves before the AI); each failure on its own
  const [f, c, s] = await Promise.all([
    read("firms", "status,status_reason", {
      id: firm
    }).catch(quiet),
    client ? read("clients", "name,status,status_reason", {
      firm_id: firm,
      id: String(client)
    }).catch(quiet) : Promise.resolve(null),
    read("subscriptions", "status", {
      firm_id: firm
    }).catch(quiet)
  ]);
  if (f && f.status && f.status !== "active") return {
    status: 403,
    reason: "firm_paused",
    error: pausedWords(f.status_reason)
  };
  if (s && typeof s.status === "string" && BILLING_BLOCKS.has(s.status)) {
    return {
      status: 403,
      reason: "billing_" + s.status,
      error: billingWords(s.status)
    };
  }
  if (c && c.status && c.status !== "active") return {
    status: 403,
    reason: "company_off",
    error: companyOffWords(c.name, c.status_reason)
  };
  return null;
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbImZpbGU6Ly8vdG1wL3d0LXRheHVzZTIvc2VydmVyL19zaGFyZWQvZmlybWdhdGUudHMiXSwic291cmNlc0NvbnRlbnQiOlsiLy8gVGhlIGNvbnNvbGUncyBzd2l0Y2hlcywgY2hlY2tlZCBhdCB0aGUgZG9vciBvZiBldmVyeSBmdW5jdGlvbiB0aGF0IHdyaXRlcyBhIGZpcm0ncyBkYXRhIHdpdGggdGhlIHNlcnZpY2Ugcm9sZSBvbiBhXG4vLyBwZXJzb24ncyByZXF1ZXN0IChjb25zb2xlIHBoYXNlIDFiLCAyNy1PY3QtMjAyNjsgbWlncmF0aW9uIDExOCkuIFRoZSBkYXRhYmFzZSByZWZ1c2VzIGEgcGF1c2VkIGZpcm0ncyB3cml0ZXMgdGhyb3VnaFxuLy8gY2FuX3dyaXRlKCkgYW5kIGl0cyBwb3N0aW5nIHRvIFRhbGx5IHRocm91Z2ggY29uc29sZV9wb3N0X2d1YXJkLCBidXQgYSBmdW5jdGlvbiB1c2luZyB0aGUgc2VydmljZSByb2xlIHNraXBzIGJvdGgsIHNvXG4vLyBlYWNoIG9uZSBhc2tzIGhlcmUgZmlyc3Q6XG4vLyAgIGZpcm1zLnN0YXR1cyAgICAgICdhY3RpdmUnIHwgJ3N1c3BlbmRlZCcgfCAnY2xvc2VkJyAgKHN1c3BlbmRlZCBvciBjbG9zZWQ6IHRoZSBmaXJtIGlzIHJlYWQtb25seSlcbi8vICAgY2xpZW50cy5zdGF0dXMgICAgJ2FjdGl2ZScgfCAnZGVhY3RpdmF0ZWQnICAgICAgICAgICAoYSBzd2l0Y2hlZC1vZmYgY29tcGFueTogbm8gdXBsb2Fkcywgbm8gcG9zdGluZylcbi8vICAgc3Vic2NyaXB0aW9ucy5zdGF0dXMgKGJpbGxpbmcsIG1pZ3JhdGlvbiAxMTkpICAgICAgICByZWFkX29ubHksIHBhdXNlZCBvciBjYW5jZWxsZWQ6IHRoZSBmaXJtIGlzIHJlYWQtb25seSB0b29cbi8vICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAoaW50ZWctY29uc29sZSk7IHBhc3RfZHVlIGFuZCB0cmlhbCBkbyBub3QgYmxvY2sgYW55dGhpbmdcbi8vIEFuc3dlcjogbnVsbCAoZ28gYWhlYWQpIG9yIHtzdGF0dXM6IDQwMywgcmVhc29uLCBlcnJvcn0gaW4gcGxhaW4gd29yZHMsIHRoZSBzYW1lIHdvcmRzIHRoZSBhcHAgc2hvd3MuXG4vLyBCZWZvcmUgbWlncmF0aW9uIDExOCBydW5zIHRoZSBjb2x1bW5zIGFyZSBtaXNzaW5nOiB0aGUgcmVhZCBmYWlscyBhbmQgdGhlIGFuc3dlciBpcyBudWxsIChhcyBiZWZvcmUpLiBBbnkgb3RoZXIgZmFpbHVyZVxuLy8gdG8gcmVhZCBpcyBhbHNvIG51bGwsIGxvZ2dlZDogdGhlIGRhdGFiYXNlJ3Mgb3duIGd1YXJkcyBzdGlsbCBob2xkIGZvciBldmVyeXRoaW5nIHRoYXQgZ29lcyB0aHJvdWdoIGNhbl93cml0ZSgpLlxuZXhwb3J0IHR5cGUgR2F0ZSA9IHsgc3RhdHVzOiBudW1iZXI7IHJlYXNvbjogXCJmaXJtX3BhdXNlZFwiIHwgXCJjb21wYW55X29mZlwiIHwgXCJiaWxsaW5nX3JlYWRfb25seVwiIHwgXCJiaWxsaW5nX3BhdXNlZFwiIHwgXCJiaWxsaW5nX2NhbmNlbGxlZFwiOyBlcnJvcjogc3RyaW5nIH07XG5leHBvcnQgdHlwZSBSZWFkID0gKHRhYmxlOiBcImZpcm1zXCIgfCBcImNsaWVudHNcIiB8IFwic3Vic2NyaXB0aW9uc1wiLCBjb2xzOiBzdHJpbmcsIGVxOiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmc+KSA9PiBQcm9taXNlPGFueSB8IG51bGw+O1xuY29uc3QgQklMTElOR19CTE9DS1MgPSBuZXcgU2V0KFtcInJlYWRfb25seVwiLCBcInBhdXNlZFwiLCBcImNhbmNlbGxlZFwiXSk7XG5cbmV4cG9ydCBjb25zdCBwYXVzZWRXb3JkcyA9IChyZWFzb24/OiBzdHJpbmcgfCBudWxsKSA9PlxuICBcIllvdXIgZmlybSdzIEZpbkNvbSBhY2NvdW50IGlzIHBhdXNlZFwiICsgKHJlYXNvbiA/IFwiOiBcIiArIFN0cmluZyhyZWFzb24pLnNsaWNlKDAsIDMwMCkgOiBcIlwiKSArIFwiLiBZb3UgY2FuIHN0aWxsIHZpZXcgeW91ciB3b3JrLiBDb250YWN0IEZpbkNvbS5cIjtcbmV4cG9ydCBjb25zdCBiaWxsaW5nV29yZHMgPSAoc3RhZ2U6IHN0cmluZykgPT5cbiAgc3RhZ2UgPT09IFwicGF1c2VkXCIgPyBcIllvdXIgZmlybSdzIEZpbkNvbSBhY2NvdW50IGlzIHBhdXNlZDogdGhlIG1vbnRobHkgZmVlIGlzIHVucGFpZC4gQWRkIGNyZWRpdCBvciBlbnRlciBhIGNvdXBvbiBpbiBTZXR0aW5ncyDigLogUGxhbiBhbmQgY3JlZGl0IHRvIG9wZW4gaXQgYWdhaW4uXCJcbiAgOiBzdGFnZSA9PT0gXCJjYW5jZWxsZWRcIiA/IFwiWW91ciBmaXJtJ3MgRmluQ29tIHN1YnNjcmlwdGlvbiBpcyBjYW5jZWxsZWQsIHNvIEZpbkNvbSBpcyByZWFkLW9ubHkuIENvbnRhY3QgRmluQ29tLCBvciBlbnRlciBhIGNvdXBvbiBpbiBTZXR0aW5ncyDigLogUGxhbiBhbmQgY3JlZGl0LlwiXG4gIDogXCJZb3VyIGZpcm0ncyBGaW5Db20gYWNjb3VudCBpcyByZWFkLW9ubHk6IHRoZSBtb250aGx5IGZlZSBjb3VsZCBub3QgYmUgdGFrZW4uIEFkZCBjcmVkaXQgb3IgZW50ZXIgYSBjb3Vwb24gaW4gU2V0dGluZ3Mg4oC6IFBsYW4gYW5kIGNyZWRpdC5cIjtcbmV4cG9ydCBjb25zdCBjb21wYW55T2ZmV29yZHMgPSAobmFtZT86IHN0cmluZyB8IG51bGwsIHJlYXNvbj86IHN0cmluZyB8IG51bGwpID0+XG4gIChuYW1lID8gU3RyaW5nKG5hbWUpLnNsaWNlKDAsIDEyMCkgOiBcIlRoaXMgY29tcGFueVwiKSArIFwiIGlzIHN3aXRjaGVkIG9mZiBieSBGaW5Db21cIiArIChyZWFzb24gPyBcIjogXCIgKyBTdHJpbmcocmVhc29uKS5zbGljZSgwLCAzMDApIDogXCJcIikgK1xuICBcIi4gWW91IGNhbiBzdGlsbCB2aWV3IGl0cyB3b3JrOyB1cGxvYWRzIGFuZCBwb3N0aW5nIHRvIFRhbGx5IGFyZSBvZmYuXCI7XG5cbi8vIGEgUG9zdGdSRVNUIHJlYWRlcjogcmVzdChwYXRoLCB0b2tlbikgZ2l2ZXMgdGhlIHJvd3MgKGFuZCB0aHJvd3Mgb24gYW4gZXJyb3IgYW5zd2VyKSwgYXMgdGhlIGZ1bmN0aW9ucycgb3duIGhlbHBlcnMgZG9cbmV4cG9ydCBjb25zdCB2aWFSZXN0ID0gKHJlc3Q6IChwYXRoOiBzdHJpbmcsIHRva2VuOiBzdHJpbmcpID0+IFByb21pc2U8YW55PiwgdG9rZW46IHN0cmluZyk6IFJlYWQgPT4gYXN5bmMgKHQsIGNvbHMsIGVxKSA9PiB7XG4gIGNvbnN0IGYgPSBPYmplY3QuZW50cmllcyhlcSkubWFwKChbaywgdl0pID0+IFwiJlwiICsgayArIFwiPWVxLlwiICsgZW5jb2RlVVJJQ29tcG9uZW50KHYpKS5qb2luKFwiXCIpO1xuICBjb25zdCByb3dzID0gYXdhaXQgcmVzdChcIi9yZXN0L3YxL1wiICsgdCArIFwiP3NlbGVjdD1cIiArIGNvbHMgKyBmICsgXCImbGltaXQ9MVwiLCB0b2tlbik7XG4gIHJldHVybiBBcnJheS5pc0FycmF5KHJvd3MpID8gcm93c1swXSB8fCBudWxsIDogbnVsbDtcbn07XG4vLyBhIHN1cGFiYXNlLWpzIGNsaWVudCAodGhlIHNlcnZpY2Ugcm9sZSdzKVxuLy8gZGVuby1saW50LWlnbm9yZSBuby1leHBsaWNpdC1hbnlcbmV4cG9ydCBjb25zdCB2aWFDbGllbnQgPSAoZGI6IGFueSk6IFJlYWQgPT4gYXN5bmMgKHQsIGNvbHMsIGVxKSA9PiB7XG4gIGxldCBxID0gZGIuZnJvbSh0KS5zZWxlY3QoY29scyk7XG4gIGZvciAoY29uc3QgW2ssIHZdIG9mIE9iamVjdC5lbnRyaWVzKGVxKSkgcSA9IHEuZXEoaywgdik7XG4gIGNvbnN0IHsgZGF0YSwgZXJyb3IgfSA9IGF3YWl0IHEubWF5YmVTaW5nbGUoKTtcbiAgaWYgKGVycm9yKSB0aHJvdyBuZXcgRXJyb3IoZXJyb3IubWVzc2FnZSB8fCBTdHJpbmcoZXJyb3IpKTtcbiAgcmV0dXJuIGRhdGEgfHwgbnVsbDtcbn07XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBmaXJtR2F0ZShyZWFkOiBSZWFkLCBmaXJtOiBzdHJpbmcsIGNsaWVudD86IHN0cmluZyB8IG51bGwpOiBQcm9taXNlPEdhdGUgfCBudWxsPiB7XG4gIGlmICghZmlybSkgcmV0dXJuIG51bGw7XG4gIGNvbnN0IHF1aWV0ID0gKGU6IHVua25vd24pID0+IHtcbiAgICBjb25zdCBtID0gU3RyaW5nKChlIGFzIEVycm9yKT8ubWVzc2FnZSB8fCBlKTtcbiAgICBpZiAoIS9zdGF0dXN8ZG9lcyBub3QgZXhpc3R8NDI3MDN8UEdSU1QyMDR8c2NoZW1hIGNhY2hlL2kudGVzdChtKSkgY29uc29sZS5lcnJvcihcImZpcm1HYXRlOiBjb3VsZCBub3QgcmVhZCB0aGUgZmlybSdzIHN0YXR1c1wiLCBtLnNsaWNlKDAsIDIwMCkpO1xuICAgIHJldHVybiBudWxsO1xuICB9O1xuICAvLyBib3RoIGF0IG9uY2UgKG9uZSByb3VuZCB0cmlwLCBub3QgdHdvOiB0aGUgZnVuY3Rpb25zIGNvdW50IHRoZWlyIHdhdmVzIGJlZm9yZSB0aGUgQUkpOyBlYWNoIGZhaWx1cmUgb24gaXRzIG93blxuICBjb25zdCBbZiwgYywgc10gPSBhd2FpdCBQcm9taXNlLmFsbChbcmVhZChcImZpcm1zXCIsIFwic3RhdHVzLHN0YXR1c19yZWFzb25cIiwgeyBpZDogZmlybSB9KS5jYXRjaChxdWlldCksXG4gICAgY2xpZW50ID8gcmVhZChcImNsaWVudHNcIiwgXCJuYW1lLHN0YXR1cyxzdGF0dXNfcmVhc29uXCIsIHsgZmlybV9pZDogZmlybSwgaWQ6IFN0cmluZyhjbGllbnQpIH0pLmNhdGNoKHF1aWV0KSA6IFByb21pc2UucmVzb2x2ZShudWxsKSxcbiAgICByZWFkKFwic3Vic2NyaXB0aW9uc1wiLCBcInN0YXR1c1wiLCB7IGZpcm1faWQ6IGZpcm0gfSkuY2F0Y2gocXVpZXQpXSk7XG4gIGlmIChmICYmIGYuc3RhdHVzICYmIGYuc3RhdHVzICE9PSBcImFjdGl2ZVwiKSByZXR1cm4geyBzdGF0dXM6IDQwMywgcmVhc29uOiBcImZpcm1fcGF1c2VkXCIsIGVycm9yOiBwYXVzZWRXb3JkcyhmLnN0YXR1c19yZWFzb24pIH07XG4gIGlmIChzICYmIHR5cGVvZiBzLnN0YXR1cyA9PT0gXCJzdHJpbmdcIiAmJiBCSUxMSU5HX0JMT0NLUy5oYXMocy5zdGF0dXMpKSB7XG4gICAgcmV0dXJuIHsgc3RhdHVzOiA0MDMsIHJlYXNvbjogKFwiYmlsbGluZ19cIiArIHMuc3RhdHVzKSBhcyBHYXRlW1wicmVhc29uXCJdLCBlcnJvcjogYmlsbGluZ1dvcmRzKHMuc3RhdHVzKSB9O1xuICB9XG4gIGlmIChjICYmIGMuc3RhdHVzICYmIGMuc3RhdHVzICE9PSBcImFjdGl2ZVwiKSByZXR1cm4geyBzdGF0dXM6IDQwMywgcmVhc29uOiBcImNvbXBhbnlfb2ZmXCIsIGVycm9yOiBjb21wYW55T2ZmV29yZHMoYy5uYW1lLCBjLnN0YXR1c19yZWFzb24pIH07XG4gIHJldHVybiBudWxsO1xufVxuIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiJBQUFBLHFIQUFxSDtBQUNySCx1SEFBdUg7QUFDdkgsd0hBQXdIO0FBQ3hILDRCQUE0QjtBQUM1QixzR0FBc0c7QUFDdEcsMEdBQTBHO0FBQzFHLG1IQUFtSDtBQUNuSCxtSEFBbUg7QUFDbkgsd0dBQXdHO0FBQ3hHLDBIQUEwSDtBQUMxSCxtSEFBbUg7QUFHbkgsTUFBTSxpQkFBaUIsSUFBSSxJQUFJO0VBQUM7RUFBYTtFQUFVO0NBQVk7QUFFbkUsT0FBTyxNQUFNLGNBQWMsQ0FBQyxTQUMxQix5Q0FBeUMsQ0FBQyxTQUFTLE9BQU8sT0FBTyxRQUFRLEtBQUssQ0FBQyxHQUFHLE9BQU8sRUFBRSxJQUFJLGtEQUFrRDtBQUNuSixPQUFPLE1BQU0sZUFBZSxDQUFDLFFBQzNCLFVBQVUsV0FBVyxrSkFDbkIsVUFBVSxjQUFjLDJJQUN4QiwySUFBMkk7QUFDL0ksT0FBTyxNQUFNLGtCQUFrQixDQUFDLE1BQXNCLFNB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
// denoCacheMetadata=8421835012354751181,5268572889691470314