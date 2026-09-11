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
import { sizeLabel } from "./catalogueDigest";
import { categoryLabel } from "../data/categoryConfig";
import { money } from "./format";

/**
 * What a row's dropdown is currently set to.
 *
 *   ""         nothing chosen yet — only ever the default for an ambiguous line
 *   "auto"     quote the single row the resolver matched
 *   "cand:N"   quote candidate N of an ambiguous line
 *   "use:N"    quote near-match N instead of something we don't stock
 *   "manual"   add it as a manual line for the rep to price by hand
 *   "skip"     leave it off the quote entirely
 */
export type DecisionValue = string;

/**
 * What will actually happen to the line — which is what the status column
 * shows. Deliberately the *outcome*, not the resolver's verdict: "this line was
 * ambiguous" is our problem, "you still have to pick one" is the rep's.
 */
export type RowOutcome = "ready" | "pick" | "byhand" | "out";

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

/** Catalogue wording for a row, matching what will actually print on the quote. */
export function describeRow(row: PriceRow): string {
  const size = sizeLabel(row);
  const spec = row.spec ? ` ${row.spec}` : "";
  // Same exclusion as defaultDescription() in quoteReducer.ts, and for the same
  // reason: keeps this preview honest about what the quote will really say.
  const standard = row.standard && row.category !== "PPH" ? ` ${row.standard}` : "";
  return `${row.productFamily}${size ? ` ${size}` : ""}${spec}${standard}`;
}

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
      { value: "manual", label: "Add as a manual line" },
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
      { value: "", label: "— choose one —" },
      ...resolution.candidates.map((row, i) => ({
        value: `cand:${i}`,
        label: optionLabel(row, spansCategories),
      })),
      { value: "manual", label: "None of these — price by hand" },
      { value: "skip", label: "Leave out" },
    ];
  }

  return [
    { value: "manual", label: "Add as a manual line" },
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

/** What the status column shows for this row, given where its dropdown is. */
export function rowOutcome(resolution: Resolution | null, decision: DecisionValue): RowOutcome {
  if (decision === "skip") return "out";
  if (decision === "manual") return "byhand";
  if (decision === "") return "pick";
  // "auto", "cand:N" and "use:N" all end with a real catalogue row at a real
  // price; whether it was matched or chosen is history, not status.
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
    byhand: count("byhand"),
    out: count("out"),
    total: outcomes.length,
  };
}

export const OUTCOME_LABEL: Record<RowOutcome, string> = {
  ready: "Ready",
  pick: "Pick one",
  byhand: "By hand",
  out: "Left out",
};

/**
 * One sentence saying what pressing the button will do.
 *
 * Written out rather than left as four numbers because the consequence a rep
 * most needs to see is the one they did not choose: lines they never got to
 * still leave the quote, and that has to be readable at a glance from beside
 * the button, not inferred from a count.
 */
export function consequenceText(s: ReviewSummary): string {
  const parts: string[] = [];
  if (s.ready > 0) parts.push(`${s.ready} priced`);
  if (s.byhand > 0) parts.push(`${s.byhand} to price by hand`);
  if (s.out > 0) parts.push(`${s.out} left out`);
  if (s.pick > 0) parts.push(`${s.pick} still undecided — will be left out`);
  if (parts.length === 0) return "Nothing to add yet.";
  return parts.join(" · ");
}
