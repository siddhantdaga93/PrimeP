// "Check what was understood" — one table, one row per line the customer sent.
//
// This replaces a screen that stacked three sections (matched / ambiguous /
// unavailable), each expanding every candidate into a full-width clickable row.
// On a real BOQ that produced a page of near-identical product names with no
// visible structure, and — worse — it reordered the enquiry. Both problems have
// the same fix: put the lines back in the customer's order and make status a
// column instead of a location.
//
// Four principles do the work here, in this order of priority:
//
// 1. ONE ROW PER THING THE REP IS CHECKING. The unit of work is a line in the
//    customer's document. Everything about that line — what they wrote, what we
//    understood, what we'll charge — lives on one row, so the eye never has to
//    hold two places at once.
//
// 2. SOURCE ORDER IS SACRED. The rep is reconciling against a document they did
//    not write. Reordering it makes the reconciliation impossible, which is why
//    grouping is offered as a filter rather than imposed as a layout.
//
// 3. PROGRESSIVE DISCLOSURE. Twelve candidates collapse into one dropdown.
//    The choice is still one click away; it just isn't twelve rows of noise
//    until you want it.
//
// 4. THE CONSEQUENCE SITS WITH THE DECISION. Every row says what will happen to
//    it, and the bar above the button says what will happen overall — including
//    the lines nobody got to, which silently left the quote before.
//
// The old right-hand sidebar is gone. It listed the same undecided items the
// main column already showed, which is two places to read for one fact; with a
// single table the whole state fits in one scan, and the counts it used to
// carry are now filter chips that actually do something when clicked.
import { useMemo, useState } from "react";
import type { PriceRow } from "../data/types";
import type { ParsedRequest } from "../lib/parseTypes";
import type { Resolution } from "../lib/resolve";
import {
  buildReviewRows,
  consequenceText,
  decisionOptions,
  defaultDecision,
  describeRow,
  plannedLine,
  reviewSummary,
  rowOutcome,
  OUTCOME_LABEL,
  type DecisionValue,
  type RowOutcome,
} from "../lib/enquiryReview";
import { money } from "../lib/format";
import { netBasic } from "../lib/pricing";

export type Decisions = Record<string, DecisionValue>;

type Props = {
  parsed: ParsedRequest;
  resolutions: Resolution[];
  missingFields: { key: string; label: string }[];
  onConfirm: (decisions: Decisions) => void;
  onBack: () => void;
  onCancel: () => void;
};

/** List-price amount for a decided row — qty × pre-discount unit price,
 *  respecting the category's LENGTH basis (one "length" = 6m). The real
 *  per-line discount is applied once the line reaches the quote editor. */
function amountOf(row: PriceRow, unit: string, qty: number): number {
  return (
    netBasic(row.listPricePerUnit, unit as never, 0, row.priceUnitBasis, row.category) * qty
  );
}

type FilterKey = "all" | RowOutcome;

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All lines" },
  { key: "pick", label: "Needs a pick" },
  { key: "ready", label: "Ready" },
  { key: "byhand", label: "Price by hand" },
  { key: "out", label: "Left out" },
];

export default function EnquiryReview({
  parsed,
  resolutions,
  missingFields,
  onConfirm,
  onBack,
  onCancel,
}: Props) {
  const rows = useMemo(
    () => buildReviewRows(resolutions, parsed.ignored ?? []),
    [resolutions, parsed.ignored]
  );

  // One string per row — the same value the dropdown binds to and apply() reads.
  // Seeded once from the resolver so a rep who changes nothing still gets the
  // sensible default for every line.
  const [decisions, setDecisions] = useState<Decisions>(() => {
    const seed: Decisions = {};
    for (const row of rows) seed[row.key] = defaultDecision(row.resolution);
    return seed;
  });
  const [filter, setFilter] = useState<FilterKey>("all");

  const outcomes = useMemo(
    () => rows.map((row) => rowOutcome(row.resolution, decisions[row.key] ?? "")),
    [rows, decisions]
  );
  const summary = useMemo(() => reviewSummary(outcomes), [outcomes]);

  const subtotal = useMemo(
    () =>
      rows.reduce((sum, row, i) => {
        if (outcomes[i] !== "ready") return sum;
        const planned = plannedLine(row.resolution, decisions[row.key] ?? "");
        return planned ? sum + amountOf(planned.row, planned.unit, planned.qty) : sum;
      }, 0),
    [rows, outcomes, decisions]
  );

  const visible = rows
    .map((row, i) => ({ row, outcome: outcomes[i] }))
    .filter(({ outcome }) => filter === "all" || outcome === filter);

  // A chip for a bucket nobody is in is a chip that can only disappoint, so
  // empty ones are hidden — except "All lines", which is how you get back.
  const counts: Record<FilterKey, number> = {
    all: rows.length,
    ready: summary.ready,
    pick: summary.pick,
    byhand: summary.byhand,
    out: summary.out,
  };

  function decide(key: string, value: DecisionValue) {
    setDecisions((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="card enquiry-card enquiry-card-review">
      <h2>Check what was understood</h2>

      {missingFields.length > 0 && (
        <div className="banner warn missing-fields-banner">
          <span>Still needed before this can be generated:</span>
          <div className="missing-fields-chips">
            {missingFields.map((f) => (
              <span key={f.key} className="pill bad">
                {f.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Who it's for and how much was read, on one line. Everything else the
          old sidebar carried is either in the table or in the chips below. */}
      <div className="review-topbar">
        <div className="review-customer">
          <span className="review-customer-icon">👤</span>
          {parsed.customer.name ? (
            <span>
              <strong>{parsed.customer.name}</strong>
              {parsed.customer.city ? `, ${parsed.customer.city}` : ""}
            </span>
          ) : (
            <span className="review-customer-missing">
              No customer name detected — you'll need to add one
            </span>
          )}
        </div>
        <div className="review-readcount">
          {rows.length} line{rows.length === 1 ? "" : "s"} read from this enquiry
        </div>
      </div>

      <div className="review-toolbar">
        <div className="review-filters">
          {FILTERS.filter((f) => f.key === "all" || counts[f.key] > 0).map((f) => (
            <button
              key={f.key}
              type="button"
              className={`review-chip tone-${f.key}${filter === f.key ? " active" : ""}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <span className="review-chip-count">{counts[f.key]}</span>
            </button>
          ))}
        </div>
        {/* The only progress that matters is whether anything is still
            unanswered, so this says exactly that and then goes green. */}
        <div className={`review-progress${summary.pick === 0 ? " done" : ""}`}>
          {summary.pick === 0
            ? "✓ Every line decided"
            : `${summary.pick} line${summary.pick === 1 ? "" : "s"} still need${
                summary.pick === 1 ? "s" : ""
              } a decision`}
        </div>
      </div>

      <div className="review-table-wrap">
        <table className="lines-table review-table">
          <thead>
            <tr>
              <th className="review-col-n">#</th>
              <th>What they asked for</th>
              <th className="review-col-status">Status</th>
              <th>What we'll quote</th>
              <th className="num review-col-qty">Qty</th>
              <th className="num review-col-amount">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(({ row, outcome }) => {
              const decision = decisions[row.key] ?? "";
              const options = decisionOptions(row.resolution);
              const planned = plannedLine(row.resolution, decision);
              const note = rowNote(row.resolution, decision, planned?.row);
              return (
                <tr key={row.key} className={`review-row outcome-${outcome}`}>
                  <td className="review-col-n">{row.position}</td>
                  <td>
                    <div className="review-raw">{row.raw}</div>
                  </td>
                  <td className="review-col-status">
                    <span className={`pill outcome-pill outcome-${outcome}`}>
                      {OUTCOME_LABEL[outcome]}
                    </span>
                  </td>
                  <td>
                    {options.length > 1 ? (
                      <select
                        className={`review-select${decision === "" ? " undecided" : ""}`}
                        value={decision}
                        onChange={(e) => decide(row.key, e.target.value)}
                        aria-label={`What to do with line ${row.position}`}
                      >
                        {options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="review-plain">{options[0]?.label ?? "—"}</span>
                    )}
                    {note && <div className="review-note">{note}</div>}
                  </td>
                  <td className="num review-col-qty">
                    {planned ? `${planned.qty} ${planned.unit}` : row.qty > 0 ? row.qty : "—"}
                  </td>
                  <td className="num review-col-amount">
                    {planned ? money(amountOf(planned.row, planned.unit, planned.qty)) : "—"}
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="review-empty">
                  Nothing in this group.
                </td>
              </tr>
            )}
          </tbody>
          {summary.ready > 0 && (
            <tfoot>
              <tr>
                <td colSpan={5} className="review-subtotal-label">
                  Subtotal of priced lines (list price, before discount)
                </td>
                <td className="num review-subtotal-value">{money(subtotal)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Sticky, because a 19-line BOQ scrolls and a rep should never have to
          hunt for the button — or, more to the point, should never lose sight of
          what pressing it is about to do. */}
      <div className="review-actions">
        <div className="review-actions-buttons">
          <button className="primary" onClick={() => onConfirm(decisions)}>
            Add to quote →
          </button>
          <button className="ghost" onClick={onBack}>
            ← Back to the enquiry
          </button>
          <button className="ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
        <div className={`review-consequence${summary.pick > 0 ? " has-undecided" : ""}`}>
          {consequenceText(summary)}
        </div>
      </div>
    </div>
  );
}

/**
 * The one line of explanation a row sometimes needs, and never more than one.
 *
 * Three different things can want saying here — why we couldn't quote it, what
 * we quietly corrected, and that we're supplying something else — but a row
 * carrying three notes is a row nobody reads, so the most consequential wins.
 */
function rowNote(
  resolution: Resolution | null,
  decision: DecisionValue,
  chosen: PriceRow | undefined
): string {
  if (!resolution) return "The model read this as not our supply";
  if (decision.startsWith("use:") && chosen) {
    return `Different from what they asked for — the quote will say "supplying ${describeRow(
      chosen
    )}"`;
  }
  if (resolution.status === "unavailable") return resolution.reason;
  if (resolution.notes.length > 0) return resolution.notes.join("; ");
  return "";
}
