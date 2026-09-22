import { useState } from "react";
import type { LineItem } from "../data/types";
import { netBasic, lineAmount } from "../lib/pricing";
import { money } from "../lib/format";
import NumberField from "./NumberField";

type SortKey = "category" | "description" | "price";

type Props = {
  lines: LineItem[];
  onUpdate: (id: string, patch: Partial<LineItem>) => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, beforeId: string | null) => void;
  onSort: (key: SortKey) => void;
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
}: Props) {
  // Native HTML5 drag-and-drop. The handle icon is what's actually draggable
  // (not the row), so grabbing an input to edit it never gets mistaken for a
  // drag gesture. draggedId tracks the row mid-drag so it can be dimmed, and
  // overId tracks the current drop target for the insertion-line highlight.
  const [draggedId, setDraggedId] = useState<string | null>(null);
  // undefined = nothing currently hovered; END_ZONE = the "move to end" row.
  const [overId, setOverId] = useState<string | typeof END_ZONE | undefined>(undefined);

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
      <div className="lines-table-head">
        <h2 style={{ margin: 0 }}>Line items</h2>
        <div className="sort-buttons">
          <span className="sort-label">Sort by</span>
          {SORT_OPTIONS.map((opt) => (
            <button key={opt.key} className="sort-btn" onClick={() => onSort(opt.key)}>
              {opt.label}
            </button>
          ))}
        </div>
      </div>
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
            {lines.map((row, i) => {
              const nb = netBasic(
                row.listPrice,
                row.unit,
                row.discountPct,
                row.priceUnitBasis,
                row.category,
                row.markupPct
              );
              const amount = lineAmount(row);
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
                  <td className="num">{i + 1}</td>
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
                        <option value="NOS">NOS</option>
                        <option value="MTR">MTR</option>
                        <option value="LENGTH">LENGTH</option>
                        <option value="LTR">LTR</option>
                      </select>
                    ) : (
                      row.unit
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
                      onChange={(e) =>
                        onUpdate(row.id, { discountPct: Number(e.target.value) })
                      }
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
                      onChange={(e) =>
                        onUpdate(row.id, { markupPct: Number(e.target.value) })
                      }
                    />
                  </td>
                  <td className="num">{money(nb)}</td>
                  <td className="num">{money(amount)}</td>
                  <td>
                    <button
                      className="danger"
                      title="Delete line"
                      onClick={() => onDelete(row.id)}
                    >
                      🗑
                    </button>
                  </td>
                </tr>
              );
            })}
            {/* A dedicated drop zone below the last row — otherwise there'd be no
                way to drag a line to the very end of the list. */}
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
    </div>
  );
}
