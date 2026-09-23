import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import {
  buildCatalogueDigest,
  digestSizeLabel,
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
    expect(digest).toContain("Single Y");
    // Ring vs Pasting socket used to be suffixed onto every SWR item name and
    // so appeared in `items:`. It's a Spec now, which is where the model has to
    // find it — a customer's "75MM PVC DOOR BEND" still has to reach both.
    expect(digest).toMatch(/SPECTRA_SWR_FITTING[\s\S]*?spec\/class:[^\n]*Ring Socket/);
    expect(digest).toMatch(/SPECTRA_SWR_FITTING[\s\S]*?spec\/class:[^\n]*Pasting Socket/);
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

describe("outer diameters", () => {
  it("shows the OD beside the ID for products sold by inner diameter", () => {
    expect(digestSizeLabel(row({ sizeMM: 38, odMM: 50 }))).toBe("38mm · OD 50mm");
  });

  it("shows the ID beside the OD for HDPE_PLB, sold the other way round", () => {
    // sizeMM/odMM are swapped at the data layer for this one category — see
    // the HDPE_PLB migration — so odMM holds the ID here, not the OD.
    expect(digestSizeLabel(row({ category: "HDPE_PLB", sizeMM: 63, odMM: 50 }))).toBe(
      "63mm · ID 50mm"
    );
  });

  it("leaves every other size exactly as it was", () => {
    expect(digestSizeLabel(row({ sizeMM: 110, sizeInch: '4"' }))).toBe('110mm (4")');
  });

  it("tells the model ID/OD pairs are one pipe, for every category that has them", () => {
    const digest = buildCatalogueDigest(prices);
    expect(digest).toContain("38mm · OD 50mm");
    for (const cat of ["DWC_ELEC", "DWC_DRAIN", "CASING"]) {
      const block = digest.split("## ").find((b) => b.startsWith(cat)) ?? "";
      expect(block).toContain("INNER diameter");
    }
    const hdpe = digest.split("## ").find((b) => b.startsWith("HDPE ")) ?? "";
    expect(hdpe).not.toContain("INNER diameter");
  });

  it("tells the model OD/ID pairs are one HDPE_PLB pipe, the other way round", () => {
    const digest = buildCatalogueDigest(prices);
    const block = digest.split("## ").find((b) => b.startsWith("HDPE_PLB")) ?? "";
    expect(block).toContain("OUTER diameter");
    expect(block).not.toContain("INNER diameter");
    expect(block).toMatch(/· ID \d+mm/);
  });
});
