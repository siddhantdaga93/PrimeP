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
// 2. WHAT NEEDS ATTENTION SORTS TO THE TOP. Undecided and unconfirmed lines
//    lead; settled ones — priced, priced by hand, or left out — trail behind,
//    with fully-approved lines last of all. The '#' column still carries each
//    line's position in the customer's own document, so a rep can still find
//    "line 7" when they need to — sorting the table doesn't erase that, it
//    just stops making them scroll past finished work to reach what isn't.
//
// 3. PROGRESSIVE DISCLOSURE. Twelve candidates collapse into one dropdown.
//    The choice is still one click away; it just isn't twelve rows of noise
//    until you want it.
//
// 4. NOTHING REACHES THE QUOTE ON THE MODEL'S SAY-SO ALONE. A clean, single
//    match is still the model's own opinion until a rep ticks it — a chosen
//    candidate or substitute is already a human decision and needs nothing
//    further, but a "ready" line nobody looked at is not ready.
//
// The top of the screen is two boxes: everything known about the customer
// (75%), and the enquiry's status with its counts doubling as table filters
// (25%). The action bar keeps its buttons on the right, primary last, the way a
// dialog's closing actions sit — its count is on the button itself.
//
// The old right-hand sidebar and the separate Status column are both gone. The
// sidebar listed the same undecided items the main column already showed —
// two places to read for one fact. The Status column said, in words, exactly
// what the row's own control already said in color and shape (an amber select
// means "pick one" whether or not a pill next to it repeats that) — keeping
// both was the redundancy, not the fix.
import { kindAttnText } from "../lib/kindAttn";
import { useMemo, useState } from "react";
import type { PriceRow } from "../data/types";
import type { ParsedRequest } from "../lib/parseTypes";
import type { Resolution } from "../lib/resolve";
import {
  buildReviewRows,
  decisionOptions,
  defaultDecision,
  describeRow,
  needsApproval,
  plannedLine,
  reviewSummary,
  rowOutcome,
  OUTCOME_LABEL,
  PRINT_AS_WRITTEN,
  OUTCOME_ORDER,
  type DecisionValue,
  type RowOutcome,
} from "../lib/enquiryReview";
import { appendParsingNote, formatParsingNotes, loadParsingNotes } from "../lib/parsingNotes";
import { money } from "../lib/format";
import { COMPANY_OPTIONS } from "../lib/companies";
import { netBasic } from "../lib/pricing";
import { printedUnit } from "../lib/units";

export type Approvals = Record<string, boolean>;
export type Decisions = Record<string, DecisionValue>;

type Props = {
  parsed: ParsedRequest;
  resolutions: Resolution[];
  missingFields: { key: string; label: string }[];
  onConfirm: (decisions: Decisions, approvals: Approvals) => void;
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
  { key: "confirm", label: "Needs confirming" },
  { key: "byhand", label: "Printed as written" },
  { key: "out", label: "Left out" },
  { key: "ready", label: "Ready" },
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
  // Whether a human has ticked off a clean, single-candidate match — the one
  // case where nobody but the model has looked at the line. Starts empty
  // (nothing approved): a 19-line BOQ that matched everything cleanly still
  // opens with 19 lines waiting for a tick, not 19 lines already on the quote.
  const [approvals, setApprovals] = useState<Approvals>({});
  const [filter, setFilter] = useState<FilterKey>("all");

  // Flags for the parsing-prompt notebook — see parsingNotes.ts. Loaded once
  // so the toolbar's count is right even before this screen's own rep does
  // anything, and written through on every change.
  const [notes, setNotes] = useState(() => loadParsingNotes());
  const [openNoteFor, setOpenNoteFor] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [copiedNotes, setCopiedNotes] = useState(false);
  // Only notes saved during THIS mount mark a row's 🚩 — a note from an
  // earlier, unrelated enquiry shouldn't make a line here look flagged just
  // because its wording happens to match.
  const [mountedAt] = useState(() => new Date().toISOString());
  const flaggedThisScreen = useMemo(
    () => new Set(notes.filter((n) => n.at >= mountedAt).map((n) => n.raw)),
    [notes, mountedAt]
  );

  const outcomes = useMemo(
    () => rows.map((row) => rowOutcome(row.resolution, decisions[row.key] ?? "", !!approvals[row.key])),
    [rows, decisions, approvals]
  );
  const summary = useMemo(() => reviewSummary(outcomes), [outcomes]);
  const attention = summary.pick + summary.confirm;
  // What "Add to quote" will actually put on the quote: priced lines plus
  // manual lines to price by hand.
  const adding = summary.ready + summary.byhand;

  const missingKeys = new Set(missingFields.map((f) => f.key));
  const hasCustomer = Object.values(parsed.customer).some((v) => typeof v === "string" && v.trim() !== "");
  const c = parsed.customer;
  const attn = kindAttnText(c.kindAttnTitle, c.kindAttnName);
  const customerFields: { key: string; label: string; value: string; wide?: boolean }[] = [
    { key: "name", label: "Name", value: c.name ?? "" },
    { key: "kindAttn", label: "Kind attn", value: attn },
    { key: "mobile", label: "Mobile", value: c.mobile ?? "" },
    { key: "address", label: "Address", value: c.address ?? "", wide: true },
    { key: "city", label: "City", value: c.city ?? "" },
    { key: "state", label: "State", value: c.state ?? "" },
    { key: "pincode", label: "Pincode", value: c.pincode ?? "" },
    { key: "gst", label: "GST", value: c.gst ?? "" },
    {
      key: "company",
      label: "Quoting as",
      value: COMPANY_OPTIONS.find((o) => o.key === parsed.company)?.label ?? "",
    },
  ];

  const subtotal = useMemo(
    () =>
      rows.reduce((sum, row, i) => {
        if (outcomes[i] !== "ready") return sum;
        const planned = plannedLine(row.resolution, decisions[row.key] ?? "");
        return planned ? sum + amountOf(planned.row, planned.unit, planned.qty) : sum;
      }, 0),
    [rows, outcomes, decisions]
  );

  // Attention-first ordering: what still needs a decision leads, what's fully
  // settled trails. Stable on position within a group, so two lines in the
  // same bucket still read in the order the customer wrote them.
  const ordered = useMemo(() => {
    const withOutcome = rows.map((row, i) => ({ row, outcome: outcomes[i] }));
    return withOutcome
      .filter(({ outcome }) => filter === "all" || outcome === filter)
      .sort(
        (a, b) => OUTCOME_ORDER[a.outcome] - OUTCOME_ORDER[b.outcome] || a.row.position - b.row.position
      );
  }, [rows, outcomes, filter]);

  // A chip for a bucket nobody is in is a chip that can only disappoint, so
  // empty ones are hidden — except "All lines", which is how you get back.
  const counts: Record<FilterKey, number> = {
    all: rows.length,
    ready: summary.ready,
    pick: summary.pick,
    confirm: summary.confirm,
    byhand: summary.byhand,
    out: summary.out,
  };

  function decide(key: string, value: DecisionValue) {
    setDecisions((prev) => ({ ...prev, [key]: value }));
  }
  function setApproved(key: string, value: boolean) {
    setApprovals((prev) => ({ ...prev, [key]: value }));
  }
  function approveAllMatched() {
    setApprovals((prev) => {
      const next = { ...prev };
      for (const row of rows) {
        if (needsApproval(decisions[row.key] ?? "")) next[row.key] = true;
      }
      return next;
    });
  }

  function flag(rowKey: string, raw: string, resolution: Resolution | null) {
    if (openNoteFor === rowKey) {
      appendParsingNote(raw, resolution, draftNote.trim());
      setNotes(loadParsingNotes());
      setOpenNoteFor(null);
      setDraftNote("");
    } else {
      setOpenNoteFor(rowKey);
      setDraftNote("");
    }
  }

  async function copyNotes() {
    try {
      await navigator.clipboard.writeText(formatParsingNotes(notes));
      setCopiedNotes(true);
      window.setTimeout(() => setCopiedNotes(false), 1500);
    } catch {
      /* clipboard blocked — the notes are still saved for next time */
    }
  }

  return (
    <div className="card enquiry-card enquiry-card-review">
      <h2>Check what was understood</h2>

      <div className="review-top">
        {/* Everything the enquiry told us about the customer, in one place. A
            required field the model couldn't find says so where it would have
            been, rather than in a separate banner a rep has to cross-reference. */}
        <section className="review-box review-customer-box">
          <div className="review-box-title">Customer</div>
          <dl className="review-customer-grid">
            {customerFields.map((f) => {
              const missing = missingKeys.has(f.key);
              return (
                <div key={f.key} className={`review-field${f.wide ? " wide" : ""}`}>
                  <dt>{f.label}</dt>
                  <dd className={missing ? "missing" : f.value ? "" : "empty"}>
                    {f.value || (missing ? "Missing. Add it in the editor" : "-")}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        {/* The state of the enquiry at a glance, and the way to act on it: each
            count filters the table, so there is one set of numbers on screen
            rather than a summary here and a row of chips repeating it below. */}
        <aside className="review-box review-status-box">
          <div className="review-box-title">
            {rows.length} line{rows.length === 1 ? "" : "s"} read
          </div>
          {rows.length > 0 && (
            <div className={`review-progress${attention === 0 ? " done" : ""}`}>
              {attention === 0
                ? "✓ Every line decided"
                : `${attention} line${attention === 1 ? "" : "s"} need${
                    attention === 1 ? "s" : ""
                  } your attention`}
            </div>
          )}
          <ul className="review-status-list">
            {FILTERS.filter((f) => f.key === "all" || counts[f.key] > 0).map((f) => (
              <li key={f.key}>
                <button
                  type="button"
                  className={`review-status-item tone-${f.key}${filter === f.key ? " active" : ""}`}
                  onClick={() => setFilter(f.key)}
                  aria-pressed={filter === f.key}
                >
                  <span>{f.label}</span>
                  <span className="review-status-count">{counts[f.key]}</span>
                </button>
              </li>
            ))}
          </ul>
          {summary.confirm > 0 && (
            <button type="button" className="ghost btn-sm block" onClick={approveAllMatched}>
              ✓ Approve all {summary.confirm} matched
            </button>
          )}
          {attention > 0 && (
            <div className="review-consequence has-undecided">
              Lines left undecided or unconfirmed won't be added.
            </div>
          )}
          {notes.length > 0 && (
            <button type="button" className="link-btn review-copy-notes" onClick={() => void copyNotes()}>
              {copiedNotes ? "Copied" : `📋 Copy parsing notes (${notes.length})`}
            </button>
          )}
        </aside>
      </div>

      {/* Two plain choices for anything we can't price from the catalogue, said
          once, above the table where a newcomer reads before choosing. */}
      {rows.some((r) => decisionOptions(r.resolution).some((o) => o.value === "manual")) && (
        <div className="review-key">
          <strong>Not in our catalogue?</strong>
          <span>
            <b>{PRINT_AS_WRITTEN}</b> keeps the customer's exact words on the quote, and you add the price.
          </span>
          <span>
            <b>Leave out</b> drops the line.
          </span>
        </div>
      )}

      <div className="review-table-wrap">
        <table className="lines-table review-table">
          <thead>
            <tr>
              <th className="review-col-n">#</th>
              <th>What they asked for</th>
              <th>What we'll quote</th>
              <th className="num review-col-qty">Qty</th>
              <th className="num review-col-amount">Amount (₹)</th>
              <th className="review-col-flag" />
            </tr>
          </thead>
          <tbody>
            {ordered.map(({ row, outcome }) => {
              const decision = decisions[row.key] ?? "";
              const options = decisionOptions(row.resolution);
              const planned = plannedLine(row.resolution, decision);
              const note = rowNote(row.resolution, decision, planned?.row);
              const matchedRow = row.resolution?.status === "matched" ? row.resolution.row : null;
              const isFlagged = flaggedThisScreen.has(row.raw);

              return (
                <tr key={row.key} className={`review-row outcome-${outcome}`}>
                  <td className="review-col-n">{row.position}</td>
                  <td>
                    <div className="review-raw">{row.raw}</div>
                  </td>
                  <td>
                    {matchedRow && decision === "auto" ? (
                      <label className="review-approve">
                        <input
                          type="checkbox"
                          checked={outcome === "ready"}
                          onChange={(e) => setApproved(row.key, e.target.checked)}
                        />
                        <span className="review-plain">{describeRow(matchedRow)}</span>
                      </label>
                    ) : matchedRow && decision === "skip" ? (
                      <div className="review-skipped">
                        <span className="review-plain muted">Left out</span>
                        <button type="button" className="link-btn" onClick={() => decide(row.key, "auto")}>
                          Undo
                        </button>
                      </div>
                    ) : options.length > 1 ? (
                      <>
                        {(outcome === "byhand" || outcome === "out" || outcome === "ready") && (
                          <span className={`review-tag tone-${outcome}`}>
                            {outcome === "ready" ? "✓" : OUTCOME_LABEL[outcome]}
                          </span>
                        )}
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
                      </>
                    ) : (
                      <span className="review-plain">{options[0]?.label ?? "-"}</span>
                    )}
                    {matchedRow && decision === "auto" && (
                      <button
                        type="button"
                        className="link-btn review-leaveout-link"
                        onClick={() => decide(row.key, "skip")}
                      >
                        Not this, leave out
                      </button>
                    )}
                    {note && <div className="review-note">{note}</div>}
                    {openNoteFor === row.key && (
                      <div className="review-flag-input">
                        <input
                          autoFocus
                          placeholder="What's wrong with this match? (optional)"
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") flag(row.key, row.raw, row.resolution);
                            if (e.key === "Escape") setOpenNoteFor(null);
                          }}
                        />
                        <button
                          type="button"
                          className="ghost btn-sm"
                          onClick={() => flag(row.key, row.raw, row.resolution)}
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="num review-col-qty">
                    {planned ? `${planned.qty} ${printedUnit(planned.unit, planned.qty)}` : row.qty > 0 ? row.qty : "-"}
                  </td>
                  <td className="num review-col-amount">
                    {planned ? money(amountOf(planned.row, planned.unit, planned.qty)) : "-"}
                  </td>
                  <td className="review-col-flag">
                    {openNoteFor !== row.key && (
                      <button
                        type="button"
                        className={`review-flag-btn${isFlagged ? " flagged" : ""}`}
                        title="Flag this parse as wrong, for the prompt notebook"
                        onClick={() => flag(row.key, row.raw, row.resolution)}
                      >
                        🚩
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {ordered.length === 0 && (
              <tr>
                <td colSpan={6} className="review-empty">
                  {rows.length === 0
                    ? "No items found. Only the customer details will be added."
                    : "Nothing in this group."}
                </td>
              </tr>
            )}
          </tbody>
          {summary.ready > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4} className="review-subtotal-label">
                  Subtotal of priced lines (list price, before discount)
                </td>
                <td className="num review-subtotal-value">{money(subtotal)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Sticky, because a 19-line BOQ scrolls and a rep should never have to
          hunt for the button — or, more to the point, should never lose sight of
          what pressing it is about to do. */}
      <div className="review-actions">
        <button className="ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="ghost" onClick={onBack}>
          ← Back to the enquiry
        </button>
        {/* The count lives on the button itself: the consequence of pressing
            it stays at the point of decision without a sentence beside it. */}
        {/* Customer details alone are worth adding: a pasted address or a
            screenshot of a contact has no items, and shouldn't be refused. */}
        <button
          className="primary"
          disabled={adding === 0 && !hasCustomer}
          onClick={() => onConfirm(decisions, approvals)}
        >
          {adding > 0
            ? `Add ${adding} line${adding === 1 ? "" : "s"} to quote →`
            : hasCustomer
              ? "Add customer details to quote →"
              : "Nothing to add yet"}
        </button>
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
  if (!resolution) {
    return decision === "manual"
      ? "Read as not our supply. Prints exactly as they wrote it. Add the price in the quote."
      : "The model read this as not our supply";
  }
  if (decision.startsWith("use:") && chosen) {
    return `Different from what they asked for. The quote will supply "${describeRow(chosen)}"`;
  }
  if (decision === "manual") {
    const reason = resolution.status === "unavailable" ? resolution.reason.replace(/[.\s]+$/, "") : "";
    const why = reason ? `${reason.charAt(0).toUpperCase()}${reason.slice(1)}. ` : "";
    return `${why}Prints exactly as they wrote it. Add the price in the quote.`;
  }
  if (resolution.status === "unavailable") return resolution.reason;
  if (resolution.notes.length > 0) return resolution.notes.join("; ");
  return "";
}
