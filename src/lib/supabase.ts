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

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: "primepipes-auth",
      },
    })
  : null;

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
