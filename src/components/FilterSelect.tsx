// A drop-in replacement for a native <select> that renders its OWN option
// list instead of the browser's — used everywhere Past Quotes picks a
// filter (Company/Customer/Status/Date/Sort) and for the per-row Status
// picker.
//
// Why: a native <select>'s closed control can be styled (see .filter-chip),
// but the OPEN option list is drawn by the operating system, not the page —
// Chromium on macOS renders it compact and roughly in step with the page's
// own type; the same list on Windows renders in a much larger default
// font/row-height with none of the page's styling, because that's genuinely
// a different, OS-owned piece of UI CSS never touches. A 74-customer list
// renders as a wall of oversized native rows there, exactly what showed up
// in a screenshot from Windows while the same screen looked fine on Mac.
// The fix isn't a CSS tweak — there wasn't one available — it's not asking
// the OS to draw the list at all: this renders every part of it itself
// (same click-outside/Escape mechanics as AccountMenu.tsx/HeaderMenu.tsx),
// so it looks identical everywhere.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMenuFlip } from "../lib/useMenuFlip";

export type FilterSelectOption = { value: string; label: string };

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: FilterSelectOption[];
  /** Small caption to the left of the value, e.g. "Company" — the
   * .filter-chip look. Omit for a bare pill (e.g. the per-row status). */
  label?: string;
  /** Extra classes on the trigger button, beyond the base chip look. */
  triggerClassName?: string;
  /** A text box at the top of the list to narrow it live — worth it once
   * there are more options than fit on screen at a glance (e.g. Customer). */
  searchable?: boolean;
  searchPlaceholder?: string;
  ariaLabel: string;
};

export default function FilterSelect({
  value,
  onChange,
  options,
  label,
  triggerClassName = "",
  searchable = false,
  searchPlaceholder = "Search…",
  ariaLabel,
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const flip = useMenuFlip(open, menuRef);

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

  useEffect(() => {
    if (open && searchable) searchRef.current?.focus();
    if (!open) setSearch("");
  }, [open, searchable]);

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, search]);

  return (
    <div className="filter-select-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`filter-select-trigger ${triggerClassName}`.trim()}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        {label && <span className="filter-chip-label">{label}</span>}
        <span className="filter-select-value">{selected?.label ?? value}</span>
      </button>

      {open && (
        <div
          ref={menuRef}
          className={flip ? "filter-select-menu is-flipped" : "filter-select-menu"}
          role="listbox"
          aria-label={ariaLabel}
        >
          {searchable && (
            <input
              ref={searchRef}
              type="text"
              className="filter-select-search"
              placeholder={searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                // Space is a normal search character here, not "activate" —
                // only a role=listbox's own items get that reserved.
                if (e.key === "Escape") setOpen(false);
              }}
            />
          )}
          <div className="filter-select-list">
            {filtered.length === 0 ? (
              <div className="filter-select-empty">No matches</div>
            ) : (
              filtered.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  className={o.value === value ? "is-selected" : ""}
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                >
                  {o.label}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
