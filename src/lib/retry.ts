// Bounding a network call that might never answer, and retrying it once.
//
// Written after a Supabase API-gateway wobble left sign-in hanging: the request
// never returned and never errored, so the button sat on "Signing in…"
// indefinitely with nothing to click and nothing to read. Measured at the time,
// roughly 2 of every 5 requests hung outright while the rest answered in ~200ms
// — so the failure was intermittent, which is exactly the shape a single retry
// fixes without the rep ever noticing.
//
// Deliberately generic and free of any Supabase import, so the behaviour is
// unit-testable on its own (same reasoning as quotePayload.ts).

export type AttemptResult<T> =
  | { ok: true; value: T }
  /**
   * The call never produced a value: it exceeded the deadline, or threw before
   * returning one. Both are worth retrying — neither tells us the *request*
   * was rejected, only that this attempt didn't get an answer.
   */
  | { ok: false; reason: "timeout" | "threw"; error?: unknown };

/**
 * Run `task`, giving up after `timeoutMs`.
 *
 * A resolved promise is always `ok`, even if the value itself represents a
 * failure — supabase-js resolves with `{ error }` rather than rejecting on bad
 * credentials, and that is emphatically not something to retry. Only the
 * absence of any answer counts as a failure here.
 */
export async function callWithTimeout<T>(
  task: () => Promise<T>,
  timeoutMs: number
): Promise<AttemptResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<AttemptResult<T>>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, reason: "timeout" }), timeoutMs);
  });
  try {
    return await Promise.race([
      task().then(
        (value): AttemptResult<T> => ({ ok: true, value }),
        (error): AttemptResult<T> => ({ ok: false, reason: "threw", error })
      ),
      deadline,
    ]);
  } finally {
    // Always cleared, including on the winning-race path — a stray timer would
    // otherwise keep the process alive in tests and fire into nothing.
    clearTimeout(timer);
  }
}

/**
 * `callWithTimeout`, retried up to `attempts` times.
 *
 * Stops at the first answer of any kind. Returns the last failure if every
 * attempt came back empty.
 */
export async function retryOnNoAnswer<T>(
  task: () => Promise<T>,
  { timeoutMs, attempts }: { timeoutMs: number; attempts: number }
): Promise<AttemptResult<T>> {
  let last: AttemptResult<T> = { ok: false, reason: "timeout" };
  for (let i = 0; i < Math.max(1, attempts); i++) {
    last = await callWithTimeout(task, timeoutMs);
    if (last.ok) return last;
  }
  return last;
}
