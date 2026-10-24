// The Customers screen's search and filter chips.
import { describe, it, expect } from "vitest";
import {
  NO_CUSTOMER_FILTERS,
  activeCustomerFilterCount,
  applyCustomerFilters,
  distinctAddedBy,
  distinctCities,
  matchesSearch,
  type CustomerFilters,
  type FilterableCustomer,
} from "./customerFilters";

function c(patch: Partial<FilterableCustomer> = {}): FilterableCustomer {
  return {
    customerNo: null,
    name: "SHARMA TRADERS",
    kindAttnName: "",
    address: "",
    city: "PUNE",
    state: "MAHARASHTRA",
    mobile: "",
    gst: "",
    email: "",
    createdBy: "VIKAS",
    createdAt: "2026-09-30T10:00:00+00:00",
    updatedAt: "2026-09-30T10:00:00+00:00",
    removedAt: null,
    ...patch,
  };
}

const f = (patch: Partial<CustomerFilters> = {}): CustomerFilters => ({ ...NO_CUSTOMER_FILTERS, ...patch });

describe("matchesSearch", () => {
  it("matches any field, ignoring case", () => {
    const x = c({ mobile: "9876543210", gst: "27ABCDE1234F1Z5", email: "ravi@sharma.in", kindAttnName: "RAVI" });
    for (const q of ["sharma", "pune", "maha", "27abcde", "ravi@", "ravi"]) expect(matchesSearch(x, q)).toBe(true);
    expect(matchesSearch(x, "agra")).toBe(false);
  });

  it("matches a name without its punctuation", () => {
    expect(matchesSearch(c({ name: "A.B.C. TRADERS" }), "abc trad")).toBe(true);
  });

  it("matches a mobile however the search is spaced", () => {
    expect(matchesSearch(c({ mobile: "9876543210" }), "98765 432")).toBe(true);
    expect(matchesSearch(c({ mobile: "9876543210" }), "98-765")).toBe(true);
  });

  it("finds a customer by number, with or without #", () => {
    expect(matchesSearch(c({ customerNo: 42 }), "42")).toBe(true);
    expect(matchesSearch(c({ customerNo: 42 }), "#42")).toBe(true);
    expect(matchesSearch(c({ customerNo: 42 }), "4")).toBe(false);
  });

  it("an empty search matches everything", () => {
    expect(matchesSearch(c(), "   ")).toBe(true);
  });
});

describe("applyCustomerFilters", () => {
  const rows = [
    c({ name: "ZETA PIPES", city: "AGRA", state: "UTTAR PRADESH", createdBy: "MUKESH", createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-10-05T00:00:00Z" }),
    c({ name: "ALPHA TRADERS", createdAt: "2026-09-20T00:00:00Z", updatedAt: "2026-09-20T00:00:00Z" }),
    c({ name: "", mobile: "9876543210", createdAt: "2026-09-25T00:00:00Z", updatedAt: "2026-09-25T00:00:00Z" }),
    c({ name: "GONE LTD", removedAt: "2026-09-28T00:00:00Z" }),
  ];

  it("hides removed customers unless that's the view, and then shows only them", () => {
    expect(applyCustomerFilters(rows, f()).map((r) => r.name)).not.toContain("GONE LTD");
    expect(applyCustomerFilters(rows, f({ showRemoved: true })).map((r) => r.name)).toEqual(["GONE LTD"]);
  });

  it("opens in customer number order, so the No. column reads 1, 2, 3", () => {
    const nums = [c({ name: "B", customerNo: 7 }), c({ name: "A", customerNo: null }), c({ name: "C", customerNo: 2 })];
    expect(NO_CUSTOMER_FILTERS.sort).toBe("number");
    expect(applyCustomerFilters(nums, f()).map((r) => r.customerNo)).toEqual([2, 7, null]);
  });

  it("sorts by name with nameless customers last", () => {
    expect(applyCustomerFilters(rows, f({ sort: "name" })).map((r) => r.name)).toEqual(["ALPHA TRADERS", "ZETA PIPES", ""]);
  });

  it("sorts by customer number, unnumbered last", () => {
    const nums = [c({ name: "B", customerNo: 7 }), c({ name: "A", customerNo: null }), c({ name: "C", customerNo: 2 })];
    expect(applyCustomerFilters(nums, f({ sort: "number" })).map((r) => r.name)).toEqual(["C", "B", "A"]);
  });

  it("sorts by newest added and by recently edited", () => {
    expect(applyCustomerFilters(rows, f({ sort: "newest" }))[0].mobile).toBe("9876543210");
    expect(applyCustomerFilters(rows, f({ sort: "edited" }))[0].name).toBe("ZETA PIPES");
  });

  it("narrows by city, state and who added, together with search", () => {
    expect(applyCustomerFilters(rows, f({ city: ["AGRA"] })).map((r) => r.name)).toEqual(["ZETA PIPES"]);
    expect(applyCustomerFilters(rows, f({ state: ["MAHARASHTRA"] }))).toHaveLength(2);
    expect(applyCustomerFilters(rows, f({ addedBy: ["MUKESH"] })).map((r) => r.name)).toEqual(["ZETA PIPES"]);
    expect(applyCustomerFilters(rows, f({ state: ["MAHARASHTRA"], search: "alpha" })).map((r) => r.name)).toEqual([
      "ALPHA TRADERS",
    ]);
  });

  it("keeps a customer in any of several picked cities", () => {
    expect(applyCustomerFilters(rows, f({ city: ["AGRA", "PUNE"] }))).toHaveLength(3);
  });

  it("never reorders the caller's array", () => {
    const before = rows.map((r) => r.name);
    applyCustomerFilters(rows, f({ sort: "newest" }));
    expect(rows.map((r) => r.name)).toEqual(before);
  });
});

describe("filter chips", () => {
  it("counts what narrows the list — not sort, not the removed view", () => {
    expect(activeCustomerFilterCount(f())).toBe(0);
    expect(activeCustomerFilterCount(f({ sort: "newest", showRemoved: true }))).toBe(0);
    expect(activeCustomerFilterCount(f({ search: "x", city: ["PUNE"], addedBy: ["VIKAS"] }))).toBe(3);
    expect(activeCustomerFilterCount(f({ search: "   " }))).toBe(0);
  });

  it("offers each city and adder once, sorted, skipping blanks", () => {
    const rows = [c({ city: "PUNE" }), c({ city: "AGRA" }), c({ city: "PUNE" }), c({ city: "" })];
    expect(distinctCities(rows)).toEqual(["AGRA", "PUNE"]);
    expect(distinctAddedBy([c({ createdBy: "VIKAS" }), c({ createdBy: "" }), c({ createdBy: "MUKESH" })])).toEqual([
      "MUKESH",
      "VIKAS",
    ]);
  });
});
