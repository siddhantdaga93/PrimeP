// The signed-in rep's name in the header, and the only route to switching rep
// or signing out.
//
// The name is on screen permanently rather than shown once as a greeting: the
// failure this guards against is a second person using a colleague's browser
// and every quote they make being attributed to that colleague. A greeting
// answers "who am I?" once; a chip answers it every time it's glanced at.
import { useEffect, useRef, useState } from "react";

type Props = {
  rep: string;
  onSwitchRep: () => void;
  onSignOut: () => void;
  /** True while a sign-out is in flight — no confirm dialog was in the way to
   * carry that state, e.g. because the draft was empty and sign-out fired
   * straight away. The chip itself has to say so instead. */
  signingOut?: boolean;
  /** Set only for reps allowed to add to the customer database (see
   * CUSTOMER_EDITORS) — everyone else doesn't see the item at all. */
  onAddCustomer?: () => void;
};

export default function AccountMenu({
  rep,
  onSwitchRep,
  onSignOut,
  signingOut = false,
  onAddCustomer,
}: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="account-wrap" ref={wrapRef}>
      <button
        className="account-chip"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={signingOut}
        title={signingOut ? "Signing out…" : rep ? `Signed in as ${rep}` : "No rep selected"}
      >
        <span className="account-dot" aria-hidden />
        {signingOut ? "Signing out…" : rep || "Not set"}
        {!signingOut && (
          <span className="account-caret" aria-hidden>
            ▾
          </span>
        )}
      </button>

      {open && !signingOut && (
        <div className="account-menu" role="menu">
          <div className="account-menu-head">Signed in as {rep || "—"}</div>
          {onAddCustomer && (
            <>
              <button
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onAddCustomer();
                }}
              >
                Add customer…
              </button>
              <div className="account-menu-sep" role="separator" />
            </>
          )}
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSwitchRep();
            }}
          >
            Switch rep
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
