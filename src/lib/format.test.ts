// Dates as the app shows them — identical in every browser.
import { describe, it, expect } from "vitest";
import { formatDate, formatDateTime } from "./format";

describe("formatDate", () => {
  it("writes a short month the same way everywhere", () => {
    // Chrome's own en-IN formatting says "Sept", Safari's "Sep".
    expect(formatDate(new Date(2026, 8, 30, 12).toISOString())).toBe("30 Sep 2026");
    expect(formatDate(new Date(2026, 9, 1, 12).toISOString())).toBe("01 Oct 2026");
  });

  it("is blank for nothing or nonsense", () => {
    expect(formatDate("")).toBe("");
    expect(formatDate("not a date")).toBe("");
  });
});

describe("formatDateTime", () => {
  it("adds a 12-hour time in lower case", () => {
    expect(formatDateTime(new Date(2026, 8, 30, 16, 5).toISOString())).toBe("30 Sep 2026, 4:05 pm");
    expect(formatDateTime(new Date(2026, 8, 30, 0, 30).toISOString())).toBe("30 Sep 2026, 12:30 am");
    expect(formatDateTime(new Date(2026, 8, 30, 12, 0).toISOString())).toBe("30 Sep 2026, 12:00 pm");
  });
});
