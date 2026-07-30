// Sign-in gate. One shared team account, plus a per-device "which rep is this"
// choice — the account can't tell us who's actually sitting there, and the
// quotes list needs a "created by".
import { useState } from "react";
import { supabase, setRepName } from "../lib/supabase";
import type { Config } from "../data/types";

type Props = {
  config: Config;
  /** Last rep on this device — preselected so re-signing in is one click. */
  initialRep?: string;
  onSignedIn: (rep: string) => void;
};

export default function LoginScreen({ config, initialRep = "", onSignedIn }: Props) {
  const [email, setEmail] = useState("team@primepipes.com");
  const [password, setPassword] = useState("");
  const [rep, setRep] = useState(() =>
    config.signatories.includes(initialRep) ? initialRep : ""
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setError("Supabase isn't configured for this build.");
      return;
    }
    if (!rep) {
      setError("Choose your name so quotes show who made them.");
      return;
    }
    setBusy(true);
    setError("");
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (authError) {
      setError(authError.message);
      return;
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

            <label className="field" style={{ marginTop: 10 }}>
              <span className="cap">Password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            <label className="field" style={{ marginTop: 10 }}>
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
              <div className="banner error" style={{ marginTop: 12 }}>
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
