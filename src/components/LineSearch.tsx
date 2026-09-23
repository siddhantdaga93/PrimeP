// The Line items table's one filter box. Typing narrows the table to lines
// whose description contains the text; the dropdown underneath lists the
// quote's categories that match what's typed, to tick one or several (the
// Excel-AutoFilter behaviour reps asked for). Ticked categories sit in the box
// as tags. It only changes what the table shows — the quote keeps every line.
import { useEffect, useMemo, useRef, useState } from "react";
import type { CategoryOption, LineFilters } from "../lib/lineFilters";

type Props = {
  /** Categories present in the quote's current lines — never the full catalogue. */
  options: CategoryOption[];
  filters: LineFilters;
  onChange: (next: LineFilters) => void;
};

export default function LineSearch({ options, filters, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const selectedSet = useMemo(() => new Set(filters.categories), [filters.categories]);
  const labelOf = (key: string) => options.find((o) => o.key === key)?.label ?? key;

  // Categories matching the typed text (all of them while the box is empty).
  const matches = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, filters.search]);

  useEffect(() => setActive(0), [filters.search, open]);

  function toggle(key: string) {
    const categories = selectedSet.has(key)
      ? filters.categories.filter((k) => k !== key)
      : [...filters.categories, key];
    // The text was typed to find the category; once it's picked, the text has
    // done its job and would otherwise go on narrowing the descriptions.
    onChange({ categories, search: selectedSet.has(key) ? filters.search : "" });
    inputRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, matches.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && open && matches[active]) {
      e.preventDefault();
      toggle(matches[active].key);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      if (open) setOpen(false);
      else if (filters.search) onChange({ ...filters, search: "" });
    } else if (e.key === "Backspace" && !filters.search && filters.categories.length > 0) {
      onChange({ ...filters, categories: filters.categories.slice(0, -1) });
    }
  }

  const hasAnything = filters.search !== "" || filters.categories.length > 0;

  return (
    <div className="line-search" ref={wrapRef}>
      <div
        className={"line-search-box" + (open ? " is-open" : "")}
        onClick={() => {
          inputRef.current?.focus();
          setOpen(true);
        }}
      >
        <span className="line-search-icon" aria-hidden="true">
          🔍
        </span>
        {filters.categories.map((key) => (
          <span className="line-search-tag" key={key}>
            {labelOf(key)}
            <button
              type="button"
              title={`Remove ${labelOf(key)}`}
              onClick={(e) => {
                e.stopPropagation();
                toggle(key);
              }}
            >
              ✕
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          placeholder={filters.categories.length ? "Search more…" : "Search items or category…"}
          value={filters.search}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange({ ...filters, search: e.target.value });
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          aria-label="Search line items or pick a category"
        />
        {hasAnything && (
          <button
            type="button"
            className="line-search-clear"
            title="Clear filter"
            onClick={(e) => {
              e.stopPropagation();
              onChange({ categories: [], search: "" });
            }}
          >
            ✕
          </button>
        )}
        {/* Signals there's a dropdown here, same as any other select on the
            page — without it this read as a plain search box, and reps didn't
            realise clicking it opened a category picker. Same chevron
            .filter-chip uses (a CSS border, not a text glyph, which rendered
            too small and blurry at this size to read as an arrow at all). */}
        <span className={"line-search-caret" + (open ? " is-open" : "")} aria-hidden="true" />
      </div>

      {open && options.length > 0 && (
        <div className="line-search-menu" role="listbox">
          <div className="line-search-menu-head">
            {filters.search.trim() ? "Categories matching" : "Categories in this quote"}
          </div>
          {matches.length === 0 ? (
            <div className="category-filter-empty">
              No category matches — showing items containing “{filters.search.trim()}”.
            </div>
          ) : (
            <div className="category-filter-list">
              {matches.map((o, i) => (
                <label
                  key={o.key}
                  className={"category-filter-item" + (i === active ? " is-active" : "")}
                  onMouseEnter={() => setActive(i)}
                >
                  <input
                    type="checkbox"
                    checked={selectedSet.has(o.key)}
                    onChange={() => toggle(o.key)}
                  />
                  <span className="category-filter-item-label">{o.label}</span>
                  <span className="category-filter-item-count">{o.count}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
