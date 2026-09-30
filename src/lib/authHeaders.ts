// Headers for our own /api calls that cost money. The server checks the rep's
// Supabase login (api/_auth.ts), so the access token goes along with every call.
import { supabase } from "./supabase";

export async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const { data } = (await supabase?.auth.getSession()) ?? { data: null };
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    /* no session: the server answers 401 and the screen says to sign in */
  }
  return headers;
}
