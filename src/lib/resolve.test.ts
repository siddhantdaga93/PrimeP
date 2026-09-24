// Fixtures are real lines from real customer requests: the SNC email RFQ, the
// WhatsApp material list, and the Infosys BOQ. If these regress, quoting regresses.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { CATEGORY_CONFIGS } from "../data/categoryConfig";
import {
  resolveLine,
  resolveRequest,
  summarise,
  norm,
  sizeNumbers,
  sizeNumbersInOrder,
  firstSizeNumber,
  compareSizesInOrder,
  compareLabelsNaturally,
} from "./resolve";
import type { ParsedLine } from "./parseTypes";

const { prices } = loadSeed();

function line(patch: Partial<ParsedLine>): ParsedLine {
  return { raw: "test", qty: 1, ...patch };
}

describe("normalisation helpers", () => {
  it("ignores quoting and spacing differences", () => {
    expect(norm('4" (110mm)')).toBe(norm("4(110 mm)"));
  });

  it("resolves fractions so sizes compare numerically", () => {
    expect(sizeNumbers('2x1-1/2" (50x40mm)')).toEqual([1.5, 2, 40, 50]);
    expect(sizeNumbers('3/4" (20mm)')).toEqual([0.75, 20]);
    expect(sizeNumbers("110mm")).toEqual([110]);
  });

  it("firstSizeNumber reads the size as written, not the smallest one", () => {
    // The PPR Reducing Fitting convention: base pipe first, outlet second.
    expect(firstSizeNumber("75 x 20mm")).toBe(75);
    expect(firstSizeNumber("110 x 40mm")).toBe(110);
    expect(firstSizeNumber("25 x 20mm")).toBe(25);
    // A not-yet-split combined size still reads its real leading number —
    // not the fraction sizeNumbers() would make of "20/25".
    expect(firstSizeNumber("75 x 20/25/32mm")).toBe(75);
    // A genuine leading fraction (a different category's convention) still
    // resolves to its decimal value.
    expect(firstSizeNumber('1-1/4" x 32mm')).toBe(1.25);
  });

  it("compareSizesInOrder breaks a tie on the first number by the next one", () => {
    // The bug a first-number-only sort left behind: two sizes that share a
    // base pipe size need their outlet size compared too, or they're left in
    // whichever order the catalogue happened to list them.
    const sizes = ["50 x 40mm", "40 x 25mm", "40 x 20mm", "32 x 20mm", "40 x 32mm"];
    expect([...sizes].sort(compareSizesInOrder)).toEqual([
      "32 x 20mm",
      "40 x 20mm",
      "40 x 25mm",
      "40 x 32mm",
      "50 x 40mm",
    ]);
  });

  it("compareSizesInOrder treats a shorter size as smaller when it's a prefix", () => {
    expect(compareSizesInOrder("40mm", "40 x 20mm")).toBeLessThan(0);
    expect(compareSizesInOrder("40 x 20mm", "40mm")).toBeGreaterThan(0);
    expect(compareSizesInOrder("40mm", "40mm")).toBe(0);
  });

  it("sizeNumbersInOrder finds a fraction after a non-numeric prefix, not just at the very start", () => {
    // Regression: an earlier version anchored the fraction check to the
    // start of what was left to parse, so once "20" was consumed, "mm x
    // 1/2\"" no longer itself started with a digit and the fraction was
    // never recognised — it split into the two bare numbers 1 and 2 instead
    // of 0.5. This is the exact "mm x inch" shape used by PPR_THREADED,
    // PE_PP_FITTING and MDPE_SADDLE.
    expect(sizeNumbersInOrder('20mm x 1/2"')).toEqual([20, 0.5]);
    expect(sizeNumbersInOrder('25mm x 3/4"')).toEqual([25, 0.75]);
    expect(sizeNumbersInOrder('40mm x 1-1/4"')).toEqual([40, 1.25]);
  });

  it("compareSizesInOrder sorts mm-x-inch sizes by the fraction's value, not its digits", () => {
    const sizes = ['25mm x 1"', '25mm x 1/2"', '25mm x 3/4"'];
    expect([...sizes].sort(compareSizesInOrder)).toEqual([
      '25mm x 1/2"',
      '25mm x 3/4"',
      '25mm x 1"',
    ]);
  });

  it("compareLabelsNaturally sorts embedded numbers by value, not by character", () => {
    // A plain alphabetical compare puts "PN10" before "PN9" (character '1' <
    // '9') and "SDR11" before "SDR13.5" only by coincidence — this is the bug
    // that made a real Spectra class list read Class 5, Plumbing, Class 4,
    // Cold Water, Class 3... instead of a sane order a rep can scan.
    expect(["PN20", "PN4", "PN10", "PN6", "PN9"].sort(compareLabelsNaturally)).toEqual([
      "PN4",
      "PN6",
      "PN9",
      "PN10",
      "PN20",
    ]);
    expect(["SDR41", "SDR11", "SDR13.5", "SDR6", "SDR9"].sort(compareLabelsNaturally)).toEqual([
      "SDR6",
      "SDR9",
      "SDR11",
      "SDR13.5",
      "SDR41",
    ]);
  });

  it("compareLabelsNaturally still sorts plain text alphabetically", () => {
    expect(["Tee", "Coupler", "Elbow 45", "Elbow 90", "Bend 45"].sort(compareLabelsNaturally)).toEqual([
      "Bend 45",
      "Coupler",
      "Elbow 45",
      "Elbow 90",
      "Tee",
    ]);
  });

  it("every category's Size dropdown can be sorted ascending with no crash or NaN", () => {
    // The concrete regression this fixes (PPR Reducing Fitting, PPR Weld
    // Saddle) was firstSizeNumber() itself misreading a value, not the sort
    // call — that's covered above and in defaultDescription.test.ts. This
    // instead runs every sizeInch category's real values through it, so a
    // future price-list format nothing here anticipated (one firstSizeNumber
    // can't parse into a number at all) fails a test instead of quietly
    // reordering a rep's dropdown around a NaN.
    const { prices } = loadSeed();
    for (const cfg of CATEGORY_CONFIGS) {
      if (!cfg.dropdowns.includes("sizeInch")) continue;
      const values = Array.from(
        new Set(prices.filter((p) => p.category === cfg.category).map((p) => p.sizeInch))
      );
      for (const v of values) {
        expect(Number.isFinite(firstSizeNumber(v)), `${cfg.category}: "${v}"`).toBe(true);
      }
    }
  });
});

describe("matching a clean pick", () => {
  it('quotes "110MM PVC COLLAR" once the model maps COLLAR -> Coupler and names the class', () => {
    const r = resolveLine(
      line({
        raw: "110MM PVC COLLAR",
        category: "SPECTRA_PVC_FITTING",
        productFamily: "Coupler",
        spec: "Moulded",
        size: '4" (110mm)',
        qty: 448,
        unit: "NOS",
      }),
      prices
    );
    expect(r.status).toBe("matched");
    if (r.status !== "matched") return;
    expect(r.row.listPricePerUnit).toBe(92);
    expect(r.qty).toBe(448);
    expect(r.unit).toBe("NOS");
  });

  it('leaves "110MM PVC COLLAR" for the rep when no class is given', () => {
    // Spectra sells three different 110mm couplers — moulded at Rs 92, and
    // fabricated 4KG and 6KG at Rs 64.20 and Rs 94.80. They used to be three
    // separately-named items ("Coupler", "Coupler 4KG", "Coupler 6KG") so a
    // bare "Coupler" hit exactly one; now the class is a Spec, and a customer
    // who didn't state one genuinely hasn't said which product they want.
    // Guessing here is a 30% price swing on a 448-piece line.
    const r = resolveLine(
      line({
        raw: "110MM PVC COLLAR",
        category: "SPECTRA_PVC_FITTING",
        productFamily: "Coupler",
        size: '4" (110mm)',
        qty: 448,
        unit: "NOS",
      }),
      prices
    );
    expect(r.status).toBe("ambiguous");
    if (r.status !== "ambiguous") return;
    expect(r.candidates.map((c) => c.spec).sort()).toEqual([
      "Fabricated 4KG",
      "Fabricated 6KG",
      "Moulded",
    ]);
  });

  it("matches a size written in a different notation than the catalogue", () => {
    // Model writes the mm pair; catalogue says '2x1-1/2" (50x40mm)'.
    const r = resolveLine(
      line({
        category: "SPECTRA_UPVC_FITTING",
        productFamily: "Reducing Tee",
        size: "50x40mm",
        qty: 5,
      }),
      prices
    );
    expect(r.status).toBe("matched");
    if (r.status !== "matched") return;
    expect(r.row.listPricePerUnit).toBe(114.1);
  });
});

describe("things we do not sell", () => {
  it('reports "75MM PVC SHOE" as unavailable rather than guessing', () => {
    const r = resolveLine(
      line({ raw: "75MM PVC SHOE", category: "SPECTRA_PVC_FITTING", productFamily: "Shoe", qty: 160 }),
      prices
    );
    expect(r.status).toBe("unavailable");
    if (r.status !== "unavailable") return;
    expect(r.reason).toContain("Shoe");
  });

  it("rejects 200ml CPVC solvent and offers the sizes we stock", () => {
    const r = resolveLine(
      line({
        raw: "200MLCPVC SOLVENT",
        category: "SPECTRA_CPVC_FITTING",
        productFamily: "Solvent",
        size: "200ml",
        qty: 152,
      }),
      prices
    );
    expect(r.status).toBe("unavailable");
    if (r.status !== "unavailable") return;
    const offered = r.nearest.map((n) => n.sizeInch);
    expect(offered).toContain("237ml");
    expect(offered.length).toBeGreaterThan(0);
  });

  it("rejects a pipe size we don't extrude (125mm PVC)", () => {
    const r = resolveLine(
      line({ category: "SPECTRA_PVC_PIPE", productFamily: "PVC Pipe", size: "125mm", qty: 5 }),
      prices
    );
    expect(r.status).toBe("unavailable");
  });
});

describe("ambiguity is surfaced, never guessed", () => {
  it('leaves a bare "2 inch elbow" for the rep to choose', () => {
    // Six categories carry a 2" elbow, from Rs 5.40 to Rs 910.
    const r = resolveLine(line({ raw: "2 inch elbow", productFamily: "Elbow 90", size: '2" (50mm)', qty: 20 }), prices);
    expect(r.status).toBe("ambiguous");
    if (r.status !== "ambiguous") return;
    expect(r.candidates.length).toBeGreaterThan(1);
    const cats = new Set(r.candidates.map((c) => c.category));
    expect(cats.size).toBeGreaterThan(1);
  });

  it("keeps Ring and Pasting socket bends distinct", () => {
    const r = resolveLine(
      line({ raw: "75MM PVC DOOR BEND", category: "SPECTRA_SWR_FITTING", productFamily: "Bend 87.5 Door", size: '2-1/2" (75mm)', qty: 144 }),
      prices
    );
    expect(r.status).toBe("ambiguous");
    if (r.status !== "ambiguous") return;
    expect(r.candidates).toHaveLength(2);
    // The two sockets are one item with two Specs now, not two items — the rep
    // still gets both to choose between, which is the point: a door bend for
    // ring-socket pipe won't seal a pasting-socket one.
    expect([...new Set(r.candidates.map((c) => c.productFamily))]).toEqual(["Bend 87.5 Door"]);
    expect(r.candidates.map((c) => c.spec).sort()).toEqual(["Pasting Socket", "Ring Socket"]);
  });
});

describe("correcting the customer's paperwork", () => {
  it("overrides a unit that makes no sense for the category", () => {
    // Real WhatsApp RFQ priced a coupler in "Lth" and a pipe in "Tin".
    const r = resolveLine(
      line({
        category: "SPECTRA_CPVC_FITTING",
        productFamily: "Coupler",
        size: '3/4" (20mm)',
        qty: 96,
        unit: "MTR",
      }),
      prices
    );
    expect(r.status).toBe("matched");
    if (r.status !== "matched") return;
    expect(r.unit).toBe("NOS");
    expect(r.notes.join(" ")).toContain("isn't valid here");
  });

  it("falls back to a whole-catalogue search when the model invents a category", () => {
    const r = resolveLine(
      line({ category: "NOT_A_REAL_CATEGORY", productFamily: "Nahani Trap", size: '4x2" (110x63mm)', qty: 35 }),
      prices
    );
    expect(r.status).toBe("matched");
    if (r.status !== "matched") return;
    expect(r.row.listPricePerUnit).toBe(98.2);
    expect(r.notes.join(" ")).toContain("unknown category");
  });

  it("still quotes when the requested class doesn't exist in that size", () => {
    const r = resolveLine(
      line({ category: "SPECTRA_PVC_PIPE", productFamily: "PVC Pipe", size: "20mm (1/2\")", spec: "Class 1 (2.5KG)", qty: 10 }),
      prices
    );
    // 20mm has no Class 1; the rep should see what 20mm does come in.
    expect(["matched", "ambiguous"]).toContain(r.status);
    if (r.status === "ambiguous") expect(r.notes.join(" ")).toContain("alternatives");
  });
});

describe("a whole request", () => {
  it("sorts a mixed WhatsApp list into the three buckets", () => {
    const resolutions = resolveRequest(
      {
        customer: { name: "SNC" },
        lines: [
          line({ raw: "110MM PVC COLLAR", category: "SPECTRA_PVC_FITTING", productFamily: "Coupler", spec: "Moulded", size: '4" (110mm)', qty: 448 }),
          line({ raw: "75MM PVC SHOE", category: "SPECTRA_PVC_FITTING", productFamily: "Shoe", qty: 160 }),
          line({ raw: "75MM PVC DOOR BEND", category: "SPECTRA_SWR_FITTING", productFamily: "Bend 87.5 Door", size: '2-1/2" (75mm)', qty: 144 }),
        ],
      },
      prices
    );
    const s = summarise(resolutions);
    expect(s).toEqual({ matched: 1, ambiguous: 1, unavailable: 1, total: 3 });
  });
});

describe("ID/OD-sized products (DWC, casing)", () => {
  // A real enquiry: "HDPE DWC PIPE ID 38 M OD 50 MM". The digest used to list
  // only the ID, so the model read 38 and 50 as two sizes and gave up.
  const dwc = (size: string) =>
    resolveLine(line({ raw: "HDPE DWC PIPE ID 38 OD 50", category: "DWC_ELEC", productFamily: "DWC Electrical Pipe", size, qty: 2500, unit: "MTR" }), prices);

  it("matches the ID label the digest tells the model to copy", () => {
    const r = dwc("38mm");
    expect(r.status).toBe("matched");
    if (r.status === "matched") expect(r.row.odMM).toBe(50);
  });

  it("also matches when the model copies the label with its OD", () => {
    const r = dwc("38mm · OD 50mm");
    expect(r.status).toBe("matched");
    if (r.status === "matched") expect(r.row.sizeMM).toBe(38);
  });

  it("recognises ID and OD written together as one pipe", () => {
    const r = dwc("ID 38mm OD 50mm");
    expect(r.status).toBe("matched");
    if (r.status === "matched") expect(r.row.sizeMM).toBe(38);
  });

  it("still picks the 50mm-ID pipe when the customer means 50mm ID", () => {
    const r = dwc("50mm");
    expect(r.status).toBe("matched");
    if (r.status === "matched") expect(r.row.odMM).toBe(63);
  });
});

describe("a line the model could not identify", () => {
  it("is priced by hand with the model's reason, not offered catalogue order", () => {
    // This produced a dropdown of the first twelve HDPE pressure pipes for a
    // DWC enquiry — rows that were first in the CSV, not near-misses.
    const r = resolveLine(line({ raw: "HDPE DWC PIPE ID 38 OD 50", qty: 2500, note: "size not found" }), prices);
    expect(r.status).toBe("unavailable");
    if (r.status !== "unavailable") return;
    expect(r.nearest).toEqual([]);
    expect(r.reason).toContain("couldn't identify the product");
    expect(r.reason).toContain("size not found");
  });

  it("treats an invented category with no product the same way", () => {
    const r = resolveLine(line({ category: "NOT_A_REAL_CATEGORY", size: "38mm", qty: 1 }), prices);
    expect(r.status).toBe("unavailable");
  });
});
