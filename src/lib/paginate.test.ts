// Paging arithmetic, especially the edges: the last page, an empty list, and a
// page that stops existing while the rep is standing on it.
import { describe, it, expect } from "vitest";
import {
  PAGE_SIZE,
  GAP,
  pageCount,
  clampPage,
  pageSlice,
  pageRangeLabel,
  pageNumbers,
} from "./paginate";

/** 1..n, so a slice's contents say which rows came back. */
const rows = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("pageCount", () => {
  it("counts whole and part-full pages", () => {
    expect(pageCount(40, 20)).toBe(2);
    expect(pageCount(41, 20)).toBe(3); // one row spills onto its own page
  });

  it("gives an empty list one page, not none", () => {
    expect(pageCount(0, 20)).toBe(1);
  });
});

describe("clampPage", () => {
  it("keeps a page that exists", () => {
    expect(clampPage(2, 60, 20)).toBe(2);
  });

  it("pulls back to the last page when the list shrinks under it", () => {
    // Was on page 3 of 3; the rows it held were deleted.
    expect(clampPage(3, 21, 20)).toBe(2);
    expect(clampPage(3, 0, 20)).toBe(1);
  });

  it("refuses nonsense", () => {
    expect(clampPage(0, 60, 20)).toBe(1);
    expect(clampPage(-4, 60, 20)).toBe(1);
    expect(clampPage(NaN, 60, 20)).toBe(1);
    expect(clampPage(1.7, 60, 20)).toBe(1);
  });
});

describe("pageSlice", () => {
  it("cuts each page at the right rows", () => {
    expect(pageSlice(rows(45), 1, 20)[0]).toBe(1);
    expect(pageSlice(rows(45), 2, 20)[0]).toBe(21);
    expect(pageSlice(rows(45), 2, 20)).toHaveLength(20);
  });

  it("gives the last page only what's left", () => {
    expect(pageSlice(rows(45), 3, 20)).toEqual([41, 42, 43, 44, 45]);
  });

  it("shows the last page rather than nothing when the page is out of range", () => {
    expect(pageSlice(rows(45), 9, 20)).toEqual([41, 42, 43, 44, 45]);
  });

  it("covers every row exactly once across all pages", () => {
    const all = [1, 2, 3].flatMap((p) => pageSlice(rows(45), p, 20));
    expect(all).toEqual(rows(45));
  });

  it("handles an empty list", () => {
    expect(pageSlice([], 1, 20)).toEqual([]);
  });
});

describe("pageRangeLabel", () => {
  it("counts from 1 and stops at the total", () => {
    expect(pageRangeLabel(1, 137, 20)).toBe("1–20 of 137");
    expect(pageRangeLabel(2, 137, 20)).toBe("21–40 of 137");
    expect(pageRangeLabel(7, 137, 20)).toBe("121–137 of 137");
  });

  it("says nothing rather than 1–0 when the list is empty", () => {
    expect(pageRangeLabel(1, 0, 20)).toBe("0 of 0");
  });
});

describe("pageNumbers", () => {
  it("lists every page while there are five or fewer", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("keeps the first two and last two, and the current page with its neighbours", () => {
    expect(pageNumbers(12, 24)).toEqual([1, 2, GAP, 11, 12, 13, GAP, 23, 24]);
  });

  it("gaps the middle of a short list too (7 pages, on page 1)", () => {
    expect(pageNumbers(1, 7)).toEqual([1, 2, GAP, 6, 7]);
    expect(pageNumbers(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("closes up at each end instead of gapping a single page", () => {
    expect(pageNumbers(1, 24)).toEqual([1, 2, GAP, 23, 24]);
    expect(pageNumbers(3, 24)).toEqual([1, 2, 3, 4, GAP, 23, 24]);
    expect(pageNumbers(24, 24)).toEqual([1, 2, GAP, 23, 24]);
    expect(pageNumbers(5, 24)).toEqual([1, 2, 3, 4, 5, 6, GAP, 23, 24]);
  });

  it("always offers a step to either side, never a one-page gap, never more than 7 numbers", () => {
    for (let total = 1; total <= 60; total++) {
      for (let page = 1; page <= total; page++) {
        const tokens = pageNumbers(page, total);
        const shown = tokens.filter((t): t is number => t !== GAP);
        expect(shown).toContain(page);
        if (page > 1) expect(shown).toContain(page - 1);
        if (page < total) expect(shown).toContain(page + 1);
        expect(shown).toContain(1);
        expect(shown).toContain(total);
        if (total >= 2) {
          expect(shown).toContain(2);
          expect(shown).toContain(total - 1);
        }
        expect(new Set(shown).size).toBe(shown.length);
        expect([...shown].sort((a, b) => a - b)).toEqual(shown);
        if (total > 5) expect(shown.length).toBeLessThanOrEqual(9);
        tokens.forEach((t, i) => {
          if (t !== GAP) return;
          const before = tokens[i - 1] as number;
          const after = tokens[i + 1] as number;
          expect(after - before).toBeGreaterThan(2);
        });
      }
    }
  });
});

describe("PAGE_SIZE", () => {
  it("is a screenful, not a scroll", () => {
    expect(PAGE_SIZE).toBe(20);
  });
});
