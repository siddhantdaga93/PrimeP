import type { LineItem } from "../data/types";
import { categoryLabel } from "../data/categoryConfig";
import { categoriesInQuote, CUSTOM_SECTION_ID } from "../state/quoteReducer";

type Props = {
  lines: LineItem[];
  discountByCategory: Record<string, number>;
  onCategoryDiscount: (category: string, pct: number) => void;
};

const CUSTOM_LABEL = "Custom / Additional Items";

export default function DiscountPanel({
  lines,
  discountByCategory,
  onCategoryDiscount,
}: Props) {
  const categories = categoriesInQuote(lines);
  const hasCustom = lines.some((l) => l.isCustom);

  // The Custom pseudo-category appears once, only when custom lines exist.
  const rows: { key: string; label: string }[] = categories.map((c) => ({
    key: c,
    label: categoryLabel(c),
  }));
  if (hasCustom) rows.push({ key: CUSTOM_SECTION_ID, label: CUSTOM_LABEL });

  if (rows.length === 0) {
    return (
      <div className="card">
        <h2>Discounts</h2>
        <div className="empty-hint" style={{ padding: 8 }}>
          Add lines to set category discounts.
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>Discounts</h2>
      {rows.map((row) => {
        // A 0% discount reads as "blank" here, same as an untouched category —
        // there's no practical difference between the two to a rep looking at
        // the form, and showing "0" as a real (non-placeholder) value made a
        // handful of categories look permanently filled in when they weren't
        // meant to be. The distinction between "never touched" and "explicitly
        // set to 0" is still preserved in discountByCategory itself (that's
        // what a saved quote's fidelity depends on) — this only changes how
        // the input displays it.
        const value = discountByCategory[row.key];
        return (
          <div className="disc-row" key={row.key}>
            <span className="label">{row.label}</span>
            <input
              type="number"
              min={0}
              max={100}
              value={value || ""}
              placeholder="0"
              onChange={(e) => onCategoryDiscount(row.key, Number(e.target.value))}
              aria-label={`${row.label} discount %`}
            />
          </div>
        );
      })}
      <p style={{ fontSize: 11, color: "var(--muted)", margin: "10px 0 0" }}>
        One discount applies to every product in a category — set it here or on any
        line in the table.
      </p>
    </div>
  );
}
