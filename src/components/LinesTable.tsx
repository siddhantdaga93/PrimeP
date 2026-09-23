import { useEffect, useMemo, useState } from "react";
import type { LineItem } from "../data/types";
import { money } from "../lib/format";
import { UNIT_OPTION_LABEL, UNIT_ORDER } from "../lib/units";
import { categoryListLabel } from "../data/categoryConfig";
import {
  applyLineFilters,
  distinctLineCategories,
  activeLineFilterCount,
  NO_LINE_FILTERS,
  type LineFilters,
} from "../lib/lineFilters";
import CategoryFilter from "./CategoryFilter";
import NumberField from "./NumberField";

type SortKey = "category" | "description" | "price";

type Props = {
  lines: LineItem[];
  onUpdate: (id: string, patch: Partial<LineItem>) => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, beforeId: string | null) => void;
  onSort: (key: SortKey) => void;
  // Filter state is lifted to the parent (not local to this component) so it
  // survives a trip through the Preview screen and back — LinesTable itself
  // unmounts whenever the app switches to `mode === "preview"`, which would
  // otherwise silently reset a rep's filter every time they check the total.
  filters: LineFilters;
  onFiltersChange: (filters: LineFilters) => void;
};

const END_ZONE = Symbol("end-zone");

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "category", label: "Category" },
  { key: "description", label: "A–Z" },
  { key: "price", label: "Price" },
];

export default function LinesTable({
  lines,
  onUpdate,
  onDelete,
  onReorder,
  onSort,
  filters,
  onFiltersChange,
}: Props) {
  // Native HTML5 drag-and-drop. The handle icon is what's actually draggable
  // (not the row), so grabbing an input to edit it never gets mistaken for a
  // drag gesture. draggedId tracks the row mid-drag so it can be dimmed, and
  // overId tracks the current drop target for the insertion-line highlight.
  const [draggedId, setDraggedId] = useState<string | null>(null);
  // undefined = nothing currently hovered; END_ZONE = the "move to end" row.
  const [overId, setOverId] = useState<string | typeof END_ZONE | undefined>(undefined);

  // Categories present in the quote's current lines — recomputed as lines are
  // added or removed, so the checklist only ever offers what's actually here.
  const categoryOptions = useMemo(() => distinctLineCategories(lines, categoryListLabel), [lines]);

  // A selected category can outlive its last matching line — e.g. the rep
  // deletes the only "PP Saddle" line while that category is still ticked in
  // the filter. Left alone, the checklist (built from categoryOptions) would
  // quietly drop the checkbox for it while the "N categories" count and the
  // active-filter badge kept counting it, so the rep would have no way to see
  // — or untick — a selection that no longer does anything. Pruning it here
  // keeps what's selected always a subset of what's actually choosable.
  useEffect(() => {
    if (filters.categories.length === 0) return;
    const present = new Set(lines.map((l) => l.category));
    const pruned = filters.categories.filter((key) => present.has(key));
    if (pruned.length !== filters.categories.length) {
      onFiltersChange({ ...filters, categories: pruned });
    }
  }, [lines, filters, onFiltersChange]);

  // Filtering only changes what's rendered in this table — never state.lines
  // itself. Totals, the printed quote, the saved payload and the draft all
  // read the full, unfiltered line list directly (see App.tsx), so a rep
  // narrowing this view down to "Elbow" can never hide a line from the total.
  const visibleLines = useMemo(() => applyLineFilters(lines, filters), [lines, filters]);

  // Every line's position in the FULL quote, independent of what's filtered
  // into view — so the "#" column always matches the number that line prints
  // under, rather than renumbering to its position within a filtered subset.
  const lineNumber = useMemo(() => {
    const map = new Map<string, number>();
    lines.forEach((line, i) => map.set(line.id, i + 1));
    return map;
  }, [lines]);

  const activeCount = activeLineFilterCount(filters);

  if (lines.length === 0) {
    return (
      <div className="card">
        <h2>Line items</h2>
        <div className="empty-hint">
          <div className="empty-icon">🧾</div>
          No lines yet. Use “Add line” above to build the quotation.
        </div>
      </div>
    );
  }

  function handleDrop(beforeId: string | null) {
    if (draggedId) onReorder(draggedId, beforeId);
    setDraggedId(null);
    setOverId(undefined);
  }

  return (
    <div className="card">
      {/* One toolbar row: the title and line count on the left; filtering
          (a view only — the quote always keeps every line) and Sort by (which
          really reorders the quote) on the right, in the same button style. */}
      <div className="lines-table-head">
        <div className="lines-title">
          <h2 style={{ margin: 0 }}>Line items</h2>
          <span className="lines-filter-count">
            {visibleLines.length === lines.length
              ? `${lines.length} line${lines.length === 1 ? "" : "s"}`
              : `Showing ${visibleLines.length} of ${lines.length}`}
          </span>
        </div>
        <div className="lines-tools">
          <div className="sort-buttons">
            <span className="sort-label">Filter</span>
            <div className="lines-search-wrap">
              <span className="lines-search-icon" aria-hidden="true">
                🔍
              </span>
              <input
                className="lines-search"
                type="text"
                placeholder="Search description…"
                value={filters.search}
                onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
                onKeyDown={(e) => {
                  // Escape clears the search text.
                  if (e.key === "Escape" && filters.search) {
                    e.stopPropagation();
                    onFiltersChange({ ...filters, search: "" });
                  }
                }}
              />
              {filters.search && (
                <button
                  type="button"
                  className="lines-search-clear"
                  title="Clear search"
                  onClick={() => onFiltersChange({ ...filters, search: "" })}
                >
                  ✕
                </button>
              )}
            </div>
            <CategoryFilter
              options={categoryOptions}
              selected={filters.categories}
              onChange={(categories) => onFiltersChange({ ...filters, categories })}
            />
            {/* Only offered when something is actually hidden. */}
            {activeCount > 0 && (
              <button className="sort-btn lines-clear" onClick={() => onFiltersChange(NO_LINE_FILTERS)}>
                ✕ Clear
              </button>
            )}
          </div>
          <span className="lines-tools-divider" aria-hidden="true" />
          <div className="sort-buttons">
            <span className="sort-label">Sort by</span>
            {SORT_OPTIONS.map((opt) => (
              <button key={opt.key} className="sort-btn" onClick={() => onSort(opt.key)}>
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {visibleLines.length === 0 ? (
        <div className="empty-hint">
          <div className="empty-icon">🔍</div>
          No lines match these filters.
          {/* The way out, offered right where the rep is looking. */}
          <div style={{ marginTop: 10 }}>
            <button className="clear-chip" onClick={() => onFiltersChange(NO_LINE_FILTERS)}>
              ✕ Clear filters
            </button>
          </div>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="lines-table">
            <thead>
              <tr>
                <th style={{ width: 22 }}></th>
                <th style={{ width: 30 }}>#</th>
                <th>Description</th>
                <th className="num">Qty</th>
                <th>Unit</th>
                <th className="num">List (₹)</th>
                <th className="num">Disc %</th>
                <th className="num">Markup %</th>
                <th className="num">Disc. Price (₹)</th>
                <th className="num">Amount (₹)</th>
                <th style={{ width: 30 }}></th>
              </tr>
            </thead>
            <tbody>
              {visibleLines.map((row) => {
                // Guaranteed present — every row here came from `lines`, which is
                // exactly what lineNumber was built from. The fallback is dead
                // code that only fires if that invariant is ever broken, and
                // shows an obviously-wrong 0 rather than a number that looks real.
                const num = lineNumber.get(row.id) ?? 0;
                return (
                  <tr
                    key={row.id}
                    className={
                      (draggedId === row.id ? "dragging " : "") +
                      (overId === row.id && draggedId !== row.id ? "drag-over" : "")
                    }
                    onDragOver={(e) => {
                      if (!draggedId) return;
                      e.preventDefault();
                      if (overId !== row.id) setOverId(row.id);
                    }}
                    onDragLeave={() => setOverId((cur) => (cur === row.id ? undefined : cur))}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDrop(row.id);
                    }}
                  >
                    <td
                      className="drag-handle"
                      draggable
                      title="Drag to reorder"
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        setDraggedId(row.id);
                      }}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setOverId(undefined);
                      }}
                    >
                      ⠿
                    </td>
                    <td className="num">{num}</td>
                    <td className="desc-cell">
                      {row.isCustom ? (
                        <input
                          value={row.description}
                          onChange={(e) => onUpdate(row.id, { description: e.target.value })}
                          placeholder="Item description"
                        />
                      ) : (
                        row.description
                      )}
                    </td>
                    <td className="num">
                      <NumberField
                        min={1}
                        step={1}
                        className="qty"
                        value={row.qty}
                        onCommit={(qty) => onUpdate(row.id, { qty })}
                      />
                    </td>
                    <td>
                      {row.isCustom ? (
                        <select
                          className="unit-select"
                          value={row.unit}
                          onChange={(e) =>
                            onUpdate(row.id, { unit: e.target.value as LineItem["unit"] })
                          }
                        >
                          {UNIT_ORDER.map((u) => (
                            <option key={u} value={u}>
                              {UNIT_OPTION_LABEL[u]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        row.unitLabel
                      )}
                    </td>
                    <td className="num">
                      {row.isCustom ? (
                        <NumberField
                          min={0}
                          step="any"
                          className="price"
                          value={row.listPrice}
                          onCommit={(listPrice) => onUpdate(row.id, { listPrice })}
                        />
                      ) : (
                        money(row.listPrice)
                      )}
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        className="disc"
                        title="This line's own discount — set individually, never shared with other lines in its category. Setting this clears this line's markup."
                        // 0% displays the same as untouched. The underlying
                        // data still distinguishes "never touched" from
                        // "explicitly set to 0" — this only changes how the
                        // input displays it.
                        value={row.discountPct || ""}
                        placeholder="0"
                        onChange={(e) => onUpdate(row.id, { discountPct: Number(e.target.value) })}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        className="markup"
                        title="Adds to List instead of taking off it — for a line priced from someone else's cost. Setting this clears this line's own discount."
                        // 0% displays the same as untouched — same reasoning as Disc %.
                        value={row.markupPct || ""}
                        placeholder="0"
                        onChange={(e) => onUpdate(row.id, { markupPct: Number(e.target.value) })}
                      />
                    </td>
                    <td className="num">{money(row.discPrice)}</td>
                    <td className="num">{money(row.amount)}</td>
                    <td>
                      <button className="danger" title="Delete line" onClick={() => onDelete(row.id)}>
                        🗑
                      </button>
                    </td>
                  </tr>
                );
              })}
              {/* A dedicated drop zone below the last row — otherwise there'd be no
                  way to drag a line to the very end of the list. Always the end of
                  the FULL quote, same as a null beforeId always has, regardless of
                  what's currently filtered into view. */}
              {draggedId && (
                <tr
                  className={"drop-end-row" + (overId === END_ZONE ? " drag-over" : "")}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (overId !== END_ZONE) setOverId(END_ZONE);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDrop(null);
                  }}
                >
                  <td colSpan={10}>Drop here to move to the end</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
