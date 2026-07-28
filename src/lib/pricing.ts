// THE PRICING FORMULA — spec §3, generalized in SCHEMA_EXTENSION_v2.md §3.
// Verified against 4 real quotes (v1) plus the v2 checklist rows. Do not change
// without re-running pricing.test.ts.
import type { LineItem, PriceUnitBasis } from "../data/types";
import { CGST_RATE, SGST_RATE } from "./constants";

/** Round to 2 decimal places (for money totals). */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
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
 * Net Basic price PER UNIT — rounded to the nearest whole rupee.
 * netBasic = round( listPrice * lengthFactor * (1 - discount/100) )
 * The discount % is internal and never printed.
 */
export function netBasic(
  listPrice: number,
  unit: LineItem["unit"],
  discountPct: number,
  basis?: PriceUnitBasis,
  category?: string
): number {
  const raw = listPrice * lengthFactor(unit, basis, category) * (1 - discountPct / 100);
  return Math.round(raw);
}

/** Line amount = netBasic (rounded first) × qty. */
export function lineAmount(item: LineItem): number {
  return (
    netBasic(item.listPrice, item.unit, item.discountPct, item.priceUnitBasis, item.category) *
    item.qty
  );
}

export type Totals = {
  subTotal: number;
  cgst: number;
  sgst: number;
  grandTotal: number;
};

/** Sub total, CGST 9%, SGST 9%, grand total — all to 2 decimals. */
export function computeTotals(items: LineItem[]): Totals {
  const subTotal = round2(items.reduce((sum, it) => sum + lineAmount(it), 0));
  const cgst = round2(subTotal * CGST_RATE);
  const sgst = round2(subTotal * SGST_RATE);
  const grandTotal = round2(subTotal + cgst + sgst);
  return { subTotal, cgst, sgst, grandTotal };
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
