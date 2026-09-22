// Which categories get a material/system prefix ahead of the part name, and
// why it matters: the printed quote is one flat list with no section headers
// (see defaultDescription's own comment), so "COUPLER 63MM" on its own says
// nothing about which pipe system it belongs to — and several categories
// genuinely share the exact same bare part names.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { defaultDescription } from "./quoteReducer";
import type { PriceRow } from "../data/types";

const { prices } = loadSeed();

function findRow(category: string, productFamily: string): PriceRow {
  const row = prices.find((p) => p.category === category && p.productFamily === productFamily);
  if (!row) throw new Error(`no ${category} row with productFamily "${productFamily}" in seed`);
  return row;
}

describe("defaultDescription — the real collision this exists to break", () => {
  it("prints a different, unambiguous line for the same part name in different categories", () => {
    // All four genuinely exist in the seed catalogue with this exact part name.
    const hdpeEf = defaultDescription(findRow("HDPE_EF_FITTING", "Coupler"));
    const ppr = defaultDescription(findRow("PPR_FITTING", "Coupler/Socket"));
    const cpvc = defaultDescription(findRow("SPECTRA_CPVC_FITTING", "Coupler"));
    const upvc = defaultDescription(findRow("SPECTRA_UPVC_FITTING", "Coupler"));

    expect(hdpeEf).toMatch(/^HDPE Electrofusion Coupler /);
    expect(ppr).toMatch(/^PPR Coupler\/Socket /);
    expect(cpvc).toMatch(/^CPVC Coupler /);
    expect(upvc).toMatch(/^UPVC Coupler /);

    // The whole point: four different products, four different printed lines.
    expect(new Set([hdpeEf, ppr, cpvc, upvc]).size).toBe(4);
  });
});

describe("defaultDescription — descriptionPrefix per category", () => {
  it("HDPE Electrofusion Fitting: 'HDPE Electrofusion' ahead of the part name", () => {
    expect(defaultDescription(findRow("HDPE_EF_FITTING", "Elbow 90"))).toMatch(
      /^HDPE Electrofusion Elbow 90 /
    );
  });

  it("PPR Fitting, Threaded, Reducing and Weld Saddle: 'PPR' ahead of the part name", () => {
    expect(defaultDescription(findRow("PPR_FITTING", "Elbow 45"))).toMatch(/^PPR Elbow 45 /);
    expect(defaultDescription(findRow("PPR_THREADED", "Female Threaded Elbow"))).toMatch(
      /^PPR Female Threaded Elbow /
    );
    expect(defaultDescription(findRow("PPR_REDUCING", "Reducing Elbow"))).toMatch(
      /^PPR Reducing Elbow /
    );
    expect(defaultDescription(findRow("PPR_SADDLE", "Female Threaded Weld Saddle"))).toMatch(
      /^PPR Female Threaded Weld Saddle /
    );
  });

  it("the four Spectra fitting ranges: their own material ahead of the part name", () => {
    expect(defaultDescription(findRow("SPECTRA_CPVC_FITTING", "Ball Valve (Long Handle)"))).toMatch(
      /^CPVC Ball Valve /
    );
    expect(defaultDescription(findRow("SPECTRA_UPVC_FITTING", "Ball Valve"))).toMatch(
      /^UPVC Ball Valve /
    );
    expect(defaultDescription(findRow("SPECTRA_PVC_FITTING", "Brass FTA"))).toMatch(/^PVC Brass FTA /);
    expect(defaultDescription(findRow("SPECTRA_SWR_FITTING", "Door Cap"))).toMatch(/^SWR Door Cap /);
  });

  it("leaves a category alone when its own productFamily already names the system", () => {
    // Prepending anything here would just repeat "PP Compression Fitting" or
    // "HDPE Pipe" — these categories were never ambiguous.
    expect(defaultDescription(findRow("PP_COMP_FITTING", "PP Compression Fitting"))).toMatch(
      /^PP Compression Fitting /
    );
    expect(defaultDescription(findRow("HDPE", "HDPE Pipe PE100"))).toMatch(/^HDPE Pipe PE100 /);
    expect(defaultDescription(findRow("PPH_FITTING", "PPH End Cap"))).toMatch(/^PPH End Cap /);
  });
});
