import { money, rupees } from "../lib/format";
import type { Totals as TotalsType } from "../lib/pricing";

export default function Totals({ totals }: { totals: TotalsType }) {
  return (
    <div className="card totals">
      <h2>Totals</h2>
      <div className="t-row">
        <span>Sub Total</span>
        <span>{money(totals.subTotal)}</span>
      </div>
      <div className="t-row">
        <span>CGST @ 9%</span>
        <span>{money(totals.cgst)}</span>
      </div>
      <div className="t-row">
        <span>SGST @ 9%</span>
        <span>{money(totals.sgst)}</span>
      </div>
      <div className="t-row grand">
        <span>Grand Total</span>
        <span>{rupees(totals.grandTotal)}</span>
      </div>
    </div>
  );
}
