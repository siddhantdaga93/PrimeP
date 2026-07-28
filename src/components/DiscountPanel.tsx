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
        const touched = row.key in discountByCategory;
        return (
          <div className="disc-row" key={row.key}>
            <span className="label">{row.label}</span>
            <input
              type="number"
              min={0}
              max={100}
              value={touched ? discountByCategory[row.key] : ""}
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
