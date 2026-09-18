// The contract between the parse endpoint (api/parse.ts) and the resolver
// (resolve.ts). Deliberately price-free: the model returns a *pick* describing
// which catalogue entry it believes the customer meant, and resolve.ts is the only
// thing that ever turns a pick into money.
import type { LineUnit } from "../data/types";
import type { CompanyKey } from "./companies";

/** One line the model extracted from the customer's request. */
export type ParsedLine = {
  /** The customer's own wording, kept verbatim so the rep can always see the source. */
  raw: string;
  /** Category key copied from the digest, e.g. "SPECTRA_PVC_FITTING". */
  category?: string;
  /** Product family copied from the digest, e.g. "Coupler". */
  productFamily?: string;
  /** Size string copied verbatim from the digest, e.g. '4" (110mm)'. */
  size?: string;
  /** Spec/class copied from the digest, e.g. "6KG". */
  spec?: string;
  qty: number;
  /** What the model thinks the unit is; validated against the category by the resolver. */
  unit?: LineUnit;
  /** Anything the rep should know — e.g. 'customer wrote "COLLAR"'. */
  note?: string;
};

/**
 * One priced line from a trading/supplier list — the trading-import
 * counterpart of ParsedLine, deliberately breaking that type's "never a
 * price" rule (see the header comment above): the whole point of this flow
 * is that the price comes from someone else's document, not our catalogue.
 */
export type TradingLine = ParsedLine & {
  /** The price for this line exactly as printed in the source document —
   * never looked up from our own catalogue. This is the number about to be
   * marked up. */
  price: number;
  /**
   * A clean one-line description, used only when nothing in our catalogue
   * matched (so there's no defaultDescription to fall back to) — the same
   * job `raw` already does, minus the price and surrounding clutter a
   * document row carries.
   */
  description: string;
};

/** Everything the model pulled out of a trading/supplier price list. */
export type TradingRequest = {
  lines: TradingLine[];
  /** Rows skipped as non-items — headers, terms, totals. */
  ignored?: string[];
};

/** Everything the model pulled out of one customer request. */
export type ParsedRequest = {
  customer: {
    name?: string;
    kindAttnTitle?: string;
    kindAttnName?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    mobile?: string;
    gst?: string;
  };
  company?: CompanyKey;
  lines: ParsedLine[];
  /**
   * Rows the model deliberately skipped — civil works in a BOQ, headers, totals.
   * Surfaced so the rep can confirm nothing relevant was silently dropped.
   */
  ignored?: string[];
};
