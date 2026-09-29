// The unit word a line prints.
//
// Pieces print "NO" for exactly one and "NOS" otherwise; MTR, LENGTH and LTR
// print as they are whatever the quantity. Worked out when a rep sets a line's
// qty or unit and then stored with the line, like its prices — so quotes
// issued before this rule keep the "NOS" they went out with.
import type { LineUnit } from "../data/types";

export function printedUnit(unit: LineUnit, qty: number): string {
  if (unit === "NOS") return qty === 1 ? "NO" : "NOS";
  return unit;
}

/**
 * What the unit dropdowns show for each unit. A closed native <select> always
 * echoes its selected <option>'s own label verbatim — it can't read qty to
 * pick "NO" vs "NOS" — so this is plain "NOS" rather than the old "NO(S)",
 * which showed literally on screen (editor Lines table and the Review
 * screen's custom-line Unit picker) any time a NOS custom line's dropdown was
 * visible, qty 1 or not. The correct singular/plural word still prints on the
 * actual quote either way — see printedUnit, which this doesn't touch.
 */
export const UNIT_OPTION_LABEL: Record<LineUnit, string> = {
  NOS: "NOS",
  MTR: "MTR",
  LENGTH: "LENGTH",
  LTR: "LTR",
};

/** Order of the unit dropdowns — pieces first, the usual custom line. */
export const UNIT_ORDER: LineUnit[] = ["NOS", "MTR", "LENGTH", "LTR"];
