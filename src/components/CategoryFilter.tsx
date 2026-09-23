// The Line items table's category filter — a multi-select checklist rather
// than a single dropdown, since a rep genuinely wants "PVC Fitting AND SWR
// Fitting" at once (they compared this to Excel's own checkbox AutoFilter).
// Popover mechanics (outside-click / Escape to close) mirror AccountMenu.tsx —
// the one other place in the app that already opens a small anchored panel.
import { useEffect, useMemo, useRef, useState } from "react";
import type { CategoryOption } from "../lib/lineFilters";

type Props = {
  /** Categories present in the quote's current lines — never the full catalogue. */
  options: CategoryOption[];
  selected: string[];
  onChange: (next: string[]) => void;
};

export default function CategoryFilter({ options, selected, onChange }: Props) {
  const [open, setOpen] = useState(false);
  // The popover's own search, for finding a category by name — separate from
  // the table's description search box, which searches line text instead.
  const [search, setSearch] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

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
    if (open) {
      // The rep opened this to find a category by typing, not to scroll —
      // and a fresh box each time, so a stale search from last time never
      // silently hides categories the moment the panel reopens.
      searchRef.current?.focus();
      setSearch("");
    }
  }, [open]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, search]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  function toggle(key: string) {
    onChange(selectedSet.has(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  }

  // Scoped to what's currently visible (i.e. what the search box has narrowed
  // to) — "Select all" while searching "pvc" must never also select an SWR
  // fitting sitting off-screen in the full list.
  const allVisibleSelected = visible.length > 0 && visible.every((o) => selectedSet.has(o.key));

  function toggleAllVisible() {
    const keys = visible.map((o) => o.key);
    onChange(
      allVisibleSelected
        ? selected.filter((k) => !keys.includes(k))
        : [...selected, ...keys.filter((k) => !selectedSet.has(k))]
    );
  }

  const summary =
    selected.length === 0
      ? "Category"
      : selected.length === 1
        ? (options.find((o) => o.key === selected[0])?.label ?? "1 category")
        : `${selected.length} categories`;

  return (
    <div className="category-filter-wrap" ref={wrapRef}>
      <button
        type="button"
        className={"sort-btn category-filter-trigger" + (selected.length > 0 ? " is-active" : "")}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        title={summary}
      >
        <span className="category-filter-summary">{summary}</span>
        <span className="category-filter-caret" aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="category-filter-menu" role="menu">
          <input
            ref={searchRef}
            className="category-filter-search"
            type="text"
            placeholder="Find a category…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                // Clear the popover's own search first; a second Escape (the
                // window listener above) closes the whole panel.
                if (search) {
                  e.stopPropagation();
                  setSearch("");
                }
              } else if (e.key === "Enter" && visible.length === 1) {
                toggle(visible[0].key);
              }
            }}
          />

          <div className="category-filter-actions">
            <button
              type="button"
              className="category-filter-action"
              onClick={toggleAllVisible}
              disabled={visible.length === 0}
            >
              {allVisibleSelected ? "Unselect all" : "Select all"}
            </button>
            {selected.length > 0 && (
              <button type="button" className="category-filter-action" onClick={() => onChange([])}>
                Clear
              </button>
            )}
          </div>

          <div className="category-filter-list">
            {visible.length === 0 ? (
              <div className="category-filter-empty">No category matches “{search}”.</div>
            ) : (
              visible.map((o) => (
                <label key={o.key} className="category-filter-item">
                  <input type="checkbox" checked={selectedSet.has(o.key)} onChange={() => toggle(o.key)} />
                  <span className="category-filter-item-label">{o.label}</span>
                  <span className="category-filter-item-count">{o.count}</span>
                </label>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
