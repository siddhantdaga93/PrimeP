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
          {rows.map((row) => {
            const set = discountByCategory[row.key];
            const own =
              set === undefined
                ? 0
                : lines.filter(
                    (l) => l.category === row.key && (l.discountPct !== set || l.markupPct > 0)
                  ).length;
            return (
              <div className="disc-row" key={row.key}>
                <span className="label">
                  {row.label}
                  <span className="disc-count">
                    {row.count} {row.count === 1 ? "line" : "lines"}
                    {own > 0 && ` · ${own} set separately`}
                  </span>
                </span>
                <span className="disc-input">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    // A 0% discount reads as blank, same as one never set.
                    value={set || ""}
                    placeholder="0"
                    onChange={(e) => onCategoryDiscount(row.key, Number(e.target.value))}
                    aria-label={`${row.label} discount %`}
                  />
                  %
                </span>
              </div>
            );
          })}
          <p className="disc-help">
            Applies to every line in the category. Change a line&apos;s Disc % in the table to
            give just that line a different discount.
          </p>
        </>
      )}
    </div>
  );
}
