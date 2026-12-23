export const SEEN_EVERY_MS = 60000;
const SLACK_MS = 10000;

// next-fix-load (staging OOM 22-Dec-2026: half the tally_devices writes were beats saying nothing new): whether a beat's
// info is written. Yes when the beat or this bridge's line says anything new (times that move at every beat left out:
// the beat's time, the request counter, a port's last answer, the watch; the last key to the minute), when Stop reading
// or the gate's record changed, or when the stored line would be over SEEN_EVERY_MS (+10 s for a beat's own jitter) old
// by this bridge's next beat. A 30 s bridge is so written once a minute while nothing changes; a 60 s one at every beat,
// as before. The stored line stays under the gaps others count: 75 s (update gate), 120 s (online, history), 180 s
// (handover watch); only a handover waits up to a beat longer (it needs a line at most 45 s old for a 30 s bridge)
export function beatWrite(prev, info, id, now, every, ctl = {}) {
  const pe = prev?.bridges?.[id], at = Date.parse(String(pe?.at || ""));
  if (!Number.isFinite(at) || now - at + Math.max(10, Number(every) || 60) * 1000 > SEEN_EVERY_MS + SLACK_MS) return true;
  const still = (b) => b && typeof b === "object" ? JSON.stringify({ ...b, at: 0, reqs: 0, watch: 0, lastKeyAt: String(b.lastKeyAt || "").slice(0, 16),
    ports: Array.isArray(b.ports) ? b.ports.map((x) => ({ ...x, askedAt: 0 })) : 0 }) : "";
  if (still(prev?.beat) !== still(info?.beat) || still(pe) !== still(info?.bridges?.[id])) return true;
  for (const k of Object.keys(ctl || {})) if (JSON.stringify(prev?.[k] ?? null) !== JSON.stringify(info?.[k] ?? null)) return true;
  const g = (x) => JSON.stringify([x?.updGate?.starts, x?.updGate?.startHow]);
  return g(prev) !== g(info) || JSON.stringify(prev?.lastStop ?? null) !== JSON.stringify(info?.lastStop ?? null) || (prev?.typingAt ?? null) !== (info?.typingAt ?? null);
}
