import type { LineItem } from "../data/types";
import { categoryListLabel } from "../data/categoryConfig";
import { distinctLineCategories } from "../lib/lineFilters";

type Props = {
  lines: LineItem[];
  discountByCategory: Record<string, number>;
  onCategoryDiscount: (category: string, pct: number) => void;
};

/**
 * One discount for a whole category: setting it here gives every line in
 * that category the same Disc %. A line's own Disc % in the table can still
 * be changed afterwards — that changes that line only, and is noted here.
 */
export default function DiscountPanel({ lines, discountByCategory, onCategoryDiscount }: Props) {
  const rows = distinctLineCategories(lines, categoryListLabel);

  return (
    <div className="card">
      <h2>Discount by category</h2>
      {rows.length === 0 ? (
        <div className="empty-hint" style={{ padding: 8 }}>
          Add lines to set a discount for a whole category.
        </div>
      ) : (
        <>
          {/* Same table, cells and inputs as Line items, so the two read as one
              design. */}
          <table className="lines-table disc-table">
            <thead>
              <tr>
                <th>Category</th>
                <th className="num">Disc %</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const set = discountByCategory[row.key];
                const own =
                  set === undefined
                    ? 0
                    : lines.filter(
                        (l) => l.category === row.key && (l.discountPct !== set || l.markupPct > 0)
                      ).length;
                return (
                  <tr key={row.key}>
                    <td>
                      {row.label}{" "}
                      <span className="disc-count">
                        ({row.count} {row.count === 1 ? "item" : "items"})
                      </span>
                      {own > 0 && <div className="disc-own">{own} changed on the line</div>}
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        className="disc"
                        // A 0% discount reads as blank, same as one never set.
                        value={set || ""}
                        placeholder="0"
                        onChange={(e) => onCategoryDiscount(row.key, Number(e.target.value))}
                        aria-label={`${row.label} discount %`}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="disc-help">Applies to all lines in a category. A line&apos;s own Disc % overrides it.</p>
        </>
      )}
    </div>
  );
}
