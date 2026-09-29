// Sign-in gate. One shared team account, plus a per-device "which rep is this"
// choice — the account can't tell us who's actually sitting there, and the
// quotes list needs a "created by".
import { useMemo, useState } from "react";
import { supabase, setRepName } from "../lib/supabase";
import {
  loadRememberedLogin,
  saveRememberedLogin,
  clearRememberedLogin,
} from "../lib/rememberedLogin";
import { retryOnNoAnswer } from "../lib/retry";
import { isUnreachable } from "../lib/connectivity";
import {
  checkFingerprint,
  loadFingerprint,
  makeFingerprint,
  saveFingerprint,
} from "../lib/passwordFingerprint";
import type { Config } from "../data/types";

/**
 * How long to wait for the sign-in service before treating the attempt as
 * unanswered, and how many attempts to make in total.
 *
 * 15s is comfortably longer than a healthy sign-in (~200ms measured) while
 * still short enough that a rep isn't left staring at a dead button. Two
 * attempts, because the failure this was written for was intermittent — a
 * gateway wobble where roughly 2 in 5 requests hung and the rest were instant,
 * so a single retry silently recovers most of them.
 */
const SIGN_IN_TIMEOUT_MS = 15_000;
const SIGN_IN_ATTEMPTS = 2;

type Props = {
  config: Config;
  /** Last rep on this device — preselected so re-signing in is one click. */
  initialRep?: string;
  onSignedIn: (rep: string) => void;
  /**
   * Signed in without the server — it couldn't be reached, and the password
   * matched this computer's fingerprint of it. The password is handed over so
   * the app can sign in properly (in memory only) once the server is back.
   */
  onSignedInOffline: (rep: string, email: string, password: string) => void;
  /**
   * What just happened on the way here, e.g. "Signed out." — this screen is
   * the only thing a rep sees right after signing out, so it's the one place
   * that confirmation can land.
   */
  notice?: { kind: "ok" | "warn"; text: string } | null;
};

export default function LoginScreen({
  config,
  initialRep = "",
  onSignedIn,
  onSignedInOffline,
  notice,
}: Props) {
  // Read once: the initialisers below must agree on the same entry, or the tick
  // could say "remembered" while the box sat empty.
  const remembered = useMemo(() => loadRememberedLogin(), []);

  const [email, setEmail] = useState(remembered?.email ?? "team@primepipes.com");
  // Blank unless this device has explicitly opted in. The browser is separately
  // told not to autofill it — see the input below.
  const [password, setPassword] = useState(remembered?.password ?? "");
  const [remember, setRemember] = useState(Boolean(remembered));
  const [showPassword, setShowPassword] = useState(false);
  const [rep, setRep] = useState(() =>
    config.signatories.includes(initialRep) ? initialRep : ""
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function changeRemember(next: boolean) {
    setRemember(next);
    // Erase immediately on untick rather than waiting for the next sign-in —
    // someone turning this off wants the password gone now, not after they
    // successfully log in again.
    if (!next) clearRememberedLogin();
  }

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setError("Supabase isn't configured for this build.");
      return;
    }
    if (!password) {
      setError("Enter the password.");
      return;
    }
    if (!rep) {
      setError("Choose your name so quotes show who made them.");
      return;
    }
    setBusy(true);
    setError("");
    const trimmedEmail = email.trim();
    const client = supabase;

    const attempt = await retryOnNoAnswer(
      () => client.auth.signInWithPassword({ email: trimmedEmail, password }),
      { timeoutMs: SIGN_IN_TIMEOUT_MS, attempts: SIGN_IN_ATTEMPTS }
    );
    setBusy(false);

    // No answer at all, twice over — the service didn't reject us, it never
    // replied. Don't blame the rep's password for something upstream: if this
    // computer has signed in recently, check the password here and carry on
    // offline.
    if (!attempt.ok) {
      await signInOffline(trimmedEmail);
      return;
    }
    const { error: authError } = attempt.value;
    // "Failed to fetch" and gateway errors come back as an answer from
    // supabase-js, but they mean the server was never reached.
    if (authError && isUnreachable(authError)) {
      await signInOffline(trimmedEmail);
      return;
    }
    if (authError) {
      // A remembered password that no longer works is worse than none: it gets
      // pre-filled every time, so the rep keeps pressing Sign in on a password
      // that cannot succeed and has no way to know why. Drop it and say so.
      const staleRemembered = Boolean(remembered?.password) && password === remembered?.password;
      if (staleRemembered && /invalid login credentials/i.test(authError.message)) {
        clearRememberedLogin();
        setRemember(false);
        setPassword("");
        setError(
          "The password saved on this device is out of date — it may have been " +
            "changed. Enter the current password to sign in."
        );
        return;
      }
      setError(authError.message);
      return;
    }
    // Refreshed at every online sign-in: it's what lets this computer sign in
    // if the server is unreachable next time, for up to 30 days. Not awaited —
    // it takes a moment and nothing here depends on it.
    void makeFingerprint(trimmedEmail, password)
      .then(saveFingerprint)
      .catch(() => undefined);
    // Only after a real sign-in, so a mistyped password is never stored and
    // handed back next time as though it were the right one.
    if (remember) {
      saveRememberedLogin({ email: trimmedEmail, password });
    } else {
      clearRememberedLogin();
    }
    setRepName(rep);
    onSignedIn(rep);
  }

  /** The server can't be reached: check the password on this computer instead. */
  async function signInOffline(trimmedEmail: string) {
    const fp = loadFingerprint();
    const verdict = fp ? await checkFingerprint(fp, trimmedEmail, password) : "expired";
    setBusy(false);
    if (verdict === "ok") {
      setRepName(rep);
      onSignedInOffline(rep, trimmedEmail, password);
      return;
    }
    if (verdict === "wrong") {
      setError(
        "Wrong password. (The server can't be reached right now, so it was checked on this computer.)"
      );
      return;
    }
    setError(
      "Can't reach the server right now. This computer hasn't signed in online in the last " +
        "30 days, so it can't work offline — try again in a few minutes, or use a computer " +
        "that was signed in recently."
    );
  }

  return (
    <div className="login-stage">
      <div className="login-shell">
        <div className="login-brand">
          <div className="login-brand-inner">
            <div className="login-brand-badge">
              <img src="/prime_logo.png" alt="Prime Pipes & Fittings" />
            </div>
            <h1>Quotation Generator</h1>
            <p>Internal sales tool for Prime Pipes &amp; Fittings</p>
          </div>
        </div>

        <div className="login-form-panel">
          <form className="login-card" onSubmit={signIn}>
            <h2>Sign in</h2>

            {notice && (
              <div
                className={`banner ${notice.kind === "warn" ? "warn" : "info"}`}
                style={{ margin: "14px 0 0" }}
              >
                {notice.text}
              </div>
            )}

            <label className="field">
              <span className="cap">Email</span>
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>

            <label className="field" style={{ marginTop: 14 }}>
              <span className="cap">Password</span>
              <div className="password-wrap">
                <input
                  type={showPassword ? "text" : "password"}
                  /* "new-password", not "current-password", on purpose: it is
                     what stops Chrome silently filling a saved password into
                     this box on every open. Remembering is this app's job now,
                     and only when the rep ticks the box below. */
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus
                />
                <button
                  type="button"
                  className="password-peek"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </label>

            <label className="remember-row">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => changeRemember(e.target.checked)}
              />
              <span>Remember password on this device</span>
            </label>

            <label className="field" style={{ marginTop: 14 }}>
              <span className="cap">You are</span>
              <select value={rep} onChange={(e) => setRep(e.target.value)}>
                <option value="">— choose your name —</option>
                {config.signatories.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            {error && (
              <div className="banner error" style={{ marginTop: 14 }}>
                {error}
              </div>
            )}

            <button className="primary block" style={{ marginTop: 16 }} disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
