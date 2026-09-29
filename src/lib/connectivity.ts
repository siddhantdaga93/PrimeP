// Telling "the server couldn't be reached" apart from "the server said no".
//
// The whole of offline mode hangs on this one distinction. A wrong password, a
// duplicate quote number or someone else's newer save are answers — retrying
// them offline would be wrong. A dropped connection, a gateway that timed out
// or a request that never came back aren't answers at all, and those are what
// working offline is for.
//
// Pure apart from `probeServer`, which only uses the fetch it's given, so the
// rules are unit-testable without Supabase.

/** An error from the server that kept its HTTP status and Postgres code. */
export class ServerError extends Error {
  status?: number;
  code?: string;
  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = "ServerError";
    this.status = status;
    this.code = code;
  }
}

/** A request given up on because it took too long. */
export class TimeoutError extends Error {
  constructor(message = "The server didn't respond in time.") {
    super(message);
    this.name = "TimeoutError";
  }
}

// What each browser says when a request can't get out at all: Chrome/Edge,
// Firefox, Safari, Node, and React Native / older fetch polyfills.
const FETCH_FAILED = /failed to fetch|networkerror|load failed|fetch failed|network request failed|network error/i;

// Gateway and Cloudflare "the service behind me didn't answer" statuses, plus
// 0 (supabase-js's status for a request that never got a response) and 408.
const UNREACHABLE_STATUS = new Set([0, 408, 502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530]);

/**
 * True when the error means the server was never reached or never answered.
 *
 * Deliberately narrow: a plain 500 is a real server-side failure (a bug, a bad
 * payload), not an outage, and saving offline wouldn't make it go away.
 */
export function isUnreachable(err: unknown): boolean {
  if (err == null) return false;
  if (err instanceof TimeoutError) return true;
  const e = err as { name?: unknown; message?: unknown; status?: unknown };
  if (e.name === "AuthRetryableFetchError") return true;
  if (typeof e.status === "number" && UNREACHABLE_STATUS.has(e.status)) return true;
  // A status the server did send (4xx, 500) is an answer, whatever the text says.
  if (typeof e.status === "number" && e.status > 0) return false;
  return typeof e.message === "string" && FETCH_FAILED.test(e.message);
}

/**
 * The server answered, but not for this session: signed out, or its token
 * expired and couldn't be refreshed. Signing in again fixes it; retrying
 * doesn't.
 */
export function isAuthProblem(err: unknown): boolean {
  if (err == null) return false;
  const e = err as { status?: unknown; code?: unknown; message?: unknown };
  if (e.status === 401) return true;
  if (e.code === "PGRST301" || e.code === "PGRST302") return true;
  return typeof e.message === "string" && /\bjwt\b/i.test(e.message);
}

/** Run `task`, rejecting with a TimeoutError if it hasn't settled within `ms`. */
export async function withTimeout<T>(task: () => Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError()), ms);
  });
  try {
    return await Promise.race([task(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Is the server answering? A cheap request to Supabase Auth's health check —
 * Auth is what has to work first when coming back online, since uploading
 * needs a signed-in session.
 */
export async function probeServer(
  url: string,
  key: string,
  ms = 8000,
  fetchFn: typeof fetch = (...args) => fetch(...args)
): Promise<boolean> {
  if (!url) return false;
  try {
    const res = await withTimeout(
      () => fetchFn(`${url.replace(/\/+$/, "")}/auth/v1/health`, { headers: { apikey: key }, cache: "no-store" }),
      ms
    );
    return res.ok;
  } catch {
    return false;
  }
}
