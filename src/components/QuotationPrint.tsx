import { useState } from "react";
import type { ReactNode } from "react";
import type { LineItem } from "../data/types";
import type { Customer } from "../state/quoteReducer";
import type { Totals } from "../lib/pricing";
import { money, rupees } from "../lib/format";
import type { CompanyInfo } from "../lib/companies";
import { UNIT_OPTION_LABEL, UNIT_ORDER } from "../lib/units";
import { printedQuoteNumber } from "../lib/revision";
import { tidyKindAttn, titleCaps } from "../lib/kindAttn";
import { DOCUMENT_WORDING, LEGACY_NUMBER_LABEL, type DocumentType } from "../lib/documentType";
import NumberField from "./NumberField";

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

// Everything this prints is passed in as stored — figures, totals and the
// letterhead. Nothing is calculated here, so a saved quote prints exactly as
// it was issued.
type Props = {
  /** Company name, addresses, GST/PAN/MSME and bank, as issued. */
  letterhead: CompanyInfo;
  customer: Customer;
  lines: LineItem[];
  totals: Totals;
  terms: ResolvedTerms;
  signatoryName: string;
  quoteNumber: string;
  /**
   * Quotation or proforma invoice. null/absent = issued before the choice
   * existed: the letterhead's original combined title and label are kept, so
   * an old document reprints exactly as it was sent.
   */
  docType?: DocumentType | null;
  /**
   * Issued before the current print layout (see PRINT_LAYOUT): printed exactly
   * as it was sent. A past quote is the record of what the customer received.
   */
  legacyLayout?: boolean;
  /** Free-text note printed below the item table. Blank prints nothing. */
  notes?: string;
  /**
   * Lets the preview double as a light editor — fix a description, qty or a
   * custom line's unit without leaving the print view. The controls are
   * screen-only: every editable cell also carries its value as plain text,
   * and only that prints (.q-screen-only / .q-print-only in index.css).
   */
  onUpdateLine?: (id: string, patch: Partial<LineItem>) => void;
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
  letterhead,
  customer,
  lines,
  totals,
  terms,
  signatoryName,
  quoteNumber,
  docType = null,
  legacyLayout = false,
  notes,
  onUpdateLine,
}: Props) {
  const info = letterhead;

  const cityState = [customer.city, customer.state]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");
  const pincode = customer.pincode.trim();
  const cityStateLine = cityState && pincode ? `${cityState} - ${pincode}` : cityState || pincode;

  const companyName = customer.name.replace(/^\s*m\/s[.\s]*/i, "").trim();
  // Layout 2 also never says the title twice ("Mr. MR VISHAL"): a title typed into the
  // name is moved to the title. A quote issued before that prints exactly as sent.
  const contact = legacyLayout ? customer : tidyKindAttn(customer);
  const kindAttnName = contact.kindAttnName.trim();
  const kindAttn = kindAttnName
    ? `${
        contact.kindAttnTitle
          ? // Layout 2 prints the title in capitals like the rest of the quote; a quote
            // issued before that keeps the "Mr." it went out with.
            (legacyLayout ? contact.kindAttnTitle : titleCaps(contact.kindAttnTitle)) + ". "
          : ""
      }${kindAttnName}`
    : "";
  const kindAttnBlock = kindAttn ? (
    <div>
      <span className="lbl">KIND ATT: </span>
      {kindAttn}
    </div>
  ) : null;

  // Built as a list rather than inline JSX so a note (below) can attach a single
  // cell spanning every one of these rows — same set of lines as before, laid
  // out as on the issued quote "Minimines Cleantech Solutions 64": sub total,
  // the negotiated discount on its own row, GST on the discounted figure, then
  // a round-off to a whole rupee.
  const totalRows: { label: ReactNode; value: string }[] = [
    { label: "SUB TOTAL", value: money(totals.subTotal) },
    ...(totals.additionalDiscountPct > 0
      ? [
          {
            label: `AFTER ${formatPct(totals.additionalDiscountPct)}% ADDITIONAL DISCOUNT`,
            value: money(totals.afterDiscount),
          },
        ]
      : []),
    { label: <>CGST&nbsp;&nbsp;@ 9%</>, value: money(totals.cgst) },
    { label: <>SGST&nbsp;&nbsp;@ 9%</>, value: money(totals.sgst) },
    ...(totals.roundOff !== 0
      ? [
          {
            label: `ROUND OFF (${totals.roundOff > 0 ? "+" : "−"})`,
            value: money(Math.abs(totals.roundOff)),
          },
        ]
      : []),
    { label: "GRAND TOTAL", value: rupees(totals.grandTotal) },
  ];
  const hasNote = Boolean(notes?.trim());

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
              {docType ? DOCUMENT_WORDING[docType].printTitle : info.titleLine}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Meta block */}
      <table className="q-table q-meta">
        <tbody>
          <tr>
            <td style={{ width: "60%" }}>
              {legacyLayout ? (
                <div>
                  <span className="lbl">M/S </span>
                  {customer.name.replace(/^\s*m\/s[.\s]*/i, "")}
                </div>
              ) : (
                /* No company typed, no "M/S" either: a lone label reads as a mistake. */
                companyName && (
                  <div>
                    <span className="lbl">M/S </span>
                    {companyName}
                  </div>
                )
              )}
              {!legacyLayout && kindAttnBlock}
              {customer.address && <div>{customer.address}</div>}
              {cityStateLine && <div>{cityStateLine}</div>}
              {customer.mobile && <div>MOB: {customer.mobile}</div>}
              {customer.gst && <div>GST: {customer.gst}</div>}
              {legacyLayout && kindAttnBlock}
            </td>
            <td>
              <div>
                <span className="lbl">DATE : </span>
                {customer.date}
              </div>
              <div>
                <span className="lbl">
                  {docType ? DOCUMENT_WORDING[docType].numberLabel : LEGACY_NUMBER_LABEL}{" "}
                </span>
                {/* "REVISED 3" in the archive; the customer just sees REVISED. */}
                {printedQuoteNumber(quoteNumber)}
              </div>
              <div>
                <span className="lbl">GST NO : </span>
                {info.gstNo}
              </div>
              <div>
                <span className="lbl">PAN NO : </span>
                {info.panNo}
              </div>
              <div>
                <span className="lbl">MSME NO : </span>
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
            <th style={{ width: "48px" }}>SL. NO.</th>
            <th>DESCRIPTION</th>
            <th style={{ width: "62px" }}>QUANTITY</th>
            <th style={{ width: "52px" }}>UNIT</th>
            {/* This column has always shown the price *after* discount (see the
                stored discPrice below) — "Basic" only ever meant "before GST",
                which the CGST/SGST rows further down make plain enough on
                their own. Reads the same as the editor's own "Disc. Price
                (₹)" column for this identical number, on every company's
                letterhead — this table is shared by all of them. */}
            <th style={{ width: "90px" }}>DISC. PRICE (₹)</th>
            <th style={{ width: "88px" }}>AMOUNT (₹)</th>
          </tr>
        </thead>
        <tbody>
          <tr className="spacer-row">
            <td colSpan={NUM_COLS}></td>
          </tr>
          {lines.map((row, i) => (
            <ItemRow
              key={row.id}
              row={row}
              slNo={i + 1}
              onUpdateLine={onUpdateLine}
            />
          ))}

          <tr className="spacer-row">
            <td colSpan={NUM_COLS}></td>
          </tr>
        </tbody>

        {/* A second <tbody> — a table may legally have more than one — purely so
            print pagination can be told to keep the totals block together as one
            unit (see .q-totals-body under @media print). Per-row `break-inside:
            avoid` on individual totals <tr>s (kept below) stops a single row from
            being sliced, but says nothing about a break landing *between* two of
            them; with a note attached, that gap would fall inside the rowSpan
            note cell that visually stretches across every totals row, which
            browsers render as a broken/duplicated box rather than a clean
            continuation. Grouping the whole row-set into its own tbody gives the
            print engine one atomic thing to place, so it moves as a whole. */}
        <tbody className="q-totals-body">
          {/* Every totals row keeps the same leading two columns (Sl. No. +
              Description) as its own cell, so the vertical rule that ends
              that cell — the one right before Quantity in the items grid
              above — carries straight down through the whole totals block
              instead of stopping dead at the last item row. With a note, row
              0's cell there stretches down over every row after it (rowSpan)
              to hold the note text; without one, each row gets its own empty
              copy of that same cell so the line still continues. */}
          {totalRows.map((t, i) => (
            <tr className={hasNote ? "q-totals q-totals-merged" : "q-totals"} key={i}>
              {hasNote && i === 0 && (
                <td colSpan={2} rowSpan={totalRows.length} className="q-note-cell">
                  <span className="lbl">NOTE: </span>
                  <span className="q-note-text">{notes}</span>
                </td>
              )}
              {!hasNote && <td colSpan={2}></td>}
              <td colSpan={3} className="r">
                {t.label}
              </td>
              <td className="r">{t.value}</td>
            </tr>
          ))}
        </tbody>
      </table>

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
              {/* Bold, same as "BANK DETAILS" opposite — both are the header
                  of their own column, so they read as a matched pair rather
                  than one being emphasised and the other plain. */}
              <div className="lbl">{info.footerCompanyLine}</div>
              <div className="q-sign-name">{signatoryName}</div>
              <div className="lbl">AUTHORISED SIGNATORY</div>
            </td>
            <td>
              <div className="lbl">BANK DETAILS</div>
              <div className="q-bank-line">
                <span className="lbl">NAME: </span>
                {info.bank.name}
              </div>
              <div className="q-bank-line">
                <span className="lbl">BANK: </span>
                {info.bank.bank}
              </div>
              <div className="q-bank-line">
                <span className="lbl">BRANCH: </span>
                {info.bank.branch}
              </div>
              <div className="q-bank-line">
                <span className="lbl">A/C NO: </span>
                {info.bank.acc}
              </div>
              <div className="q-bank-line">
                <span className="lbl">IFSC CODE: </span>
                {info.bank.ifsc}
              </div>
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

function ItemRow({
  row,
  slNo,
  onUpdateLine,
}: {
  row: LineItem;
  slNo: number;
  onUpdateLine?: (id: string, patch: Partial<LineItem>) => void;
}) {
  const editable = Boolean(onUpdateLine);
  // Disc. Price is shown as-is, never as an input: the one input it used to
  // have (custom lines) edited the *list* price, so a custom line with a
  // discount or markup showed — and printed — the undiscounted list price
  // while its Amount was the discounted one. List price is set in the
  // editor's line table.
  return (
    <tr>
      <td className="c">{slNo}</td>
      <td className="desc-cell">
        {editable ? (
          <>
            {/* A single-line <input> would clip a long description; a
                <textarea> can wrap. Most descriptions are well under the
                threshold and render as a single row. */}
            <textarea
              className="q-edit q-edit-desc q-screen-only"
              rows={row.description.length > 62 ? 2 : 1}
              value={row.description}
              onChange={(e) => onUpdateLine!(row.id, { description: e.target.value })}
            />
            <span className="q-print-only">{row.description}</span>
          </>
        ) : (
          row.description
        )}
      </td>
      <td className="c">
        {editable ? (
          <>
            <NumberField
              min={1}
              step={1}
              className="q-edit q-edit-num q-screen-only"
              value={row.qty}
              onCommit={(qty) => onUpdateLine!(row.id, { qty })}
            />
            <span className="q-print-only">{row.qty}</span>
          </>
        ) : (
          row.qty
        )}
      </td>
      <td className="c">
        {editable && row.isCustom ? (
          <>
            <select
              className="q-edit q-edit-unit q-screen-only"
              value={row.unit}
              onChange={(e) =>
                onUpdateLine!(row.id, { unit: e.target.value as LineItem["unit"] })
              }
            >
              {UNIT_ORDER.map((u) => (
                <option key={u} value={u}>
                  {UNIT_OPTION_LABEL[u]}
                </option>
              ))}
            </select>
            <span className="q-print-only">{row.unitLabel}</span>
          </>
        ) : (
          row.unitLabel
        )}
      </td>
      <td className="r">{money(row.discPrice)}</td>
      <td className="r">{money(row.amount)}</td>
    </tr>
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
