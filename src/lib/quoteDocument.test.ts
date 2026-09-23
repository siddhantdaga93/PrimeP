import { describe, expect, it } from "vitest";
import { downloadFileName } from "./quoteDocument";

describe("downloadFileName", () => {
  it("names a single quote after its number and customer, without slashes", () => {
    expect(downloadFileName([{ quoteNumber: "PPF /12/2026-27", customerName: "Ampar Engineers" }])).toBe(
      "PPF-12-2026-27 Ampar Engineers"
    );
  });

  it("names a revision as the customer sees it — REVISED, without the archive's count", () => {
    expect(
      downloadFileName([{ quoteNumber: "PPF /12/2026-27 REVISED 3", customerName: "Ampar" }])
    ).toBe("PPF-12-2026-27 REVISED Ampar");
  });

  it("falls back to a plain name when the quote has neither", () => {
    expect(downloadFileName([{ quoteNumber: "", customerName: "" }])).toBe("Quotation");
  });

  it("names a batch by count and date", () => {
    const q = { quoteNumber: "1", customerName: "A" };
    expect(downloadFileName([q, q, q], new Date("2026-09-16T10:00:00Z"))).toBe(
      "Quotations (3) 2026-09-16"
    );
  });
});
