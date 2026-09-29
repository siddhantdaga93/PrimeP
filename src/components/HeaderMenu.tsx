// A small "trigger + dropdown" button for the app header — the same
// click-outside/Escape-to-close mechanics as AccountMenu, generalised so a
// header full of one-off buttons can group related ones under a single
// affordance instead of every entry point getting its own permanent button.
import { type ReactNode, useEffect, useRef, useState } from "react";

type Item = {
  label: string;
  onSelect: () => void;
};

type Props = {
  label: ReactNode;
  items: Item[];
};

export default function HeaderMenu({ label, items }: Props) {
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
    <div className="hdr-menu-wrap" ref={wrapRef}>
      <button
        className="ghost btn-sm hdr-menu-chip"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {label}
        <span className="hdr-menu-caret" aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <div className="hdr-menu" role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
