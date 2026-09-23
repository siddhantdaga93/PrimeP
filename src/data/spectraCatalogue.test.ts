// The Spectra rows, checked against the printed price list
// (SPECTRA_PRICE LIST_01_06_2026_Ver2).
//
// Spectra is a traded brand: we resell it at its own list price, so unlike the
// PPF ranges there is no internal source to cross-check against — the PDF is
// the only truth, and an entry error is invisible until a customer disputes an
// invoice. Every expectation below was verified against the *rendered* page,
// not against extracted text: this PDF drops cells under text extraction (two
// CPVC ASTM rates read as blank when they are plainly printed), so anything
// read out of it mechanically has to be confirmed by eye before it's trusted.
import { describe, it, expect } from "vitest";
import { loadSeed } from "./sheet";
import { getCategoryConfig } from "./categoryConfig";
import type { PriceRow } from "./types";

const { prices } = loadSeed();

const FITTING_CATEGORIES = [
  "SPECTRA_PVC_FITTING",
  "SPECTRA_UPVC_FITTING",
  "SPECTRA_CPVC_FITTING",
  "SPECTRA_SWR_FITTING",
] as const;

function rowsIn(category: string): PriceRow[] {
  return prices.filter((p) => p.category === category);
}

function priceOf(category: string, family: string, spec: string, sizeFragment: string): number {
  const found = rowsIn(category).filter(
    (p) => p.productFamily === family && p.spec === spec && p.sizeInch.includes(sizeFragment)
  );
  if (found.length !== 1) {
    throw new Error(
      `expected exactly 1 ${category} ${family} / ${spec} / ${sizeFragment}, got ${found.length}`
    );
  }
  return found[0].listPricePerUnit;
}

describe("rows that were missing or mis-entered", () => {
  it("has the 110mm row of every PVC fitting table that runs to 110mm", () => {
    // Three tables on the PVC FITTINGS sheet run to 110mm and their last row
    // was dropped when the sheet was first entered — invisible because each
    // table still looked complete, just one size shorter than it is.
    expect(priceOf("SPECTRA_PVC_FITTING", "FTA", "", "110mm")).toBe(117.4);
    expect(priceOf("SPECTRA_PVC_FITTING", "MTA", "", "110mm")).toBe(95);
    expect(priceOf("SPECTRA_PVC_FITTING", "End Cap Threaded", "", "110mm")).toBe(76.65);
  });

  it("puts the 75mm PVC pipe prices in the classes the sheet prints them under", () => {
    // This row was entered one column to the right: 685 landed in Class 3 and
    // 990 in Class 4, which doesn't exist at 75mm. A customer asking for 75mm
    // Class 3 would have been quoted the Class 2 price.
    const at75 = (spec: string) =>
      rowsIn("SPECTRA_PVC_PIPE").find((p) => p.sizeMM === 75 && p.spec === spec);
    expect(at75("Class 2 (4KG)")?.listPricePerUnit).toBe(685);
    expect(at75("Class 3 (6KG)")?.listPricePerUnit).toBe(990);
    expect(at75("Class 4 (8KG)")).toBeUndefined();
  });

  it("reads the PVC pipe NON-ISI column as Non-ISI, not as Cold Water", () => {
    // COLD WATER SDR 11 is populated for 25mm and 32mm only; everything from
    // 40mm up sits in NON-ISI. All eight were filed under Cold Water, which is
    // a different pipe at a different spec.
    const bySpec = (spec: string) =>
      rowsIn("SPECTRA_PVC_PIPE")
        .filter((p) => p.spec === spec)
        .map((p) => p.sizeMM)
        .sort((a, b) => a - b);
    expect(bySpec("Cold Water SDR11 5MTR")).toEqual([25, 32]);
    expect(bySpec("Non-ISI")).toEqual([40, 50, 63, 75, 90, 110]);
  });

  it("gives CPVC Reducing Bush its own mm sizes, not the Reducer's", () => {
    // The first two rows carried 20x15 and 25x15, copied from the REDUCER
    // table directly above. The sheet reads 25x20 and 32x20.
    expect(priceOf("SPECTRA_CPVC_FITTING", "Reducing Bush", "", "25x20mm")).toBe(14.45);
    expect(priceOf("SPECTRA_CPVC_FITTING", "Reducing Bush", "", "32x20mm")).toBe(28.3);
  });

  it("keeps the CPVC 80mm ASTM rates the sheet prints", () => {
    // Guarding a near-miss rather than a bug: these two read as blank under
    // text extraction and were very nearly deleted as fabricated. They are
    // printed on the page.
    const at80 = (spec: string) =>
      rowsIn("SPECTRA_CPVC_PIPE").find((p) => p.sizeMM === 80 && p.spec === spec);
    expect(at80("SCH-40 3MTR")?.listPricePerUnit).toBe(4435);
    expect(at80("SCH-80 3MTR")?.listPricePerUnit).toBe(6025);
  });
});

describe("the shape the Item / Class / Size picker depends on", () => {
  it("declares Class between Item and Size on every fitting range", () => {
    for (const category of FITTING_CATEGORIES) {
      expect(getCategoryConfig(category)?.dropdowns).toEqual([
        "productFamily",
        "spec",
        "sizeInch",
      ]);
    }
  });

  it("narrows to exactly one row once Item, Class and Size are picked", () => {
    // What the picker actually relies on: LineBuilder only offers "Add line"
    // when the three dropdowns leave a single row. A duplicate here would show
    // the rep a complete selection that silently refuses to add.
    for (const category of FITTING_CATEGORIES) {
      const seen = new Map<string, number>();
      for (const row of rowsIn(category)) {
        const key = `${row.productFamily}|${row.spec}|${row.sizeInch}`;
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
      const duplicated = [...seen].filter(([, n]) => n > 1).map(([k]) => `${category} ${k}`);
      expect(duplicated).toEqual([]);
    }
  });

  it("splits the PVC pressure classes off the item name", () => {
    const elbow = rowsIn("SPECTRA_PVC_FITTING").filter((p) => p.productFamily === "Elbow");
    expect([...new Set(elbow.map((p) => p.spec))].sort()).toEqual([
      "HW (Heavy)",
      "LW (Light)",
      "PN4 (4KG)",
      "PN6 (6KG)",
    ]);
    // ...and no item still carries its class in its name.
    const families = new Set(rowsIn("SPECTRA_PVC_FITTING").map((p) => p.productFamily));
    for (const stale of ["Elbow HW", "Tee PN6", "Coupler 4KG", "Bend 6KG", "Repair Coupler (4KG)"]) {
      expect(families.has(stale)).toBe(false);
    }
  });

  it("splits the SWR socket type off the item name, on every row", () => {
    const swr = rowsIn("SPECTRA_SWR_FITTING");
    for (const row of swr) {
      expect(row.spec === "Ring Socket" || row.spec === "Pasting Socket").toBe(true);
      expect(row.productFamily).not.toMatch(/Socket\)$/);
    }
    // The 11 fittings sold for both sockets are one item with two classes.
    const coupler = swr.filter((p) => p.productFamily === "Coupler");
    expect([...new Set(coupler.map((p) => p.spec))].sort()).toEqual([
      "Pasting Socket",
      "Ring Socket",
    ]);
  });

  it("sorts the Item and Class dropdowns on every Spectra range, PPF's not", () => {
    for (const category of prices
      .map((p) => p.category)
      .filter((c) => c.startsWith("SPECTRA_"))) {
      expect(getCategoryConfig(category)?.sortOptions).toBe(true);
    }
    // HDPE_EF_FITTING's item order follows its price sheet's own columns.
    expect(getCategoryConfig("HDPE_EF_FITTING")?.sortOptions).toBeUndefined();
  });
});
