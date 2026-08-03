// Supabase client — the catalogue and the quote archive.
//
// The publishable key ships in the browser bundle, which is safe because every
// table has Row Level Security requiring a signed-in user: reading `products`
// without a session returns nothing rather than the price book. The key grants
// exactly what the policies allow and nothing more.
//
// One shared team login. The point isn't to separate reps from each other —
// they're meant to see and edit each other's quotes — it's to keep pricing and
// customer history off the open internet. Which rep built a quote is recorded
// separately (see repName below), since auth can't tell us.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = (import.meta.env.VITE_SUPABASE_URL ?? "").trim();
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "").trim();

/** False when the env vars are missing — the app still runs on bundled data. */
export const supabaseConfigured = Boolean(url && key);

const AUTH_KEY = "primepipes-auth";

/**
 * The session lives in sessionStorage, not localStorage, so it lasts exactly as
 * long as the tab does.
 *
 * These are shared office machines behind one shared team login. With the
 * session in localStorage it never expired in practice — whoever opened the app
 * next was silently signed in as whoever used it last, and never saw the login
 * screen where they pick which rep they are. sessionStorage still survives a
 * refresh and an in-tab navigation (so nobody gets kicked out mid-quote), but
 * closing the tab or the browser genuinely ends the session.
 */
export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: AUTH_KEY,
        storage: typeof window !== "undefined" ? window.sessionStorage : undefined,
      },
    })
  : null;

// Evict the pre-existing localStorage session. Nothing reads it any more, so
// left alone it would just be a long-lived refresh token sitting in permanent
// storage — and it's the reason the app currently opens already signed in.
try {
  localStorage.removeItem(AUTH_KEY);
} catch {
  /* private mode — nothing to clean up anyway */
}

// --- which rep is at this machine ----------------------------------------

const REP_KEY = "primepipesRepV1";

/**
 * The signed-in user is shared, so "created by" comes from a per-device choice
 * off the signatory list rather than from auth.
 */
export function getRepName(): string {
  try {
    return localStorage.getItem(REP_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setRepName(name: string): void {
  try {
    localStorage.setItem(REP_KEY, name);
  } catch {
    /* private mode — the quote still saves, just without a rep name */
  }
}
