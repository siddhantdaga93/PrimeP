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
};

export default function AccountMenu({ rep, onSwitchRep, onSignOut }: Props) {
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
        title={rep ? `Signed in as ${rep}` : "No rep selected"}
      >
        <span className="account-dot" aria-hidden />
        {rep || "Not set"}
        <span className="account-caret" aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <div className="account-menu" role="menu">
          <div className="account-menu-head">Signed in as {rep || "—"}</div>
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
