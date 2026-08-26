// "Remember password on this device" for the sign-in screen.
//
// The password box is blank on every open unless a rep has explicitly ticked
// Remember. Previously it was often pre-filled by the *browser's* password
// manager — invited by `autocomplete="current-password"` — which meant anyone
// who opened the link on an office machine was one click from being signed in,
// with nobody having chosen that. Suppressing the browser's autofill and doing
// the remembering here makes it a deliberate, reversible choice.
//
// The trade-off, stated plainly: a remembered password is stored in this
// browser's localStorage in clear text, so anyone with access to that computer
// (or its devtools) can read it. That is inherent to pre-filling a password at
// all, not an implementation shortcut — there is nowhere in a browser to put a
// reusable secret that the browser's owner cannot read. It is off by default,
// scoped to one device, and clearing the tick erases it.

const KEY = "primepipesRememberedLoginV1";

export type RememberedLogin = { email: string; password: string };

/** Shape check — a hand-edited or half-written entry must not crash the login. */
function looksLikeLogin(x: unknown): x is RememberedLogin {
  const v = x as RememberedLogin | null;
  return Boolean(
    v && typeof v === "object" && typeof v.email === "string" && typeof v.password === "string"
  );
}

export function loadRememberedLogin(): RememberedLogin | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!looksLikeLogin(parsed)) return null;
    // An entry with no password is the same as no entry — it would leave the box
    // blank while the tick claimed otherwise.
    if (!parsed.password) return null;
    return { email: parsed.email, password: parsed.password };
  } catch {
    return null;
  }
}

export function saveRememberedLogin(login: RememberedLogin): void {
  try {
    // Only ever written after the credentials actually signed in, so a typo is
    // never remembered and offered back as if it were correct.
    localStorage.setItem(KEY, JSON.stringify(login));
  } catch {
    /* private mode / quota — sign-in still worked, it just won't be remembered */
  }
}

export function clearRememberedLogin(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
