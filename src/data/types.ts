// Core data model — see build spec §2 and SCHEMA_EXTENSION_v2.md.

export type BaseUnit = "MTR" | "NOS" | "LTR";
export type LineUnit = "MTR" | "LENGTH" | "NOS" | "LTR";

// How a row's list price maps to a sellable unit — schema v2 §2/§3.
export type PriceUnitBasis =
  | "PER_METER" // price is per metre; LENGTH multiplies by the category's standard length
  | "PER_LENGTH_6M" // price is per a fixed 6m length; LENGTH factor = 6
  | "PER_LENGTH_10FT" // price already covers a whole 10ft length; LENGTH factor = 1 (never re-multiply)
  | "PER_PIECE"; // price is per NOS/LTR piece; factor always 1

export type PriceRow = {
  category: string; // e.g. "UGD_FOAM"
  productFamily: string; // e.g. "uPVC UGD Foam Core"
  sizeMM: number; // 110 (0 when the row is identified by sizeInch/spec text instead)
  odMM?: number; // outer diameter, reference-only, when a product quotes both ID and OD
  sizeInch: string; // "" if none
  spec: string; // e.g. "SN8 Ring"  ("" = standard)
  joint: string; // e.g. "Ring"
  standard: string; // e.g. "IS16098-2"
  unit: BaseUnit; // base unit of the list price
  priceUnitBasis: PriceUnitBasis;
  listPricePerUnit: number; // per MTR for pipes, per NOS for fittings
  source: string;
  packet?: string; // std packing, reference-only — e.g. "50x4" (CPVC Fitting trading catalogue)
  box?: string; // std packing, reference-only — e.g. "200" (pieces per box)
};

export type LineItem = {
  id: string;
  isCustom: boolean;
  sectionId: string; // groups lines under a lettered header (see §6)
  category: string; // category key (matches a CategoryConfig; groups nothing pricing-wise)
  description: string; // printed text, e.g. "110MM SN8"
  qty: number; // >= 1 integer
  unit: LineUnit;
  listPrice: number; // per-unit list price (from sheet, or manual for custom)
  priceUnitBasis: PriceUnitBasis; // drives the LENGTH factor — schema v2 §3
  odMM?: number; // carried through for reference only; never affects pricing
  /**
   * 0..100, taken off listPrice. Each line's own value — discounts within one
   * category can genuinely differ by customer or negotiation, so nothing
   * shares this across lines (a category grouping existed once; removed —
   * it meant editing one line silently changed every other product in its
   * category). Mutually exclusive with markupPct on a given line — the
   * reducer zeroes whichever one a rep isn't actively setting.
   */
  discountPct: number;
  /**
   * 0..100, added ON TOP of listPrice rather than taken off it — for lines
   * priced from someone else's cost (a trading/supplier list) rather than our
   * own catalogue. Each line's own value, set once when the line is added and
   * free to edit independently afterward. Mutually exclusive with
   * discountPct on a given line — the reducer zeroes whichever one a rep
   * isn't actively setting.
   */
  markupPct: number;
  /**
   * The Disc. Price and Amount this line shows and prints — worked out once,
   * at the moment a rep sets the line's price, discount, markup, unit or qty
   * (see withFigures in quoteReducer.ts), then stored and only ever read.
   * A saved quote is a record of what was issued: opening, printing, editing,
   * revising or duplicating it never works these out again, so no later
   * change to the pricing rules can alter a quote a customer already has.
   */
  discPrice: number;
  amount: number;
  /**
   * The unit word printed beside the qty — "NO"/"NOS" for pieces (see
   * printedUnit in lib/units.ts). Stored for the same reason as the figures
   * above: a quote issued as "1 NOS" keeps printing "NOS".
   */
  unitLabel: string;
};

/** A line before its figures are worked out. */
export type LineInputs = Omit<LineItem, "discPrice" | "amount" | "unitLabel">;

export type Section = {
  id: string;
  letter: string; // "A", "B", ... ("" when ungrouped/custom-only)
  header: string;
};

export type Config = {
  signatories: string[];
  freightOptions: string[];
  paymentOptions: string[];
  termGst: string;
  termInsurance: string;
  termDelivery: string;
  termInspection: string;
  termUnload: string;
};
