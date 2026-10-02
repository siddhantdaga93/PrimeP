import type { LineItem } from "../data/types";
import { categoryListLabel } from "../data/categoryConfig";
import { discountGroupKey, distinctDiscountGroups } from "../lib/discountGroups";

type Props = {
  lines: LineItem[];
  discountByCategory: Record<string, number>;
  markupByCategory: Record<string, number>;
  onCategoryDiscount: (group: string, pct: number) => void;
  onCategoryMarkup: (group: string, pct: number) => void;
};

/**
 * One discount (or markup) for a whole group: setting it gives every line in
 * that group the same Disc % or Markup %, never both at once — same rule a
 * single line follows. A line's own Disc %/Markup % in the table can still
 * be changed afterwards — that changes that line only, and is noted here.
 *
 * "Group" rather than "category": a catalogue line groups by its real
 * category, but every custom/trading line shares one category
 * (CUSTOM_SECTION_ID), so those group instead by the first word of their own
 * description (see discountGroups.ts) — an "FRP ..." line and a "PPC ..."
 * line get their own buckets instead of one shared "Custom" bucket meaning
 * nothing.
 */
export default function DiscountPanel({
  lines,
  discountByCategory,
  markupByCategory,
  onCategoryDiscount,
  onCategoryMarkup,
}: Props) {
  const rows = distinctDiscountGroups(lines, categoryListLabel);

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
                <th className="num">Markup %</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const setDiscount = discountByCategory[row.key];
                const setMarkup = markupByCategory[row.key];
                const own = lines.filter((l) => discountGroupKey(l) === row.key);
                const ownDiscountChanged =
                  setDiscount === undefined
                    ? 0
                    : own.filter((l) => l.discountPct !== setDiscount || l.markupPct > 0).length;
                const ownMarkupChanged =
                  setMarkup === undefined
                    ? 0
                    : own.filter((l) => l.markupPct !== setMarkup || l.discountPct > 0).length;
                return (
                  <tr key={row.key}>
                    <td>
                      {row.label}{" "}
                      <span className="disc-count">
                        ({row.count} {row.count === 1 ? "item" : "items"})
                      </span>
                      {ownDiscountChanged > 0 && (
                        <div className="disc-own">{ownDiscountChanged} changed on the line</div>
                      )}
                      {ownMarkupChanged > 0 && (
                        <div className="disc-own">{ownMarkupChanged} changed on the line</div>
                      )}
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        className="disc"
                        // A 0% discount reads as blank, same as one never set.
                        value={setDiscount || ""}
                        placeholder="0"
                        onChange={(e) => onCategoryDiscount(row.key, Number(e.target.value))}
                        aria-label={`${row.label} discount %`}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        className="markup"
                        value={setMarkup || ""}
                        placeholder="0"
                        onChange={(e) => onCategoryMarkup(row.key, Number(e.target.value))}
                        aria-label={`${row.label} markup %`}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <ul className="disc-help">
            <li>Applies to every line in a category.</li>
            <li>A line&apos;s own Disc % or Markup % overrides it.</li>
          </ul>
        </>
      )}
    </div>
  );
}
