// Turns the model's picks into real catalogue rows.
//
// This is the only path from a parsed request to a price, and it only ever returns
// rows that exist in the price list — so a hallucinated product or price cannot reach
// a quote. Every line lands in exactly one of three buckets:
//
//   matched      one catalogue row, ready to quote
//   ambiguous    several plausible rows, the rep picks one
//   unavailable  we don't sell it; the rep drops it or adds a manual line
//
// Matching runs in tiers, strictest first, because the model is told to copy sizes
// verbatim from the digest: an exact hit is the normal case and the looser tiers only
// catch near-misses (e.g. the model writing "50x40mm" for '2x1-1/2" (50x40mm)').
import type { PriceRow, LineUnit } from "../data/types";
import type { ParsedLine, ParsedRequest } from "./parseTypes";
import { getCategoryConfig } from "../data/categoryConfig";
import { digestSizeLabel, sizeLabel } from "./catalogueDigest";

export type Resolution =
  | {
      status: "matched";
      line: ParsedLine;
      row: PriceRow;
      qty: number;
      unit: LineUnit;
      /** Set when we had to correct something the model got wrong, e.g. a bogus unit. */
      notes: string[];
    }
  | {
      status: "ambiguous";
      line: ParsedLine;
      candidates: PriceRow[];
      notes: string[];
    }
  | {
      status: "unavailable";
      line: ParsedLine;
      reason: string;
      /** Closest things we do sell, to offer as an alternative. */
      nearest: PriceRow[];
    };

const MAX_CANDIDATES = 12;
const MAX_NEAREST = 4;

// --- normalisation -------------------------------------------------------

/** Lower-case, strip quotes/brackets/spaces, so '4" (110mm)' ~ '4"(110 mm)'. */
export function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/[""''"]/g, "")
    .replace(/[()\[\],]/g, "")
    .replace(/\s+/g, "")
    .trim();
}

/**
 * Every number in a size string, with fractions resolved, sorted.
 * '2x1-1/2" (50x40mm)' -> [1.5, 2, 40, 50]
 * Lets us compare sizes that are written in a different order or notation.
 */
export function sizeNumbers(value: string): number[] {
  let s = value.toLowerCase().replace(/[""''"]/g, "");
  const nums: number[] = [];

  // Mixed fractions first ("1-1/2" or "1 1/2" -> 1.5), then bare ("3/4" -> 0.75).
  s = s.replace(/(\d+)[\s-](\d+)\/(\d+)/g, (_m, whole, n, d) => {
    nums.push(Number(whole) + Number(n) / Number(d));
    return " ";
  });
  s = s.replace(/(\d+)\/(\d+)/g, (_m, n, d) => {
    nums.push(Number(n) / Number(d));
    return " ";
  });
  for (const m of s.matchAll(/\d+(?:\.\d+)?/g)) nums.push(Number(m[0]));

  return Array.from(new Set(nums)).sort((a, b) => a - b);
}

/**
 * Every number in a size string, in the order it's actually written — unlike
 * sizeNumbers() above, never re-ordered to put the smallest first. For a
 * "BASE x REDUCED" compound size (PPR Reducing Fitting's own convention:
 * "75 x 20mm" is always the bigger pipe reduced down to the smaller outlet,
 * never the other way round), sizeNumbers()[0] silently picks the *smaller*
 * number — sorting the whole category by outlet size instead of pipe size,
 * so a 75mm and a 110mm reducer land next to each other only by coincidence
 * of sharing a 20mm outlet. This is the size a rep actually starts from,
 * and — the reason every number is returned rather than just the first —
 * "40 x 25mm" and "40 x 20mm" need their SECOND number compared too, or a
 * sort using only the first would leave them in whatever order the
 * catalogue happened to list them, tied on 40. A slash-joined compound
 * ("20/25/32mm", from a row not yet split into one size each) resolves as a
 * fraction under sizeNumbers()'s rules — never meaningful here — so that
 * whole leading run is skipped in favour of the real sizes instead.
 */
export function sizeNumbersInOrder(value: string): number[] {
  const s = value.toLowerCase().replace(/[""''"]/g, "");
  const nums: number[] = [];
  // A single scan across the whole string, trying mixed-fraction then bare-
  // fraction then plain-number at every position (in that priority order) —
  // NOT chunk-by-chunk from an anchored start. An earlier, anchored version
  // of this (`^` against a shrinking `rest`) only ever looked for a fraction
  // at the very front of what was left to parse, so a fraction anywhere
  // after a non-numeric prefix — "20mm x 1/2"" (PPR_THREADED, PE_PP_FITTING'S
  // thread sizes, MDPE_SADDLE) — never reached the fraction check at all:
  // once "20" was consumed, "mm x 1/2" doesn't itself START with a digit, so
  // the bare-fraction regex (anchored to the start of THAT remainder) never
  // matched even though "1/2" sat right there in the middle of it, and the
  // plain-number fallback split it into 1 and 2. A global regex has no such
  // blind spot: it tries every alternative at every position as it scans.
  const pattern = /(\d+)[\s-](\d+)\/(\d+)|(\d+)\/(\d+)|(\d+(?:\.\d+)?)/g;
  for (const m of s.matchAll(pattern)) {
    if (m[1] !== undefined) {
      nums.push(Number(m[1]) + Number(m[2]) / Number(m[3]));
    } else if (m[4] !== undefined) {
      const n = Number(m[4]);
      const d = Number(m[5]);
      // Guards a not-yet-split combined size ("20/25/32mm") from being read
      // in reverse — n >= d is never a real fraction here, so fall back to
      // the two plain numbers, same as if no "/" joined them at all.
      if (n < d) nums.push(n / d);
      else nums.push(n, d);
    } else {
      nums.push(Number(m[6]));
    }
  }
  return nums;
}

/** The first number as it's actually written — see sizeNumbersInOrder(). */
export function firstSizeNumber(value: string): number {
  return sizeNumbersInOrder(value)[0] ?? 0;
}

/**
 * Compares two size strings by every number in reading order — "40 x 20mm"
 * before "40 x 25mm" before "50 x 20mm" — not just the first. Use for
 * Array.prototype.sort.
 */
export function compareSizesInOrder(a: string, b: string): number {
  const na = sizeNumbersInOrder(a);
  const nb = sizeNumbersInOrder(b);
  const len = Math.max(na.length, nb.length);
  for (let i = 0; i < len; i++) {
    const diff = (na[i] ?? 0) - (nb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Alphabetical compare for a dropdown label (Item/Class text, not a size),
 * treating embedded numbers by value rather than by character — so "PN9"
 * sorts before "PN10" and "SDR11" before "SDR13.5" instead of the other way
 * around. Use for Array.prototype.sort.
 */
export function compareLabelsNaturally(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function sameNumbers(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function isSubset(small: number[], big: number[]): boolean {
  return small.length > 0 && small.every((v) => big.includes(v));
}

// --- matching ------------------------------------------------------------

function matchesFamily(row: PriceRow, family: string): boolean {
  const a = norm(row.productFamily);
  const b = norm(family);
  if (a === b) return true;
  // The model may shorten ("Coupler" for "Coupler (Ring Socket)") or lengthen.
  return a.includes(b) || b.includes(a);
}

/**
 * Narrow by product family, exact names first.
 * Without the exact tier, "Coupler" would also drag in "Coupler 4KG" and
 * "Repair Coupler (6KG)" and turn a clean match into a needless choice — while
 * "Bend 87.5 Door" still correctly finds both the Ring and Pasting variants.
 */
function filterByFamily(rows: PriceRow[], family: string): PriceRow[] {
  const exact = rows.filter((r) => norm(r.productFamily) === norm(family));
  if (exact.length > 0) return exact;
  return rows.filter((r) => matchesFamily(r, family));
}

/**
 * Every number that identifies a row's size — its label plus, for ID-sized
 * products (DWC, casing), the outer diameter, so "ID 38 OD 50" is recognised
 * as the single 38/50 pipe rather than as two sizes neither of which fits.
 */
function rowSizeNumbers(row: PriceRow): number[] {
  const nums = sizeNumbers(sizeLabel(row));
  if (row.odMM && row.odMM > 0 && !nums.includes(row.odMM)) nums.push(row.odMM);
  return nums.sort((a, b) => a - b);
}

/** Narrow rows down by size, strictest tier that still yields something. */
function filterBySize(rows: PriceRow[], size: string): PriceRow[] {
  // The model may copy the ID label ("38mm") or the digest's full label with
  // the OD ("38mm · OD 50mm"); both are exact.
  const exact = rows.filter(
    (r) => norm(sizeLabel(r)) === norm(size) || norm(digestSizeLabel(r)) === norm(size)
  );
  if (exact.length > 0) return exact;

  const wanted = sizeNumbers(size);
  if (wanted.length === 0) return [];

  const equal = rows.filter((r) => sameNumbers(rowSizeNumbers(r), wanted));
  if (equal.length > 0) return equal;

  const subset = rows.filter((r) => isSubset(wanted, rowSizeNumbers(r)));
  return subset;
}

/** Validate the model's unit against what the category is actually sold in. */
function resolveUnit(row: PriceRow, requested: LineUnit | undefined, notes: string[]): LineUnit {
  const allowed = getCategoryConfig(row.category)?.unitOptions ?? [];
  if (allowed.length === 0) return requested ?? row.unit;
  if (requested && allowed.includes(requested)) return requested;
  const fallback = allowed[0];
  if (requested) {
    // Real RFQs carry nonsense units — a pipe in "Tin", a coupler in "Lth".
    notes.push(`unit "${requested}" isn't valid here — using ${fallback}`);
  }
  return fallback;
}

function nearestRows(rows: PriceRow[], line: ParsedLine): PriceRow[] {
  const family = line.productFamily;
  const pool = family ? rows.filter((r) => matchesFamily(r, family)) : rows;
  return pool.slice(0, MAX_NEAREST);
}

/** Resolve one parsed line against the price list. */
export function resolveLine(line: ParsedLine, prices: PriceRow[]): Resolution {
  const notes: string[] = [];

  // 0. Nothing to go on. With neither a category nor a product family the
  //    steps below would "narrow" the whole catalogue down to its first dozen
  //    rows and offer them as candidates — which is how an enquiry for DWC pipe
  //    got a dropdown of HDPE pressure pipes. Those are not near-misses; they
  //    are catalogue order. Say plainly that the product wasn't identified, and
  //    carry the model's own explanation so the rep sees why.
  if (!line.category && !line.productFamily) {
    return {
      status: "unavailable",
      line,
      reason: line.note
        ? `couldn't identify the product — ${line.note}`
        : "couldn't identify the product",
      nearest: [],
    };
  }

  // 1. Category. An unknown key means the model invented one — fall back to
  //    searching everything rather than failing outright.
  let rows = prices;
  if (line.category) {
    const inCategory = prices.filter((r) => r.category === line.category);
    if (inCategory.length > 0) rows = inCategory;
    else if (!line.productFamily) {
      // An invented category and no family is the same "nothing to go on" as
      // step 0 — searching everything would only surface catalogue order.
      return {
        status: "unavailable",
        line,
        reason: line.note
          ? `couldn't identify the product — ${line.note}`
          : "couldn't identify the product",
        nearest: [],
      };
    } else notes.push(`unknown category "${line.category}" — searched the whole catalogue`);
  }
  const categoryRows = rows;

  // 2. Product family.
  if (line.productFamily) {
    const byFamily = filterByFamily(rows, line.productFamily);
    if (byFamily.length === 0) {
      return {
        status: "unavailable",
        line,
        reason: `we don't make "${line.productFamily}"`,
        nearest: [],
      };
    }
    rows = byFamily;
  }
  const familyRows = rows;

  // 3. Size.
  if (line.size) {
    const bySize = filterBySize(rows, line.size);
    if (bySize.length === 0) {
      return {
        status: "unavailable",
        line,
        reason: `${line.productFamily ?? "this item"} isn't available in ${line.size}`,
        nearest: nearestRows(familyRows, line),
      };
    }
    rows = bySize;
  }

  // 4. Spec/class — dropped rather than failed if it contradicts, since the rep can
  //    see the alternatives and the size is the stronger signal.
  if (line.spec && rows.length > 1) {
    const bySpec = rows.filter((r) => norm(r.spec) === norm(line.spec!));
    if (bySpec.length > 0) rows = bySpec;
    else notes.push(`no "${line.spec}" in this size — showing the alternatives`);
  }

  if (rows.length === 0) {
    return {
      status: "unavailable",
      line,
      reason: "no matching product",
      nearest: nearestRows(categoryRows, line),
    };
  }

  if (rows.length === 1) {
    const row = rows[0];
    return {
      status: "matched",
      line,
      row,
      qty: line.qty > 0 ? line.qty : 1,
      unit: resolveUnit(row, line.unit, notes),
      notes,
    };
  }

  // Without a product family we never narrowed at all, so these "candidates"
  // are just the first rows of whatever pool we searched — they are not
  // near-misses, and presenting them as a shortlist invites a rep to pick one
  // because it was offered. Say so, so the list reads as what it is.
  if (!line.productFamily) {
    notes.push("no product named — these are only the first matches in this category");
  }

  return { status: "ambiguous", line, candidates: rows.slice(0, MAX_CANDIDATES), notes };
}

export function resolveRequest(request: ParsedRequest, prices: PriceRow[]): Resolution[] {
  return request.lines.map((line) => resolveLine(line, prices));
}

/** Counts for the confirm screen's summary header. */
export function summarise(resolutions: Resolution[]) {
  return {
    matched: resolutions.filter((r) => r.status === "matched").length,
    ambiguous: resolutions.filter((r) => r.status === "ambiguous").length,
    unavailable: resolutions.filter((r) => r.status === "unavailable").length,
    total: resolutions.length,
  };
}
