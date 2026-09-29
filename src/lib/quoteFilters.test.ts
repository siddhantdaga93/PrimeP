// Filtering the quote archive. The cases that matter are the financial-year
// boundary (it has to agree with how quotes are numbered) and the guarantee
// that filtering never silently loses a row.
import { describe, it, expect } from "vitest";
import {
  applyQuoteFilters,
  customerKey,
  activeFilterCount,
  distinctCustomers,
  financialYearStart,
  periodCutoff,
  NO_FILTERS,
  type FilterableQuote,
} from "./quoteFilters";

function q(patch: Partial<FilterableQuote> = {}): FilterableQuote {
  return {
    company: "PPF",
    status: "draft",
    customerName: "ABC Traders",
    createdBy: "RIYA",
    createdAt: "2026-08-01T10:00:00Z",
    grandTotal: 1000,
    ...patch,
  };
}

const NOW = new Date("2026-08-14T12:00:00Z");

describe("no filters", () => {
  it("keeps every row", () => {
    const rows = [q(), q({ company: "RISHI" }), q({ status: "won" })];
    expect(applyQuoteFilters(rows, NO_FILTERS, NOW)).toHaveLength(3);
  });

  it("counts as zero active filters", () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
  });

  it("does not reorder the caller's array in place", () => {
    // The unfiltered list still drives the "N of M" count and the customer
    // dropdown, so it must survive filtering unchanged.
    const rows = [q({ grandTotal: 1 }), q({ grandTotal: 9 })];
    const before = [...rows];
    applyQuoteFilters(rows, { ...NO_FILTERS, sort: "value-desc" }, NOW);
    expect(rows).toEqual(before);
  });
});

describe("each filter narrows on its own field", () => {
  const rows = [
    q({ company: "PPF", customerName: "ABC Traders", createdBy: "RIYA", status: "draft" }),
    q({ company: "RISHI", customerName: "XYZ Pipes", createdBy: "VIKAS", status: "won" }),
  ];

  it("filters by company", () => {
    const out = applyQuoteFilters(rows, { ...NO_FILTERS, company: ["RISHI"] }, NOW);
    expect(out.map((r) => r.company)).toEqual(["RISHI"]);
  });

  it("filters by customer", () => {
    const out = applyQuoteFilters(rows, { ...NO_FILTERS, customer: ["ABC TRADERS"] }, NOW);
    expect(out.map((r) => r.customerName)).toEqual(["ABC Traders"]);
  });

  it("filters by rep", () => {
    const out = applyQuoteFilters(rows, { ...NO_FILTERS, rep: ["VIKAS"] }, NOW);
    expect(out.map((r) => r.createdBy)).toEqual(["VIKAS"]);
  });

  it("filters by status", () => {
    const out = applyQuoteFilters(rows, { ...NO_FILTERS, status: ["won"] }, NOW);
    expect(out.map((r) => r.status)).toEqual(["won"]);
  });

  it("combines filters rather than replacing them", () => {
    const out = applyQuoteFilters(
      rows,
      { ...NO_FILTERS, company: ["PPF"], rep: ["VIKAS"] },
      NOW
    );
    expect(out).toHaveLength(0);
  });

  it("matches a customer whose stored name has stray whitespace", () => {
    const padded = [q({ customerName: "  ABC Traders  " })];
    const out = applyQuoteFilters(padded, { ...NO_FILTERS, customer: ["ABC TRADERS"] }, NOW);
    expect(out).toHaveLength(1);
  });
});

describe("date periods", () => {
  it("keeps rows inside the window and drops older ones", () => {
    const rows = [
      q({ createdAt: "2026-08-12T00:00:00Z" }), // 2 days ago
      q({ createdAt: "2026-06-01T00:00:00Z" }), // ~2.5 months ago
    ];
    const out = applyQuoteFilters(rows, { ...NO_FILTERS, period: "7d" }, NOW);
    expect(out).toHaveLength(1);
    expect(out[0].createdAt).toBe("2026-08-12T00:00:00Z");
  });

  it("starts the financial year on 1 April, matching how quotes are numbered", () => {
    // Compared on local date parts, not via toISOString(): the boundary is
    // deliberately local midnight on 1 April, so in IST the same instant is
    // still 31 March in UTC. Asserting on the ISO string would be asserting
    // the machine's offset rather than the rule.
    const ymd = (d: Date) => [d.getFullYear(), d.getMonth(), d.getDate()];

    // August 2026 sits in FY 2026-27, which began 1 April 2026.
    expect(ymd(financialYearStart(new Date(2026, 7, 14)))).toEqual([2026, 3, 1]);
    // February 2026 is still FY 2025-26.
    expect(ymd(financialYearStart(new Date(2026, 1, 14)))).toEqual([2025, 3, 1]);
    // The boundary days themselves.
    expect(ymd(financialYearStart(new Date(2026, 2, 31)))).toEqual([2025, 3, 1]);
    expect(ymd(financialYearStart(new Date(2026, 3, 1)))).toEqual([2026, 3, 1]);
  });

  it("excludes a quote from the previous financial year", () => {
    const rows = [
      q({ createdAt: "2026-03-31T00:00:00Z" }), // last FY
      q({ createdAt: "2026-04-02T00:00:00Z" }), // this FY
    ];
    const out = applyQuoteFilters(rows, { ...NO_FILTERS, period: "fy" }, NOW);
    expect(out.map((r) => r.createdAt)).toEqual(["2026-04-02T00:00:00Z"]);
  });

  it("admits everything when the period is 'all'", () => {
    expect(periodCutoff("all", NOW)).toBeNull();
  });

  it("keeps a row whose date is unparseable rather than hiding it", () => {
    // A row that can't be dated is still a real quote; dropping it silently
    // would be worse than showing it slightly out of place.
    const rows = [q({ createdAt: "not a date" })];
    expect(applyQuoteFilters(rows, { ...NO_FILTERS, period: "7d" }, NOW)).toHaveLength(1);
  });
});

describe("sorting", () => {
  const rows = [
    q({ createdAt: "2026-08-01T00:00:00Z", grandTotal: 500 }),
    q({ createdAt: "2026-08-10T00:00:00Z", grandTotal: 100 }),
  ];

  it("defaults to newest first", () => {
    const out = applyQuoteFilters(rows, NO_FILTERS, NOW);
    expect(out[0].createdAt).toBe("2026-08-10T00:00:00Z");
  });

  it("sorts oldest first", () => {
    const out = applyQuoteFilters(rows, { ...NO_FILTERS, sort: "oldest" }, NOW);
    expect(out[0].createdAt).toBe("2026-08-01T00:00:00Z");
  });

  it("sorts by value in both directions", () => {
    expect(applyQuoteFilters(rows, { ...NO_FILTERS, sort: "value-desc" }, NOW)[0].grandTotal).toBe(500);
    expect(applyQuoteFilters(rows, { ...NO_FILTERS, sort: "value-asc" }, NOW)[0].grandTotal).toBe(100);
  });
});

describe("supporting the controls", () => {
  it("counts only filters that hide rows, not the sort order", () => {
    expect(activeFilterCount({ ...NO_FILTERS, sort: "value-desc" })).toBe(0);
    expect(activeFilterCount({ ...NO_FILTERS, company: ["PPF"], status: ["won"] })).toBe(2);
    expect(activeFilterCount({ ...NO_FILTERS, period: "30d" })).toBe(1);
  });

  it("lists distinct customer names, sorted, ignoring blanks", () => {
    const rows = [
      q({ customerName: "Zenith" }),
      q({ customerName: "ABC Traders" }),
      q({ customerName: "ABC Traders" }),
      q({ customerName: "   " }),
    ];
    expect(distinctCustomers(rows)).toEqual(["ABC TRADERS", "ZENITH"]);
  });
});

describe("several values in one filter", () => {
  const rows = [
    q({ company: "PPF", status: "won", createdBy: "RIYA", customerName: "Amar Fibro" }),
    q({ company: "RISHI", status: "bidding", createdBy: "VIKAS", customerName: "AMAR  FIBRO" }),
    q({ company: "PTEL", status: "lost", createdBy: "MUKESH", customerName: "Zenith" }),
  ];

  it("keeps a row matching any of the picked values", () => {
    expect(applyQuoteFilters(rows, { ...NO_FILTERS, status: ["won", "bidding"] }, NOW)).toHaveLength(2);
    expect(applyQuoteFilters(rows, { ...NO_FILTERS, rep: ["RIYA", "MUKESH"] }, NOW)).toHaveLength(2);
    expect(applyQuoteFilters(rows, { ...NO_FILTERS, company: ["PPF", "RISHI", "PTEL"] }, NOW)).toHaveLength(3);
  });

  it("still requires every filter to match (and between filters, or within one)", () => {
    const out = applyQuoteFilters(rows, { ...NO_FILTERS, status: ["won", "lost"], rep: ["MUKESH"] }, NOW);
    expect(out.map((r) => r.createdBy)).toEqual(["MUKESH"]);
  });

  it("treats a customer's name the same whatever its case or spacing", () => {
    expect(customerKey("  amar   fibro ")).toBe("AMAR FIBRO");
    expect(distinctCustomers(rows)).toEqual(["AMAR FIBRO", "ZENITH"]);
    expect(applyQuoteFilters(rows, { ...NO_FILTERS, customer: ["AMAR FIBRO"] }, NOW)).toHaveLength(2);
  });
});
