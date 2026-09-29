// THE PRICING FORMULA — spec §3, generalized in SCHEMA_EXTENSION_v2.md §3.
// Verified against 4 real quotes (v1) plus the v2 checklist rows. Do not change
// without re-running pricing.test.ts.
//
// This is a calculator, used only at the moment a rep sets something on a
// line (or the additional discount). Its results are stored on the line and
// the quote, and every screen reads those stored figures — a saved quote is
// never priced again. Changing this file changes new work only.
import type { LineInputs, PriceUnitBasis } from "../data/types";
import { CGST_RATE, SGST_RATE } from "./constants";

/**
 * Ceiling, but immune to floating-point noise: a value that is genuinely a
 * whole number (or a whole hundredth, once scaled) can come out of prior
 * arithmetic as e.g. 20.000000018626451492 instead of 20 — plain Math.ceil
 * would then invent an extra rupee/paisa nobody is actually owed. Snapping to
 * 12 significant figures first discards noise far below a paisa while
 * keeping full precision for any figure this app ever prices (into the
 * crores), and the epsilon after that only has real float error left to
 * absorb.
 */
function ceilClean(n: number): number {
  // "+ 0" only to turn a -0 result (ceiling a tiny negative-epsilon nudge off
  // an input of exactly 0) back into a plain 0 — -0 is numerically equal but
  // fails toEqual() in tests and would print as "-0" if it ever reached JSON.
  return Math.ceil(Number(n.toPrecision(12)) - 1e-6) + 0;
}

/** Round UP to 2 decimal places — the "up" rule (see Rounding). */
export function round2(n: number): number {
  return ceilClean(n * 100) / 100;
}

/**
 * Ordinary rounding (half away from zero, i.e. .5 goes up), with the same
 * float-noise snap as ceilClean — 1.005 * 100 comes out of float arithmetic as
 * 100.49999999999999 and would otherwise round down.
 */
function roundClean(n: number): number {
  const snapped = Number(n.toPrecision(12));
  return Math.sign(snapped) * Math.round(Math.abs(snapped)) + 0;
}

/**
 * - "nearest": ordinary rounding, to the paisa, at every step except the very
 *   last — Disc. Price (27 less 10% = 24.30, kept as 24.30, not rounded to
 *   24), Sub Total, After Discount and GST all carry their real paisa value
 *   with nothing forced to a whole rupee along the way. Only the Grand Total
 *   is rounded — to the nearest rupee, with ROUND OFF shown as + or − for
 *   the difference. There is exactly one round off on a quote, and this is
 *   it (owner instruction, 29 Sep 2026 — replaces the earlier per-line
 *   whole-rupee rule; see git history on this file for that formula and the
 *   real quotes it was verified against, if an old quote's figures need
 *   reconstructing). Everything new uses this.
 * - "up": every rounding up, to a whole rupee at every step including each
 *   line — the rule from 17 to 23 Sep 2026, kept exactly as that build
 *   computed it. Used only to fill in figures a browser still on that build
 *   saved without storing them (see quotesRepo.ts) — replaying that build's
 *   own arithmetic for those specific old quotes, not today's rule; never
 *   for anything a rep is working on now.
 */
export type Rounding = "nearest" | "up";

function toRupee(n: number, rounding: Rounding): number {
  return rounding === "up" ? ceilClean(n) : roundClean(n);
}

/** Paise (2 decimal places). */
export function toPaisa(n: number, rounding: Rounding = "nearest"): number {
  return rounding === "up" ? round2(n) : roundClean(n * 100) / 100;
}

// Metres per LENGTH for PER_METER categories, when it differs from the 6m default.
// Nothing currently needs an override; add a category here if one ever quotes a
// different standard length (e.g. 5m coils).
const STANDARD_LENGTH_M: Record<string, number> = {};

function standardLengthFor(category?: string): number {
  if (category && STANDARD_LENGTH_M[category] !== undefined) {
    return STANDARD_LENGTH_M[category];
  }
  return 6;
}

/**
 * How many "list price units" one LENGTH line represents — schema v2 §3.
 * - PER_LENGTH_6M: price is per a fixed 6m length -> factor 6.
 * - PER_LENGTH_10FT: price already covers the whole 10ft length -> factor 1
 *   (never re-multiply — e.g. Casing).
 * - PER_METER: price is per metre -> factor = the category's standard length (6m default).
 * - PER_PIECE / any non-LENGTH unit -> factor 1.
 * `basis` defaults to PER_LENGTH_6M so existing 3-arg call sites keep the original
 * hardcoded-×6 behaviour unchanged.
 */
export function lengthFactor(
  unit: LineInputs["unit"],
  basis: PriceUnitBasis = "PER_LENGTH_6M",
  category?: string
): number {
  if (unit !== "LENGTH") return 1;
  switch (basis) {
    case "PER_LENGTH_6M":
      return 6;
    case "PER_LENGTH_10FT":
      return 1;
    case "PER_METER":
      return standardLengthFor(category);
    case "PER_PIECE":
      return 1;
    default:
      return 1;
  }
}

/**
 * Net Basic price PER UNIT — the Disc. Price — to the paisa, not a whole
 * rupee: there is only one round off on a quote (the Grand Total, see
 * computeTotals), so this keeps its real paisa value rather than snapping
 * early.
 * netBasic = paisa( listPrice * lengthFactor * (1 - discount/100) * (1 + markup/100) )
 * Neither percentage is printed — only the resulting price is.
 *
 * Discount and markup are meant
 * to be mutually exclusive per line — enforced in quoteReducer.ts, not here —
 * but the formula composes them rather than picking one, so a line that
 * somehow had both set would still price correctly instead of silently
 * dropping one.
 */
export function netBasic(
  listPrice: number,
  unit: LineInputs["unit"],
  discountPct: number,
  basis?: PriceUnitBasis,
  category?: string,
  markupPct = 0,
  rounding: Rounding = "nearest"
): number {
  const raw =
    listPrice *
    lengthFactor(unit, basis, category) *
    (1 - discountPct / 100) *
    (1 + markupPct / 100);
  // "up" replays a retired build that rounded every line to a whole rupee —
  // that specific old arithmetic must stay put (see the Rounding type doc).
  // "nearest" — everything new — only goes to the paisa here.
  return rounding === "up" ? toRupee(raw, rounding) : toPaisa(raw, rounding);
}

/**
 * A line's figures: Disc. Price, and Amount = Disc. Price × qty — the price is
 * rounded first, so Amount always equals qty × the price printed beside it.
 */
export function lineFigures(
  line: LineInputs,
  rounding: Rounding = "nearest"
): { discPrice: number; amount: number } {
  const discPrice = netBasic(
    line.listPrice,
    line.unit,
    line.discountPct,
    line.priceUnitBasis,
    line.category,
    line.markupPct,
    rounding
  );
  return { discPrice, amount: discPrice * line.qty };
}

export type Totals = {
  /** Sum of line amounts — category discounts are already applied per line. */
  subTotal: number;
  /** Whole-quote discount negotiated on top of the category discounts. */
  additionalDiscountPct: number;
  /** Sub total less the additional discount; GST is charged on this. */
  afterDiscount: number;
  cgst: number;
  sgst: number;
  /** Paise added (positive) or taken off (negative) to reach a whole rupee. */
  roundOff: number;
  grandTotal: number;
};

/**
 * The quote's money, from its lines' stored Amounts — verified against the
 * issued quote "Minimines Cleantech Solutions 64": sub total 23,58,400 less
 * 10% = 21,22,560, GST 1,91,030.40 each side, total 25,04,620.80, rounded off
 * by +0.20 to a flat 25,04,621.
 *
 * Only called when a line's amount or the additional discount changes; the
 * result is stored on the quote and read from there.
 */
export function computeTotals(
  lines: { amount: number }[],
  additionalDiscountPct = 0,
  rounding: Rounding = "nearest"
): Totals {
  const paisa = (n: number) => toPaisa(n, rounding);
  const subTotal = paisa(lines.reduce((sum, l) => sum + l.amount, 0));
  const pct = clampDiscount(additionalDiscountPct);
  const afterDiscount = paisa(subTotal * (1 - pct / 100));
  const cgst = paisa(afterDiscount * CGST_RATE);
  const sgst = paisa(afterDiscount * SGST_RATE);
  const beforeRounding = paisa(afterDiscount + cgst + sgst);
  // Quotes always go out at a whole rupee, with the difference shown.
  const grandTotal = toRupee(beforeRounding, rounding);
  const roundOff = paisa(grandTotal - beforeRounding);
  return { subTotal, additionalDiscountPct: pct, afterDiscount, cgst, sgst, roundOff, grandTotal };
}

/** Clamp a discount to 0..100; blank/invalid -> 0; negative rejected. */
export function clampDiscount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 100) return 100;
  return value;
}

/** Coerce qty to an integer >= 1. */
export function coerceQty(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const n = Math.floor(value);
  return n < 1 ? 1 : n;
}
