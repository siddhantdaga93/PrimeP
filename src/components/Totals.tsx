import { money, rupees } from "../lib/format";
import type { Totals as TotalsType } from "../lib/pricing";

type Props = {
  totals: TotalsType;
  onAdditionalDiscount: (pct: number) => void;
};

export default function Totals({ totals, onAdditionalDiscount }: Props) {
  const hasDiscount = totals.additionalDiscountPct > 0;

  return (
    <div className="card totals">
      <h2>Totals</h2>
      <div className="t-row">
        <span>Sub Total</span>
        <span>{money(totals.subTotal)}</span>
      </div>

      {/* Negotiated on the whole quote, on top of the per-category discounts that
          are already applied line by line. */}
      <div className="t-row">
        <span>
          Additional discount{" "}
          <input
            type="number"
            min={0}
            max={100}
            step="0.01"
            className="disc-input"
            value={totals.additionalDiscountPct || ""}
            placeholder="0"
            onChange={(e) => onAdditionalDiscount(Number(e.target.value))}
          />
          %
        </span>
        <span>
          {hasDiscount ? `− ${money(totals.subTotal - totals.afterDiscount)}` : "—"}
        </span>
      </div>

      {hasDiscount && (
        <div className="t-row">
          <span>After discount</span>
          <span>{money(totals.afterDiscount)}</span>
        </div>
      )}

      <div className="t-row">
        <span>CGST @ 9%</span>
        <span>{money(totals.cgst)}</span>
      </div>
      <div className="t-row">
        <span>SGST @ 9%</span>
        <span>{money(totals.sgst)}</span>
      </div>
      {totals.roundOff !== 0 && (
        <div className="t-row">
          <span>Round off {totals.roundOff > 0 ? "(+)" : "(−)"}</span>
          <span>{money(Math.abs(totals.roundOff))}</span>
        </div>
      )}
      <div className="t-row grand">
        <span>Grand Total</span>
        <span>{rupees(totals.grandTotal)}</span>
      </div>
    </div>
  );
}
