import type { LineItem, Section } from "../data/types";
import { netBasic, lineAmount } from "../lib/pricing";
import { money } from "../lib/format";

type Props = {
  sections: Section[];
  lines: LineItem[];
  discountByCategory: Record<string, number>;
  onUpdate: (id: string, patch: Partial<LineItem>) => void;
  onDelete: (id: string) => void;
  onSectionHeader: (id: string, header: string) => void;
};

export default function LinesTable({
  sections,
  lines,
  discountByCategory,
  onUpdate,
  onDelete,
  onSectionHeader,
}: Props) {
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

  const orderedSections = sections.filter((s) =>
    lines.some((l) => l.sectionId === s.id)
  );

  return (
    <div className="card">
      <h2>Line items</h2>
      <div style={{ overflowX: "auto" }}>
        <table className="lines-table">
          <thead>
            <tr>
              <th style={{ width: 30 }}>#</th>
              <th>Description</th>
              <th className="num">Qty</th>
              <th>Unit</th>
              <th className="num">List price (₹)</th>
              <th className="num">Disc %</th>
              <th className="num">Net Basic (₹)</th>
              <th className="num">Amount (₹)</th>
              <th style={{ width: 30 }}></th>
            </tr>
          </thead>
          <tbody>
            {orderedSections.map((section) => {
              const rows = lines.filter((l) => l.sectionId === section.id);
              return (
                <SectionGroup
                  key={section.id}
                  section={section}
                  rows={rows}
                  discountByCategory={discountByCategory}
                  onUpdate={onUpdate}
                  onDelete={onDelete}
                  onSectionHeader={onSectionHeader}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SectionGroup({
  section,
  rows,
  discountByCategory,
  onUpdate,
  onDelete,
  onSectionHeader,
}: {
  section: Section;
  rows: LineItem[];
  discountByCategory: Props["discountByCategory"];
  onUpdate: Props["onUpdate"];
  onDelete: Props["onDelete"];
  onSectionHeader: Props["onSectionHeader"];
}) {
  return (
    <>
      <tr className="section-row">
        <td>{section.letter && <span className="letter">{section.letter}</span>}</td>
        <td colSpan={8}>
          <input
            value={section.header}
            onChange={(e) => onSectionHeader(section.id, e.target.value)}
            placeholder="Section header (printed above these items)"
          />
        </td>
      </tr>
      {rows.map((row, i) => {
        const nb = netBasic(
          row.listPrice,
          row.unit,
          row.discountPct,
          row.priceUnitBasis,
          row.category
        );
        const amount = lineAmount(row);
        return (
          <tr key={row.id}>
            <td className="num">{i + 1}</td>
            <td>
              {row.isCustom ? (
                <input
                  value={row.description}
                  onChange={(e) => onUpdate(row.id, { description: e.target.value })}
                  placeholder="Item description"
                  style={{ minWidth: 200 }}
                />
              ) : (
                row.description
              )}
            </td>
            <td className="num">
              <input
                type="number"
                min={1}
                step={1}
                className="qty"
                value={row.qty}
                onChange={(e) => onUpdate(row.id, { qty: Number(e.target.value) })}
              />
            </td>
            <td>
              {row.isCustom ? (
                <select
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
                <input
                  type="number"
                  min={0}
                  className="price"
                  value={row.listPrice}
                  onChange={(e) => onUpdate(row.id, { listPrice: Number(e.target.value) })}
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
                value={row.category in discountByCategory ? row.discountPct : ""}
                placeholder="0"
                onChange={(e) => onUpdate(row.id, { discountPct: Number(e.target.value) })}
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
    </>
  );
}
