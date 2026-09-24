// A compact, human-readable description of what we actually sell, built from the
// live price rows and fed to the model as context when parsing a customer request.
//
// Why a digest and not the whole price list: the full catalogue is ~1,766 rows and
// ~24k tokens, and shipping prices to the model invites it to quote one. The model
// only ever needs to know *what exists* so it can map a customer's wording onto our
// vocabulary ("COLLAR" -> Coupler, "REDUCER" -> Reducing Socket, "Tin" is not a unit
// for pipe). Resolving the actual price stays in resolve.ts, against the real rows,
// so an invented price is structurally impossible.
//
// Sizes are listed per category rather than per product family: the union keeps the
// digest small, and resolve.ts is the thing that checks whether a specific
// family+size combination genuinely exists.
import type { PriceRow } from "../data/types";
import { CATEGORY_CONFIGS, categoryLabel, referenceLabel, type BrandKey } from "../data/categoryConfig";

/** Human-readable size for one row, preferring the descriptive inch text when present. */
export function sizeLabel(row: PriceRow): string {
  const inch = (row.sizeInch ?? "").trim();
  const mm = row.sizeMM > 0 ? `${row.sizeMM}mm` : "";
  if (inch && mm) return `${mm} (${inch})`;
  if (inch) return inch;
  return mm;
}

/**
 * The size as the model should *read* it: the main label plus whatever
 * secondary dimension a row carries in odMM, for the few categories that are
 * picked by one dimension but sold under two.
 *
 * DWC pipes and threaded casing are named by inner diameter ("38mm") while
 * customers routinely describe them by both ("ID 38 OD 50"). With only the ID
 * listed, the model read a real enquiry for 38/50 DWC as two different sizes —
 * "DWC_ELEC has 38mm and 50mm as separate sizes" — and gave up on a product we
 * make. The second number is appended after a "·" so the model can recognise
 * the pairing while copying only the part before it into `size`; resolve.ts
 * accepts either. Labelled via referenceLabel rather than a literal "OD" —
 * for HDPE_PLB, picked by OD, odMM itself holds the ID (see the HDPE_PLB
 * category entry), so the fixed word "OD" would print backwards there.
 */
export function digestSizeLabel(row: PriceRow): string {
  const base = sizeLabel(row);
  if (!row.odMM || row.odMM <= 0) return base;
  return `${base} · ${referenceLabel(row.category, "odMM")} ${row.odMM}mm`;
}

function distinct(values: string[]): string[] {
  return Array.from(new Set(values.filter((v) => v.trim() !== "")));
}

/** Sort sizes so numeric-leading ones read in ascending order, others alphabetically. */
function sortSizes(sizes: string[]): string[] {
  return sizes.slice().sort((a, b) => {
    const na = parseFloat(a);
    const nb = parseFloat(b);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a.localeCompare(b);
  });
}

const BRAND_NOTE: Record<BrandKey, string> = {
  PPF: "our own manufacture",
  SPECTRA: "Spectra, traded stock",
  PE_PP: "PE/PP compression fittings, traded stock",
};

export type CategoryDigest = {
  category: string;
  label: string;
  brand: BrandKey;
  units: string[];
  families: string[];
  sizes: string[];
  specs: string[];
  rowCount: number;
  /** True when this category's sizes are inner diameters with a known OD. */
  hasOuterDiameter: boolean;
};

/** Structured per-category summary — the raw material for the text digest. */
export function summariseCatalogue(prices: PriceRow[]): CategoryDigest[] {
  const byCategory = new Map<string, PriceRow[]>();
  for (const row of prices) {
    const list = byCategory.get(row.category);
    if (list) list.push(row);
    else byCategory.set(row.category, [row]);
  }

  // Follow CATEGORY_CONFIGS order so the digest groups PPF before Spectra, and
  // include any category present in the data but missing a config (shouldn't
  // happen, but a silent omission here would make products unquotable).
  const configured = CATEGORY_CONFIGS.map((c) => c.category);
  const extras = [...byCategory.keys()].filter((c) => !configured.includes(c));
  const ordered = [...configured, ...extras];

  const out: CategoryDigest[] = [];
  for (const category of ordered) {
    const rows = byCategory.get(category);
    if (!rows || rows.length === 0) continue;
    const config = CATEGORY_CONFIGS.find((c) => c.category === category);
    out.push({
      category,
      label: categoryLabel(category),
      brand: config?.brand ?? "PPF",
      units: distinct(config?.unitOptions ?? rows.map((r) => r.unit)),
      families: distinct(rows.map((r) => r.productFamily)).sort(),
      sizes: sortSizes(distinct(rows.map(digestSizeLabel))),
      specs: distinct(rows.map((r) => r.spec)).sort(),
      rowCount: rows.length,
      hasOuterDiameter: rows.some((r) => (r.odMM ?? 0) > 0),
    });
  }
  return out;
}

/**
 * The text block handed to the model. Kept deliberately terse — every token here is
 * paid on each request (mitigated by prompt caching, since it only changes when the
 * price list does).
 */
export function buildCatalogueDigest(prices: PriceRow[]): string {
  const summaries = summariseCatalogue(prices);
  const lines: string[] = [];

  for (const s of summaries) {
    lines.push(
      `## ${s.category} — "${s.label}" (${BRAND_NOTE[s.brand]}) — quoted in ${s.units.join(" or ")}`
    );
    lines.push(`items: ${s.families.join(", ")}`);
    lines.push(`sizes: ${s.sizes.join(", ")}`);
    if (s.hasOuterDiameter) {
      // Which dimension is the main size and which is the "· N mm" extra
      // differs by category (see digestSizeLabel) — HDPE_PLB is picked by OD
      // with odMM carrying the ID, the reverse of DWC/CASING, so the note
      // has to say so correctly rather than assume "sizes are the ID" for
      // every category that has a second dimension.
      lines.push(
        referenceLabel(s.category, "odMM") === "ID"
          ? 'size note: sizes here are the OUTER diameter (OD); the ID after "·" is the matching inner diameter. ' +
              'A customer writing OD and ID together (e.g. "OD 63 ID 50") means ONE pipe — put only the OD size in `size`, e.g. 63mm.'
          : 'size note: sizes here are the INNER diameter (ID); the OD after "·" is the matching outer diameter. ' +
              'A customer writing ID and OD together (e.g. "ID 38 OD 50") means ONE pipe — put only the ID size in `size`, e.g. 38mm.'
      );
    }
    if (s.specs.length > 0) lines.push(`spec/class: ${s.specs.join(", ")}`);
    lines.push("");
  }

  return lines.join("\n").trim();
}
