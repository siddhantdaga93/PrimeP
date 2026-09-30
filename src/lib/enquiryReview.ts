// The review screen's model: one decision per line the customer sent.
//
// The old screen grouped lines into three stacked sections — matched here,
// ambiguous there, unavailable below — which quietly destroyed the one ordering
// that matters. A rep checking our reading of an enquiry is holding the
// customer's own email or BOQ; line 4 of that document has to be line 4 on this
// screen, or the check they are trying to do cannot be done at all.
//
// So: one row per enquiry line, in the order the customer wrote them, and
// status becomes a column rather than a location. That collapses three
// scrolling sections into one table, and it makes every row answer the same
// question in the same place — "what will we do with this line?"
//
// The other thing this module does is unify what used to be two separate state
// maps (`picks` for ambiguous lines, `missing` for unavailable ones). Every row
// now carries exactly one string, which is both what the dropdown binds to and
// what apply() reads. There is no longer a state where a line is both picked
// and skipped, because that state can no longer be written down.
//
// Pure — no React, no Supabase — so the awkward combinations below are unit
// tests rather than something a rep discovers with a customer on the phone.
import type { PriceRow, LineUnit } from "../data/types";
import type { Resolution } from "./resolve";
import { categoryLabel } from "../data/categoryConfig";
import { defaultDescription } from "../state/quoteReducer";
import { money } from "./format";

/**
 * What a row's dropdown is currently set to.
 *
 *   ""         nothing chosen yet — only ever the default for an ambiguous line
 *   "auto"     quote the single row the resolver matched
 *   "cand:N"   quote candidate N of an ambiguous line
 *   "use:N"    quote near-match N instead of something we don't stock
 *   "manual"   print it exactly as the customer wrote it, for the rep to price
 *   "skip"     leave it off the quote entirely
 */
export type DecisionValue = string;

/**
 * What will actually happen to the line — which is what the status column
 * shows. Deliberately the *outcome*, not the resolver's verdict: "this line was
 * ambiguous" is our problem, "you still have to pick one" is the rep's.
 *
 *   pick      an ambiguous line, undecided
 *   confirm   the resolver matched it on its own — a human hasn't looked yet
 *   ready     going on the quote: either confirmed, or a rep actively chose it
 *   byhand    going on the quote at ₹0 for the rep to price
 *   out       deliberately left off
 */
export type RowOutcome = "pick" | "confirm" | "ready" | "byhand" | "out";

/**
 * The order a rep's attention should land on these, top to bottom: what
 * genuinely needs a decision first, what only needs a glance and a tick next,
 * and what's already settled goes last — so a 19-line BOQ opens with the six
 * lines that need something from you, not six confirmed matches you have to
 * scroll past to find them.
 */
export const OUTCOME_ORDER: Record<RowOutcome, number> = {
  pick: 0,
  confirm: 1,
  byhand: 2,
  out: 3,
  ready: 4,
};

/**
 * Only a clean, single-candidate match needs this — a chosen candidate or
 * substitute was already an active decision by the rep, which is its own
 * confirmation. This is the one case where nobody but the model has looked at
 * the line yet.
 */
export function needsApproval(decision: DecisionValue): boolean {
  return decision === "auto";
}

export type DecisionOption = { value: DecisionValue; label: string };

/** One line of the customer's enquiry, as this screen deals with it. */
export type ReviewRow = {
  /** Stable across re-renders and distinct between the two sources below. */
  key: string;
  /** 1-based position, shown so the screen reconciles against their document. */
  position: number;
  /** Their own wording, which is what the rep checks against the original. */
  raw: string;
  /** 0 when the source gave none — rows the model set aside carry no quantity. */
  qty: number;
  /** null for a row the model set aside as not our supply. */
  resolution: Resolution | null;
};

/**
 * Every row the enquiry produced, in the order the customer wrote them.
 *
 * Rows the model set aside come last because that is the one group whose
 * original position we genuinely don't know — they were dropped before
 * resolution, so there is no index to put them back at. Appending them is
 * honest; interleaving them would be a guess, and omitting them would break
 * the reconciliation this screen exists to support.
 */
export function buildReviewRows(
  resolutions: Resolution[],
  ignored: string[] = []
): ReviewRow[] {
  const rows: ReviewRow[] = resolutions.map((resolution, i) => ({
    key: `r${i}`,
    position: i + 1,
    raw: resolution.line.raw.trim(),
    qty: resolution.line.qty,
    resolution,
  }));
  ignored.forEach((raw, i) => {
    rows.push({
      key: `ig${i}`,
      position: resolutions.length + i + 1,
      raw: raw.trim(),
      qty: 0,
      resolution: null,
    });
  });
  return rows;
}

/**
 * Catalogue wording for a row — literally the same function the quote editor
 * falls back to when a line is added with no description override.
 *
 * This used to be its own near-duplicate of that formatting, which is how the
 * two drifted: this preview showed "coupler 110mm (4")" while a quote printed
 * "COUPLER 110MM (4")". A rep should never see a preview here that the quote
 * doesn't then honour, so there is now one function, not two that are supposed
 * to agree.
 */
export const describeRow = defaultDescription;

/**
 * Where a row starts before the rep touches it.
 *
 * An ambiguous line starts at "" on purpose. Defaulting it to the first
 * candidate would be the resolver guessing under the rep's name, on the one
 * screen whose entire job is to stop that happening — and the first candidate
 * is first only because of catalogue order, which means nothing.
 *
 * An unavailable line starts at "manual" because that is the answer that loses
 * nothing: the line stays on the quote at ₹0 where the rep can price it, rather
 * than disappearing and being noticed by the customer instead.
 */
export function defaultDecision(resolution: Resolution | null): DecisionValue {
  if (!resolution) return "skip"; // a row the model set aside as not our supply
  if (resolution.status === "matched") return "auto";
  if (resolution.status === "ambiguous") return "";
  return "manual";
}

/** What this row's dropdown offers, in the order it offers it. */
export function decisionOptions(resolution: Resolution | null): DecisionOption[] {
  // Not our supply: the model read it as civil works, a header or a total. Kept
  // reversible — the model does sometimes set aside something we do sell.
  if (!resolution) {
    return [
      { value: "skip", label: "Leave out" },
      { value: "manual", label: PRINT_AS_WRITTEN },
    ];
  }

  if (resolution.status === "matched") {
    return [
      { value: "auto", label: describeRow(resolution.row) },
      { value: "skip", label: "Leave out" },
    ];
  }

  if (resolution.status === "ambiguous") {
    // Category is only worth the space when the candidates span more than one —
    // which happens when the model named a family we couldn't place and the
    // resolver fell back to searching everything.
    const spansCategories = new Set(resolution.candidates.map((c) => c.category)).size > 1;
    return [
      { value: "", label: "Choose one" },
      ...resolution.candidates.map((row, i) => ({
        value: `cand:${i}`,
        label: optionLabel(row, spansCategories),
      })),
      { value: "manual", label: `None of these, ${PRINT_AS_WRITTEN.toLowerCase()}` },
      { value: "skip", label: "Leave out" },
    ];
  }

  return [
    { value: "manual", label: PRINT_AS_WRITTEN },
    ...resolution.nearest.map((row, i) => ({
      value: `use:${i}`,
      label: `Supply instead: ${optionLabel(row, true)}`,
    })),
    { value: "skip", label: "Leave out" },
  ];
}

function optionLabel(row: PriceRow, withCategory: boolean): string {
  const price = money(row.listPricePerUnit);
  // The label, never the raw key: "HDPE_EF_FITTING" is a column in a CSV, not
  // something a rep should have to read at the moment they are choosing.
  const prefix = withCategory ? `${categoryLabel(row.category)} · ` : "";
  return `${prefix}${describeRow(row)} · ₹${price}`;
}

/**
 * What the status column shows for this row, given where its dropdown is and
 * — for the one case that needs it — whether a human has ticked it off.
 *
 * `approved` is read only when `needsApproval(decision)` is true; passing it
 * for a candidate pick or a substitute is harmless; ignored, because the
 * rep's own selection already is the confirmation there.
 */
export function rowOutcome(
  resolution: Resolution | null,
  decision: DecisionValue,
  approved: boolean
): RowOutcome {
  if (decision === "skip") return "out";
  if (decision === "manual") return "byhand";
  if (decision === "") return "pick";
  if (needsApproval(decision)) return approved ? "ready" : "confirm";
  // "cand:N" and "use:N" end with a real catalogue row at a real price, chosen
  // by the rep rather than the model — that choice is itself the approval.
  return resolution ? "ready" : "out";
}

export type PlannedLine = {
  row: PriceRow;
  unit: LineUnit;
  qty: number;
  /** True when we are quoting something other than what they asked for, which
   *  the description has to say out loud. */
  substituted: boolean;
};

/**
 * The catalogue line this row will contribute, or null when it contributes none
 * (left out, or priced by hand, or still undecided).
 *
 * One function rather than two, so the amount shown on this screen and the line
 * that actually reaches the quote can never disagree — they are the same
 * calculation read twice.
 */
export function plannedLine(
  resolution: Resolution | null,
  decision: DecisionValue
): PlannedLine | null {
  if (!resolution) return null;

  if (decision === "auto" && resolution.status === "matched") {
    return {
      row: resolution.row,
      unit: resolution.unit,
      qty: resolution.qty,
      substituted: false,
    };
  }

  if (decision.startsWith("cand:") && resolution.status === "ambiguous") {
    const row = resolution.candidates[Number(decision.slice(5))];
    if (!row) return null;
    return {
      row,
      unit: row.unit as LineUnit,
      qty: resolution.line.qty > 0 ? resolution.line.qty : 1,
      substituted: false,
    };
  }

  if (decision.startsWith("use:") && resolution.status === "unavailable") {
    const row = resolution.nearest[Number(decision.slice(4))];
    if (!row) return null;
    return {
      row,
      unit: row.unit as LineUnit,
      qty: resolution.line.qty > 0 ? resolution.line.qty : 1,
      // A different size or class from the one they asked for — the quote has
      // to say so, the way a rep writing it by hand would.
      substituted: true,
    };
  }

  return null;
}

export type ReviewSummary = {
  ready: number;
  pick: number;
  confirm: number;
  byhand: number;
  out: number;
  total: number;
};

/** The counts behind the filter chips and the consequence line above the
 *  "Add to quote" button. */
export function reviewSummary(outcomes: RowOutcome[]): ReviewSummary {
  const count = (o: RowOutcome) => outcomes.filter((x) => x === o).length;
  return {
    ready: count("ready"),
    pick: count("pick"),
    confirm: count("confirm"),
    byhand: count("byhand"),
    out: count("out"),
    total: outcomes.length,
  };
}

/**
 * The one name for "put the customer's own wording on the quote": what it does
 * (prints as they wrote it) rather than how it is done. Same idea as a trading
 * price list, where a line the catalogue can't match prints exactly as
 * uploaded. There is no price to go with it, so it lands at ₹0 for the rep.
 */
export const PRINT_AS_WRITTEN = "Print as written";

export const OUTCOME_LABEL: Record<RowOutcome, string> = {
  ready: "Ready",
  pick: "Pick one",
  confirm: "Confirm",
  byhand: "As written",
  out: "Left out",
};

/**
 * One sentence saying what pressing the button will do.
 *
 * Written out rather than left as five numbers because the consequence a rep
 * most needs to see is the one they did not choose: lines they never got to —
 * undecided, or matched but never ticked off — still leave the quote, and that
 * has to be readable at a glance from beside the button, not inferred from a
 * count.
 */
export function consequenceText(s: ReviewSummary): string {
  const parts: string[] = [];
  if (s.ready > 0) parts.push(`${s.ready} priced`);
  if (s.byhand > 0) parts.push(`${s.byhand} printed as written (you add the price)`);
  if (s.out > 0) parts.push(`${s.out} left out`);
  const unresolved = s.pick + s.confirm;
  if (unresolved > 0) parts.push(`${unresolved} still undecided (will be left out)`);
  if (parts.length === 0) return "Nothing to add yet.";
  return parts.join(" · ");
}
