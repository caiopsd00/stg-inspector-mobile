// Typing changes the local data on every key, and each write stores a whole
// record. Wait for a short pause and write only the latest value of each key.
const PAUSE_MS = 300;
const MAX_WAIT_MS = 1000;

type Write = () => Promise<unknown>;
const pending = new Map<string, Write>();
let timer: ReturnType<typeof setTimeout> | undefined;
let waitingSince = 0;
let lane: Promise<unknown> = Promise.resolve();

export function batchWrite(key: string, write: Write) {
  pending.set(key, write);
  const now = Date.now();
  if (timer) clearTimeout(timer);
  else waitingSince = now;
  const remaining = Math.max(0, waitingSince + MAX_WAIT_MS - now);
  timer = setTimeout(
    () => void flushWrites().catch(() => undefined),
    Math.min(PAUSE_MS, remaining),
  );
}

async function writePending() {
  const batch = [...pending];
  pending.clear();
  const failures: unknown[] = [];
  for (const [key, write] of batch) {
    try {
      await write();
    } catch (error) {
      // Keep it for the next attempt, unless a newer value is already waiting.
      if (!pending.has(key)) pending.set(key, write);
      failures.push(error);
    }
  }
  if (failures.length) throw failures[0];
}

// Resolves only when everything changed so far is stored on the device. Call it
// before the app can be closed and before discarding any other copy of the data.
export function flushWrites(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = undefined;
  const next = lane.then(writePending);
  lane = next.catch(() => undefined);
  return next;
}
