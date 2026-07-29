import { useState } from "react";
import type { LineItem, Section } from "../data/types";
import type { Customer } from "../state/quoteReducer";
import { lineAmount, netBasic, type Totals } from "../lib/pricing";
import { money, rupees } from "../lib/format";
import { COMPANIES, type CompanyKey } from "../lib/companies";

export type ResolvedTerms = {
  gst: string;
  freight: string;
  insurance: string;
  payment: string;
  delivery: string;
  inspection: string;
  unload: string; // "" prints no row
  validity: string; // "" prints no row
};

type Props = {
  company: CompanyKey;
  customer: Customer;
  sections: Section[];
  lines: LineItem[];
  totals: Totals;
  terms: ResolvedTerms;
  signatoryName: string;
  quoteNumber: string;
  /** Free-text note printed below the item table. Blank prints nothing. */
  notes?: string;
  /**
   * Lets the preview double as a light editor — fix a description, qty or a
   * custom line's price without leaving the print view. Omitted entirely on the
   * printed/PDF output already (the toolbar that flips into preview never prints),
   * and the inputs themselves are styled borderless under @media print as a second
   * guard, so what actually prints is unchanged either way.
   */
  onUpdateLine?: (id: string, patch: Partial<LineItem>) => void;
  onDeleteLine?: (id: string) => void;
};

const NUM_COLS = 6;

/** "10" not "10.00", but "7.5" kept — discounts are negotiated to odd figures. */
function formatPct(pct: number): string {
  return String(Number(pct.toFixed(2)));
}

function Logo({ src, fallback }: { src: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <div className="q-logo-fallback">{fallback}</div>;
  }
  return (
    <img
      key={src}
      className="q-logo"
      src={src}
      alt={fallback}
      onError={() => setFailed(true)}
    />
  );
}

export default function QuotationPrint({
  company,
  customer,
  sections,
  lines,
  totals,
  terms,
  signatoryName,
  quoteNumber,
  notes,
  onUpdateLine,
  onDeleteLine,
}: Props) {
  const info = COMPANIES[company];
  const orderedSections = sections.filter((s) =>
    lines.some((l) => l.sectionId === s.id)
  );

  const cityState = [customer.city, customer.state]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");
  const pincode = customer.pincode.trim();
  const cityStateLine = cityState && pincode ? `${cityState} - ${pincode}` : cityState || pincode;

  const kindAttnName = customer.kindAttnName.trim();
  const kindAttn = kindAttnName
    ? `${customer.kindAttnTitle ? customer.kindAttnTitle + ". " : ""}${kindAttnName}`
    : "";

  return (
    <div className="quotation">
      {/* Header */}
      <table className="q-table">
        <tbody>
          <tr>
            <td style={{ width: "150px", textAlign: "center", verticalAlign: "middle" }}>
              <Logo src={info.logoSrc} fallback={info.logoFallback} />
            </td>
            <td>
              <div className="q-company">{info.name}</div>
              {info.addressLines.map((l, i) => (
                <div className="q-addr" key={i}>
                  {l}
                </div>
              ))}
            </td>
          </tr>
          <tr>
            <td colSpan={2} className="q-title">
              {info.titleLine}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Meta block */}
      <table className="q-table q-meta">
        <tbody>
          <tr>
            <td style={{ width: "60%" }}>
              <div>
                <span className="lbl">M/S </span>
                {customer.name.replace(/^\s*m\/s[.\s]*/i, "")}
              </div>
              {customer.address && <div>{customer.address}</div>}
              {cityStateLine && <div>{cityStateLine}</div>}
              {customer.mobile && <div>MOB: {customer.mobile}</div>}
              {customer.gst && <div>GST: {customer.gst}</div>}
              {kindAttn && (
                <div>
                  <span className="lbl">Kind att: </span>
                  {kindAttn}
                </div>
              )}
            </td>
            <td>
              <div>
                <span className="lbl">Date : </span>
                {customer.date}
              </div>
              <div>
                <span className="lbl">Q N -- P I : </span>
                {quoteNumber}
              </div>
              <div>
                <span className="lbl">GST No : </span>
                {info.gstNo}
              </div>
              <div>
                <span className="lbl">PAN No : </span>
                {info.panNo}
              </div>
              <div>
                <span className="lbl">MSME No : </span>
                {info.msmeNo}
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Items */}
      <table className="q-table q-items">
        <thead>
          <tr>
            <th style={{ width: "48px" }}>Sl. No.</th>
            <th>DESCRIPTION</th>
            <th style={{ width: "62px" }}>QUANTITY</th>
            <th style={{ width: "52px" }}>UNIT</th>
            <th style={{ width: "90px" }}>Basic Price (₹)</th>
            <th style={{ width: "88px" }}>AMOUNT (₹)</th>
          </tr>
        </thead>
        <tbody>
          <tr className="spacer-row">
            <td colSpan={NUM_COLS}></td>
          </tr>
          {orderedSections.map((section) => {
            const rows = lines.filter((l) => l.sectionId === section.id);
            return (
              <SectionRows
                key={section.id}
                section={section}
                rows={rows}
                onUpdateLine={onUpdateLine}
                onDeleteLine={onDeleteLine}
              />
            );
          })}

          <tr className="spacer-row">
            <td colSpan={NUM_COLS}></td>
          </tr>

          {/* Totals — laid out as on the issued quote "Minimines Cleantech
              Solutions 64": sub total, the negotiated discount on its own row,
              GST on the discounted figure, then a round-off to a whole rupee. */}
          <tr className="q-totals">
            <td colSpan={NUM_COLS - 1} className="r">
              SUB TOTAL
            </td>
            <td className="r">{money(totals.subTotal)}</td>
          </tr>
          {totals.additionalDiscountPct > 0 && (
            <tr className="q-totals">
              <td colSpan={NUM_COLS - 1} className="r">
                AFTER {formatPct(totals.additionalDiscountPct)}% ADDITIONAL DISCOUNT
              </td>
              <td className="r">{money(totals.afterDiscount)}</td>
            </tr>
          )}
          <tr className="q-totals">
            <td colSpan={NUM_COLS - 1} className="r">
              CGST&nbsp;&nbsp;@ 9%
            </td>
            <td className="r">{money(totals.cgst)}</td>
          </tr>
          <tr className="q-totals">
            <td colSpan={NUM_COLS - 1} className="r">
              SGST&nbsp;&nbsp;@ 9%
            </td>
            <td className="r">{money(totals.sgst)}</td>
          </tr>
          {totals.roundOff !== 0 && (
            <tr className="q-totals">
              <td colSpan={NUM_COLS - 1} className="r">
                ROUND OFF({totals.roundOff > 0 ? "+" : "−"})
              </td>
              <td className="r">{money(Math.abs(totals.roundOff))}</td>
            </tr>
          )}
          <tr className="q-totals">
            <td colSpan={NUM_COLS - 1} className="r">
              GRAND TOTAL
            </td>
            <td className="r">{rupees(totals.grandTotal)}</td>
          </tr>
        </tbody>
      </table>

      {notes?.trim() && (
        <div className="q-note">
          <span className="lbl">Note: </span>
          {notes}
        </div>
      )}

      {/* Terms */}
      <table className="q-table q-terms" style={{ marginTop: "4px" }}>
        <tbody>
          <TermRow label="GST" value={terms.gst} />
          <TermRow label="FREIGHT" value={terms.freight} />
          <TermRow label="INSURANCE" value={terms.insurance} />
          <TermRow label="PAYMENT" value={terms.payment} />
          <TermRow label="DELIVERY" value={terms.delivery} />
          <TermRow label="INSPECTION" value={terms.inspection} />
          {terms.unload && <TermRow label="UNLOAD" value={terms.unload} />}
          {terms.validity && <TermRow label="VALIDITY" value={terms.validity} />}
        </tbody>
      </table>

      {/* Footer */}
      <table className="q-table q-foot" style={{ marginTop: "4px" }}>
        <tbody>
          <tr>
            <td style={{ width: "48%" }}>
              <div>{info.footerCompanyLine}</div>
              <div className="q-sign-name">{signatoryName}</div>
              <div>Authorised Signatory</div>
            </td>
            <td>
              <div className="lbl" style={{ fontWeight: "bold" }}>
                Bank details
              </div>
              <div className="q-bank-line">Name: {info.bank.name}</div>
              <div className="q-bank-line">Bank: {info.bank.bank}</div>
              <div className="q-bank-line">Branch: {info.bank.branch}</div>
              <div className="q-bank-line">A/C NO: {info.bank.acc}</div>
              <div className="q-bank-line">IFSC CODE: {info.bank.ifsc}</div>
            </td>
          </tr>
        </tbody>
      </table>

      {info.footerNote && (
        <div className="q-footnote">
          {info.footerNote.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function SectionRows({
  section,
  rows,
  onUpdateLine,
  onDeleteLine,
}: {
  section: Section;
  rows: LineItem[];
  onUpdateLine?: (id: string, patch: Partial<LineItem>) => void;
  onDeleteLine?: (id: string) => void;
}) {
  const editable = Boolean(onUpdateLine);
  return (
    <>
      {section.header && (
        <tr className="q-section">
          <td className="c">{section.letter}</td>
          <td colSpan={NUM_COLS - 1}>{section.header}</td>
        </tr>
      )}
      {rows.map((row, i) => (
        <tr key={row.id}>
          <td className="c">{i + 1}</td>
          <td className="desc-cell">
            {editable ? (
              <input
                className="q-edit q-edit-desc"
                value={row.description}
                onChange={(e) => onUpdateLine!(row.id, { description: e.target.value })}
              />
            ) : (
              row.description
            )}
          </td>
          <td className="c">
            {editable ? (
              <input
                type="number"
                min={1}
                step={1}
                className="q-edit q-edit-num"
                value={row.qty}
                onChange={(e) => onUpdateLine!(row.id, { qty: Number(e.target.value) })}
              />
            ) : (
              row.qty
            )}
          </td>
          <td className="c">
            {editable && row.isCustom ? (
              <select
                className="q-edit"
                value={row.unit}
                onChange={(e) =>
                  onUpdateLine!(row.id, { unit: e.target.value as LineItem["unit"] })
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
          <td className="r">
            {editable && row.isCustom ? (
              <input
                type="number"
                min={0}
                className="q-edit q-edit-num"
                value={row.listPrice}
                onChange={(e) => onUpdateLine!(row.id, { listPrice: Number(e.target.value) })}
              />
            ) : (
              money(netBasic(row.listPrice, row.unit, row.discountPct, row.priceUnitBasis, row.category))
            )}
          </td>
          <td className="r q-amount-cell">
            {money(lineAmount(row))}
            {onDeleteLine && (
              <button
                className="q-edit-delete no-print"
                title="Delete line"
                onClick={() => onDeleteLine(row.id)}
              >
                🗑
              </button>
            )}
          </td>
        </tr>
      ))}
    </>
  );
}

function TermRow({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td className="lbl">{label}</td>
      <td>{value}</td>
    </tr>
  );
}
