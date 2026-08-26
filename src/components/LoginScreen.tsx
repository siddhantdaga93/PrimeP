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
import type { Config } from "../data/types";

type Props = {
  config: Config;
  /** Last rep on this device — preselected so re-signing in is one click. */
  initialRep?: string;
  onSignedIn: (rep: string) => void;
};

export default function LoginScreen({ config, initialRep = "", onSignedIn }: Props) {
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
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });
    setBusy(false);
    if (authError) {
      setError(authError.message);
      return;
    }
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
