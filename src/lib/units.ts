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

/** What the unit dropdowns show for each unit. */
export const UNIT_OPTION_LABEL: Record<LineUnit, string> = {
  NOS: "NO(S)",
  MTR: "MTR",
  LENGTH: "LENGTH",
  LTR: "LTR",
};

/** Order of the unit dropdowns — pieces first, the usual custom line. */
export const UNIT_ORDER: LineUnit[] = ["NOS", "MTR", "LENGTH", "LTR"];
