// Who is allowed to spend our Anthropic credits: signed-in reps, and nobody else.
//
// Until now /api/parse and /api/parseTrading were open to anyone who knew the
// address, and every call is billed to us. The browser now sends the rep's
// Supabase access token, and this asks Supabase whether it is real. Supabase is
// the one place that already knows who is signed in, so there is no second
// password to keep in step, and switching off public sign-ups there (which is
// what keeps strangers from getting a token in the first place) is what makes
// this check mean something.
//
// A shared secret in the browser bundle would not do the job: anyone can read
// the bundle.
import type { VercelRequest } from "@vercel/node";

// The address and publishable key are public by design (they ship in the
// browser bundle and are in .env.example), so falling back to them is safe and
// means a missing server-side env var can't take parsing down.
const FALLBACK_URL = "https://ktsmonltrhlebigaamvl.supabase.co";
const FALLBACK_KEY = "sb_publishable_OawUglPudmezzLKKyCjoKQ_isvobwNL";

export type AuthResult = { ok: true } | { ok: false; status: number; message: string };

function pick(...values: (string | undefined)[]): string {
  return values.map((v) => (v ?? "").trim()).find(Boolean) ?? "";
}

export async function requireSignedIn(
  req: VercelRequest,
  fetchImpl: typeof fetch = fetch
): Promise<AuthResult> {
  const header = req.headers.authorization;
  const token = typeof header === "string" ? /^Bearer\s+(\S+)$/i.exec(header)?.[1] : undefined;
  if (!token) return { ok: false, status: 401, message: "Please sign in again." };

  const url = pick(process.env.SUPABASE_URL, process.env.VITE_SUPABASE_URL, FALLBACK_URL);
  const key = pick(
    process.env.SUPABASE_PUBLISHABLE_KEY,
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    FALLBACK_KEY
  );

  try {
    const res = await fetchImpl(`${url.replace(/\/+$/, "")}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return { ok: true };
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: 401, message: "Please sign in again." };
    }
    return { ok: false, status: 503, message: "Couldn't check your sign-in. Try again shortly." };
  } catch {
    // Supabase unreachable. Fail closed: an unverifiable caller is not let in.
    return { ok: false, status: 503, message: "Couldn't check your sign-in. Try again shortly." };
  }
}
