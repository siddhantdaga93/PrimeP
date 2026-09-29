// A filter chip that takes several values at once — BANGALORE *and* MYSORE,
// won *or* bidding. Same look and click-outside/Escape behaviour as
// FilterSelect (see its header for why neither uses a native <select>), but
// each option is a tick box and the menu stays open while ticking.
//
// Nothing ticked means "All": the first row clears every tick.
import { useEffect, useMemo, useRef, useState } from "react";
import type { FilterSelectOption } from "./FilterSelect";
import { useMenuFlip } from "../lib/useMenuFlip";

type Props = {
  label: string;
  ariaLabel: string;
  values: string[];
  onChange: (values: string[]) => void;
  options: FilterSelectOption[];
  /** What the chip says with nothing ticked, e.g. "All" or "All (79)". */
  allLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
};

export default function MultiSelectFilter({
  label,
  ariaLabel,
  values,
  onChange,
  options,
  allLabel = "All",
  searchable = false,
  searchPlaceholder = "Search…",
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, search]);

  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  const shown =
    values.length === 0
      ? allLabel
      : values.length === 1
        ? labelOf(values[0])
        : `${labelOf(values[0])} +${values.length - 1}`;

  function toggle(v: string) {
    onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  }

  return (
    <div className="filter-select-wrap" ref={wrapRef}>
      <button
        type="button"
        className={values.length ? "filter-select-trigger filter-chip is-active" : "filter-select-trigger filter-chip"}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={values.length > 1 ? values.map(labelOf).join(", ") : undefined}
      >
        <span className="filter-chip-label">{label}</span>
        <span className="filter-select-value">{shown}</span>
      </button>

      {open && (
        <div
          ref={menuRef}
          className={flip ? "filter-select-menu is-flipped" : "filter-select-menu"}
          role="group"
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
            />
          )}
          <div className="filter-select-list">
            {!search && (
              <button
                type="button"
                className={values.length === 0 ? "is-selected" : ""}
                onClick={() => onChange([])}
              >
                {allLabel}
              </button>
            )}
            {filtered.length === 0 ? (
              <div className="filter-select-empty">No matches</div>
            ) : (
              filtered.map((o) => (
                <label key={o.value} className="filter-select-check">
                  <input type="checkbox" checked={values.includes(o.value)} onChange={() => toggle(o.value)} />
                  <span>{o.label}</span>
                </label>
              ))
            )}
          </div>
          {values.length > 0 && (
            <div className="filter-select-foot">
              <span>({values.length}) selected</span>
              <button type="button" className="link-btn" onClick={() => setOpen(false)}>
                Done
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
