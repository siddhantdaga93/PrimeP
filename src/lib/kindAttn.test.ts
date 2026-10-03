import { describe, it, expect } from "vitest";
import { kindAttnText, titleCaps } from "./kindAttn";
import { customerLabel, distinctCustomers, applyQuoteFilters, NO_FILTERS } from "./quoteFilters";
import { downloadFileName } from "./quoteDocument";

describe("titles are capitals everywhere", () => {
  it("shows MR / MRS / MS whatever spelling is stored", () => {
    expect(titleCaps("Mr")).toBe("MR");
    expect(titleCaps("mrs")).toBe("MRS");
    expect(titleCaps(" Ms ")).toBe("MS");
    expect(titleCaps(null)).toBe("");
  });
  it("joins title and name, tolerating either being blank", () => {
    expect(kindAttnText("Mr", "G S GANALINGAMURTHY")).toBe("MR G S GANALINGAMURTHY");
    expect(kindAttnText("", "G S")).toBe("G S");
    expect(kindAttnText("Mr", "")).toBe("MR");
    expect(kindAttnText(undefined, undefined)).toBe("");
  });
});

describe("a quote filed with no company name is listed by its contact", () => {
  const blank = { customerName: "", contactName: "MR G S GANALINGAMURTHY" };
  it("uses the company when there is one, never the contact in its place", () => {
    expect(customerLabel({ customerName: "ABC TRADERS", contactName: "MR X" })).toBe("ABC TRADERS");
  });
  it("falls back to the contact when the company is blank", () => {
    expect(customerLabel(blank)).toBe("MR G S GANALINGAMURTHY");
    expect(customerLabel({ customerName: "  ", contactName: "MR X" })).toBe("MR X");
  });
  it("is blank only when there is neither", () => {
    expect(customerLabel({ customerName: "", contactName: "" })).toBe("");
    expect(customerLabel({ customerName: "" })).toBe("");
  });
  it("feeds the Customer filter list and its matching", () => {
    const row = { company: "PPF", status: "draft", createdBy: "RIYA", createdAt: "2026-10-03T00:00:00Z", grandTotal: 1, ...blank };
    expect(distinctCustomers([row])).toEqual(["MR G S GANALINGAMURTHY"]);
    const picked = { ...NO_FILTERS, customer: ["MR G S GANALINGAMURTHY"] };
    expect(applyQuoteFilters([row], picked)).toHaveLength(1);
  });
  it("names the PDF after the contact when there is no company", () => {
    expect(downloadFileName([{ quoteNumber: "PPF/479/2026-27", customerName: "", contactName: "MR G S X" }])).toBe(
      "PPF-479-2026-27 MR G S X"
    );
  });
});
