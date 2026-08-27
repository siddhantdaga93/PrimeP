// City/State from an Indian PIN code — a lookup, not a guess.
//
// The AI enquiry parser used to be asked to split "12 MG Road, Whitefield,
// Bangalore 560066, Karnataka" into address/city/state/pincode itself, with no
// worked example and no validation — genuinely ambiguous, and it showed. A PIN
// code is public, deterministic government data: once we have one, city and
// state are a lookup, never a guess, for both manual entry and AI-parsed
// enquiries alike.

export type CityState = { city: string; state: string };

export function isValidPincode(code: string): boolean {
  return /^\d{6}$/.test(code.trim());
}

/**
 * Find a bare 6-digit PIN sitting inside free text — e.g. when the AI parser
 * leaves the whole postal block in `address` instead of its own field.
 *
 * Word-boundary-anchored on purpose: `\b\d{6}\b` only matches a run of
 * *exactly* six digits with non-digit context on both sides, so it can't
 * misfire on a 10-digit mobile number or the digits inside a GST string —
 * either would need a seventh digit immediately adjacent, which breaks the
 * trailing `\b`.
 */
export function extractPincode(text: string): string | null {
  const match = text.match(/\b\d{6}\b/);
  return match ? match[0] : null;
}

/**
 * Resolve a PIN code to its city/state, or null on any failure — a network
 * error, an unrecognised code, or `/api/*` being unavailable under plain
 * `npm run dev` (only `vercel dev` serves it; see parseClient.ts for the same
 * caveat). This is a convenience, never a requirement, so it never throws:
 * every caller treats a null the same as "leave the fields as they are."
 */
export async function lookupPincode(code: string): Promise<CityState | null> {
  if (!isValidPincode(code)) return null;
  try {
    const response = await fetch(`/api/pincode?code=${encodeURIComponent(code.trim())}`);
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<CityState>;
    if (!data.city || !data.state) return null;
    return { city: data.city, state: data.state };
  } catch {
    return null;
  }
}
