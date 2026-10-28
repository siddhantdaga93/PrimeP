// PRIME PPR price list, w.e.f. 01.08.2023: the Female and Male Threaded Union rows.
//
// Each has six prices, under 20-1/2", 25-3/4", 32-1", 40-1 1/4", 50-1 1/2" and
// 63-2". The empty cells between them vanish when the sheet is read as plain
// text, so the prices were filed one size too high from the third one on, 32-1"
// was missing, and a 75mm x 2-1/2" price appeared that the sheet doesn't have.
// Read by column position, the sheet says:
import { describe, it, expect } from "vitest";
import { loadSeed } from "./sheet";

const { prices } = loadSeed();

function union(family: string): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const p of prices) {
    if (p.category === "PPR_THREADED" && p.productFamily === family) {
      (out[p.sizeInch] ??= []).push(p.listPricePerUnit);
    }
  }
  return out;
}

describe("PPR threaded unions match the 01.08.2023 price list", () => {
  it("Female Threaded Union: six sizes, each at the price under its own column", () => {
    expect(union("Female Threaded Union")).toEqual({
      '20mm x 1/2"': [855, 855],
      '25mm x 3/4"': [1194, 1194],
      '32mm x 1"': [1709, 1709],
      '40mm x 1-1/4"': [2757, 2757],
      '50mm x 1-1/2"': [5128, 5128],
      '63mm x 2"': [8175, 8175],
    });
  });

  it("Male Threaded Union: 32 x 1\" is 1884 and 40 x 1-1/4\" is 3242", () => {
    expect(union("Male Threaded Union")).toEqual({
      '20mm x 1/2"': [868, 868],
      '25mm x 3/4"': [1238, 1238],
      '32mm x 1"': [1884, 1884],
      '40mm x 1-1/4"': [3242, 3242],
      '50mm x 1-1/2"': [5392, 5392],
      '63mm x 2"': [8975, 8975],
    });
  });

  it("has no 75mm union and no 200 x 160mm reducing socket (their cells are empty on the sheet)", () => {
    expect(prices.some((p) => p.productFamily.endsWith("Threaded Union") && p.sizeInch.startsWith("75mm"))).toBe(false);
    expect(prices.some((p) => p.category === "PPR_REDUCING" && p.productFamily === "Reducing Socket" && p.sizeInch === "200 x 160mm")).toBe(false);
  });

  it("the 2130 belongs to the 160 x 110mm reducing socket, which is still there", () => {
    const rows = prices.filter((p) => p.category === "PPR_REDUCING" && p.productFamily === "Reducing Socket" && p.sizeInch === "160 x 110mm");
    expect(rows.map((r) => r.listPricePerUnit)).toEqual([2130, 2130]);
  });
});
