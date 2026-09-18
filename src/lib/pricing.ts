// THE PRICING FORMULA — spec §3, generalized in SCHEMA_EXTENSION_v2.md §3.
// Verified against 4 real quotes (v1) plus the v2 checklist rows. Do not change
// without re-running pricing.test.ts.
import type { LineItem, PriceUnitBasis } from "../data/types";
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

/**
 * Round UP to 2 decimal places (for money totals) — house rule: every
 * rounding in a quote favours the seller, never the customer.
 */
export function round2(n: number): number {
  return ceilClean(n * 100) / 100;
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
  unit: LineItem["unit"],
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
 * Net Basic price PER UNIT — rounded UP to the nearest whole rupee (see
 * round2's comment: every rounding in a quote favours the seller).
 * netBasic = ceil( listPrice * lengthFactor * (1 - discount/100) * (1 + markup/100) )
 * Neither percentage is printed — only the resulting price is.
 *
 * `markupPct` is a trailing optional argument, not inserted next to
 * `discountPct`, so every existing call site (none of which know about
 * markup) keeps compiling and behaving exactly as before. The two are meant
 * to be mutually exclusive per line — enforced in quoteReducer.ts, not here —
 * but the formula composes them rather than picking one, so a line that
 * somehow had both set would still price correctly instead of silently
 * dropping one.
 */
export function netBasic(
  listPrice: number,
  unit: LineItem["unit"],
  discountPct: number,
  basis?: PriceUnitBasis,
  category?: string,
  markupPct = 0
): number {
  const raw =
    listPrice *
    lengthFactor(unit, basis, category) *
    (1 - discountPct / 100) *
    (1 + markupPct / 100);
  return ceilClean(raw);
}

/** Line amount = netBasic (rounded first) × qty. */
export function lineAmount(item: LineItem): number {
  return (
    netBasic(
      item.listPrice,
      item.unit,
      item.discountPct,
      item.priceUnitBasis,
      item.category,
      item.markupPct
    ) * item.qty
  );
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
  /** Paise added to bring the grand total to a whole rupee. */
  roundOff: number;
  grandTotal: number;
};

/**
 * The quote's money, verified against the issued quote "Minimines Cleantech
 * Solutions 64": sub total 23,58,400 less 10% = 21,22,560, GST 1,91,030.40 each
 * side, total 25,04,620.80, rounded off by +0.20 to a flat 25,04,621.
 *
 * Category discounts are already baked into each line (they move with oil prices
 * and are set by hand); the additional discount is a single negotiated figure
 * applied to the whole quote after them.
 */
export function computeTotals(items: LineItem[], additionalDiscountPct = 0): Totals {
  const subTotal = round2(items.reduce((sum, it) => sum + lineAmount(it), 0));
  const pct = clampDiscount(additionalDiscountPct);
  const afterDiscount = round2(subTotal * (1 - pct / 100));
  const cgst = round2(afterDiscount * CGST_RATE);
  const sgst = round2(afterDiscount * SGST_RATE);
  const beforeRounding = round2(afterDiscount + cgst + sgst);
  // Quotes always go out at a whole rupee, rounded up, with the difference shown.
  const grandTotal = ceilClean(beforeRounding);
  const roundOff = round2(grandTotal - beforeRounding);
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
