import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import {
  buildCatalogueDigest,
  summariseCatalogue,
  sizeLabel,
} from "./catalogueDigest";
import type { PriceRow } from "../data/types";

const { prices } = loadSeed();

function row(patch: Partial<PriceRow>): PriceRow {
  return {
    category: "X",
    productFamily: "F",
    sizeMM: 0,
    sizeInch: "",
    spec: "",
    joint: "",
    standard: "",
    unit: "NOS",
    priceUnitBasis: "PER_PIECE",
    listPricePerUnit: 1,
    source: "test",
    ...patch,
  };
}

describe("sizeLabel", () => {
  it("shows mm and inch together when a row carries both (pipes)", () => {
    expect(sizeLabel(row({ sizeMM: 110, sizeInch: '4"' }))).toBe('110mm (4")');
  });

  it("uses the descriptive inch text alone for item-style rows (fittings)", () => {
    // Fitting rows keep SizeMM at 0 and put everything in SizeInch.
    expect(sizeLabel(row({ sizeMM: 0, sizeInch: '2x1-1/2" (50x40mm)' }))).toBe(
      '2x1-1/2" (50x40mm)'
    );
  });

  it("falls back to mm when there is no inch text", () => {
    expect(sizeLabel(row({ sizeMM: 63, sizeInch: "" }))).toBe("63mm");
  });
});

describe("summariseCatalogue", () => {
  const summaries = summariseCatalogue(prices);

  it("covers every category present in the price list", () => {
    const inData = new Set(prices.map((p) => p.category));
    const inDigest = new Set(summaries.map((s) => s.category));
    expect(inDigest).toEqual(inData);
  });

  it("accounts for every price row", () => {
    const total = summaries.reduce((sum, s) => sum + s.rowCount, 0);
    expect(total).toBe(prices.length);
  });

  it("splits PPF's own manufacture from Spectra traded stock", () => {
    const ppf = summaries.find((s) => s.category === "PVC_AGRI");
    const spectra = summaries.find((s) => s.category === "SPECTRA_PVC_FITTING");
    expect(ppf?.brand).toBe("PPF");
    expect(spectra?.brand).toBe("SPECTRA");
  });
});

describe("buildCatalogueDigest", () => {
  const digest = buildCatalogueDigest(prices);

  it("carries the vocabulary customers actually get wrong", () => {
    // Real RFQs say "COLLAR"/"COLLER" and "REDUCER"; the catalogue says Coupler
    // and Reducing Socket. The model can only bridge that if both names are here.
    expect(digest).toContain("Coupler");
    expect(digest).toContain("Reducing Socket");
    expect(digest).toContain("Non-Return Valve");
    expect(digest).toContain("Single Y (Ring Socket)");
  });

  it("states the correct unit per category so a garbage input UOM can be overridden", () => {
    // A real WhatsApp RFQ listed "32MM CPVC PIPE - Tin 112" and a coupler in "Lth".
    expect(digest).toMatch(/SPECTRA_CPVC_PIPE[^\n]*quoted in NOS/);
    expect(digest).toMatch(/PVC_AGRI[^\n]*quoted in MTR/);
  });

  it("never leaks a price into the model prompt", () => {
    // The guardrail that makes an invented price impossible: if the model can't
    // see prices, it can't quote one. Sample real prices and assert absence.
    for (const p of [4480, 12798, 3790, 244.6, 11630]) {
      expect(digest).not.toContain(String(p));
    }
    expect(digest.toLowerCase()).not.toContain("listprice");
    expect(digest).not.toContain("₹");
  });

  it("stays small enough to prompt-cache cheaply", () => {
    const approxTokens = digest.length / 3.5;
    // eslint-disable-next-line no-console
    console.log(
      `catalogue digest: ${digest.length} chars, ~${Math.round(approxTokens)} tokens`
    );
    if (process.env.DUMP_DIGEST) console.log("\n" + digest);
    expect(approxTokens).toBeLessThan(12000);
  });
});
