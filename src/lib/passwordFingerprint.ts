// Signing in while the server can't be reached.
//
// Every successful online sign-in leaves a fingerprint of the password on this
// computer: a salted PBKDF2-SHA-256 hash, never the password. When sign-in
// later fails because Supabase didn't answer (not because it said "wrong
// password"), the typed password is checked against it. A match lets the rep
// quote offline from the prices already stored on this computer.
//
// What this does and doesn't protect, plainly: anyone with this computer could
// already read the cached price list out of its storage, so offline sign-in
// doesn't expose anything new — it just keeps the front door working. It only
// works on a computer that has signed in online within the last 30 days, so a
// long-unused or retired machine doesn't stay a way in forever.

const KEY = "primepipesOfflineSignInV1";
const ITERATIONS = 150_000;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export type Fingerprint = {
  v: 1;
  email: string;
  salt: string;
  hash: string;
  iterations: number;
  savedAt: string;
};

export type FingerprintCheck = "ok" | "wrong" | "expired";

function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const subtle = globalThis.crypto.subtle;
  const key = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    256
  );
  return toBase64(new Uint8Array(bits));
}

export async function makeFingerprint(
  email: string,
  password: string,
  now: Date = new Date()
): Promise<Fingerprint> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return {
    v: 1,
    email: normaliseEmail(email),
    salt: toBase64(salt),
    hash: await derive(password, salt, ITERATIONS),
    iterations: ITERATIONS,
    savedAt: now.toISOString(),
  };
}

/** Constant-time comparison, so timing can't reveal how much of a guess matched. */
function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function checkFingerprint(
  fp: Fingerprint,
  email: string,
  password: string,
  now: Date = new Date()
): Promise<FingerprintCheck> {
  const age = now.getTime() - new Date(fp.savedAt).getTime();
  if (!(age >= 0 && age <= MAX_AGE_MS)) return "expired";
  if (normaliseEmail(email) !== fp.email) return "wrong";
  const hash = await derive(password, fromBase64(fp.salt), fp.iterations);
  return sameString(hash, fp.hash) ? "ok" : "wrong";
}

function looksLikeFingerprint(x: unknown): x is Fingerprint {
  const f = x as Fingerprint | null;
  return Boolean(
    f &&
      typeof f === "object" &&
      f.v === 1 &&
      typeof f.email === "string" &&
      typeof f.salt === "string" &&
      typeof f.hash === "string" &&
      Number.isInteger(f.iterations) &&
      f.iterations > 0 &&
      typeof f.savedAt === "string" &&
      !Number.isNaN(new Date(f.savedAt).getTime())
  );
}

export function loadFingerprint(): Fingerprint | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return looksLikeFingerprint(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveFingerprint(fp: Fingerprint): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(fp));
  } catch {
    /* private mode / full — online sign-in still worked; offline just won't be available */
  }
}

export function clearFingerprint(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
