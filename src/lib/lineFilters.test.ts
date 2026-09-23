// Filtering the Line items table. The cases that matter: search is a plain
// substring (not a regex a fitting's own "/" and quote marks could break),
// filtering never reorders or mutates, and a category whose lines all got
// deleted while it was selected degrades to "no results" rather than crashing.
import { describe, it, expect } from "vitest";
import {
  applyLineFilters,
  activeLineFilterCount,
  distinctLineCategories,
  NO_LINE_FILTERS,
  type FilterableLine,
} from "./lineFilters";

function line(patch: Partial<FilterableLine> = {}): FilterableLine {
  return {
    id: "l1",
    category: "SPECTRA_PVC_FITTING",
    description: "PVC Elbow 2\" (63mm) PN6 (6KG)",
    ...patch,
  };
}

const label = (c: string) =>
  ({ SPECTRA_PVC_FITTING: "PVC Fitting", HDPE: "HDPE Pipe", SPECTRA_SWR_FITTING: "SWR Fitting" })[c] ?? c;

describe("no filters", () => {
  it("keeps every line, in the same order", () => {
    const lines = [
      line({ id: "a" }),
      line({ id: "b", category: "HDPE" }),
      line({ id: "c", category: "SPECTRA_SWR_FITTING" }),
    ];
    const out = applyLineFilters(lines, NO_LINE_FILTERS);
    expect(out.map((l) => l.id)).toEqual(["a", "b", "c"]);
  });

  it("counts as zero active filters", () => {
    expect(activeLineFilterCount(NO_LINE_FILTERS)).toBe(0);
  });

  it("does not mutate or reorder the caller's array", () => {
    const lines = [line({ id: "a" }), line({ id: "b" })];
    const copy = [...lines];
    applyLineFilters(lines, { categories: ["HDPE"], search: "" });
    expect(lines).toEqual(copy);
  });
});

describe("category filter", () => {
  const lines = [
    line({ id: "a", category: "SPECTRA_PVC_FITTING" }),
    line({ id: "b", category: "HDPE" }),
    line({ id: "c", category: "SPECTRA_SWR_FITTING" }),
  ];

  it("keeps only the selected categories", () => {
    const out = applyLineFilters(lines, { categories: ["HDPE"], search: "" });
    expect(out.map((l) => l.id)).toEqual(["b"]);
  });

  it("is a multi-select — several categories at once", () => {
    const out = applyLineFilters(lines, {
      categories: ["SPECTRA_PVC_FITTING", "SPECTRA_SWR_FITTING"],
      search: "",
    });
    expect(out.map((l) => l.id).sort()).toEqual(["a", "c"]);
  });

  it("an empty categories array means every category, not zero", () => {
    expect(applyLineFilters(lines, { categories: [], search: "" })).toHaveLength(3);
  });

  it("a category that matches no current line yields zero results, not a crash", () => {
    // The rep's last line in that category was deleted while it was still
    // ticked in the filter — the picker will have already dropped it from its
    // own list (distinctLineCategories, below), but the filter object itself
    // may still name it for a render or two.
    const out = applyLineFilters(lines, { categories: ["PPR_FITTING"], search: "" });
    expect(out).toEqual([]);
  });
});

describe("text search", () => {
  const lines = [
    line({ id: "a", description: 'PVC Elbow 2" (63mm) PN6 (6KG)' }),
    line({ id: "b", description: 'HDPE Pipe PE100 32MM PN16' }),
    line({ id: "c", description: 'PVC Bend 2" (63mm) Fabricated 6KG' }),
  ];

  it("matches case-insensitively, anywhere in the description", () => {
    expect(applyLineFilters(lines, { categories: [], search: "elbow" }).map((l) => l.id)).toEqual(["a"]);
    expect(applyLineFilters(lines, { categories: [], search: "ELBOW" }).map((l) => l.id)).toEqual(["a"]);
  });

  it("matches a partial word mid-string", () => {
    expect(applyLineFilters(lines, { categories: [], search: "63mm" }).map((l) => l.id).sort()).toEqual([
      "a",
      "c",
    ]);
  });

  it("trims surrounding whitespace before matching", () => {
    expect(applyLineFilters(lines, { categories: [], search: "  elbow  " }).map((l) => l.id)).toEqual([
      "a",
    ]);
  });

  it("treats the search text literally, never as a regular expression", () => {
    // A real catalogue description: unescaped ")", "(" and "." would all be
    // regex metacharacters if search were ever passed to RegExp().
    const withParens = [line({ id: "x", description: 'CPVC Solvent (Type A) 100ml' })];
    expect(applyLineFilters(withParens, { categories: [], search: "(Type A)" })).toHaveLength(1);
    // A search string that IS a broken regex must not throw.
    expect(() => applyLineFilters(withParens, { categories: [], search: "(unclosed" })).not.toThrow();
  });

  it("blank search (after trimming) matches everything", () => {
    expect(applyLineFilters(lines, { categories: [], search: "   " })).toHaveLength(3);
  });

  it("no match yields an empty array, not an error", () => {
    expect(applyLineFilters(lines, { categories: [], search: "zzz-nonexistent" })).toEqual([]);
  });
});

describe("category and search combined", () => {
  it("a line must satisfy both to be kept", () => {
    const lines = [
      line({ id: "a", category: "SPECTRA_PVC_FITTING", description: "PVC Elbow 63mm" }),
      line({ id: "b", category: "HDPE", description: "HDPE Elbow 63mm" }),
      line({ id: "c", category: "SPECTRA_PVC_FITTING", description: "PVC Tee 63mm" }),
    ];
    const out = applyLineFilters(lines, { categories: ["SPECTRA_PVC_FITTING"], search: "elbow" });
    expect(out.map((l) => l.id)).toEqual(["a"]);
  });
});

describe("activeLineFilterCount", () => {
  it("counts category and search independently", () => {
    expect(activeLineFilterCount({ categories: [], search: "" })).toBe(0);
    expect(activeLineFilterCount({ categories: ["HDPE"], search: "" })).toBe(1);
    expect(activeLineFilterCount({ categories: [], search: "elbow" })).toBe(1);
    expect(activeLineFilterCount({ categories: ["HDPE", "PVC_AGRI"], search: "elbow" })).toBe(2);
  });

  it("whitespace-only search does not count as active", () => {
    expect(activeLineFilterCount({ categories: [], search: "   " })).toBe(0);
  });
});

describe("distinctLineCategories", () => {
  it("counts lines per category and sorts by label", () => {
    const lines = [
      line({ id: "a", category: "SPECTRA_SWR_FITTING" }),
      line({ id: "b", category: "HDPE" }),
      line({ id: "c", category: "SPECTRA_SWR_FITTING" }),
      line({ id: "d", category: "SPECTRA_PVC_FITTING" }),
    ];
    expect(distinctLineCategories(lines, label)).toEqual([
      { key: "HDPE", label: "HDPE Pipe", count: 1 },
      { key: "SPECTRA_PVC_FITTING", label: "PVC Fitting", count: 1 },
      { key: "SPECTRA_SWR_FITTING", label: "SWR Fitting", count: 2 },
    ]);
  });

  it("returns nothing for an empty quote", () => {
    expect(distinctLineCategories([], label)).toEqual([]);
  });

  it("reflects only the categories currently present — deleting the last line of one drops it", () => {
    const before = [line({ id: "a", category: "HDPE" }), line({ id: "b", category: "PVC_AGRI" })];
    expect(distinctLineCategories(before, label).map((c) => c.key)).toEqual(["HDPE", "PVC_AGRI"]);
    const after = before.filter((l) => l.category !== "PVC_AGRI");
    expect(distinctLineCategories(after, label).map((c) => c.key)).toEqual(["HDPE"]);
  });

  it("two categories that share the same rendered label still count separately", () => {
    // Not expected in this catalogue, but the function must not silently
    // merge two distinct category keys just because categoryLabel() happens
    // to render them the same.
    const sameLabel = () => "Pipe";
    const lines = [line({ id: "a", category: "HDPE" }), line({ id: "b", category: "PVC_AGRI" })];
    const out = distinctLineCategories(lines, sameLabel);
    expect(out).toHaveLength(2);
    expect(out.map((c) => c.count)).toEqual([1, 1]);
  });
});
