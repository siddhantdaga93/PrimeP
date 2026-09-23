// Guards against the bundled catalogue silently losing rows at parse time.
//
// Written after a real incident: 71 electrofusion rows were appended to
// prices.seed.csv with bare-LF line endings, while the rest of the file uses
// CRLF. Papa detects the newline convention from the start of the file, so
// every LF-terminated row after the first collapsed into ONE 924-field row.
// Result: 70 products vanished from the app and from the AI parser's catalogue
// digest, with no error anywhere — the build passed, all 159 tests passed, and
// the only visible symptom was a category that mysteriously offered a single
// product. Nothing in the suite was watching the row *count*, so nothing caught
// it.
//
// These tests are deliberately about the file as a whole rather than any
// particular product: the failure mode is "rows disappear quietly", and the
// only reliable detector is comparing what came out against what went in.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import { loadSeed } from "./sheet";
import { CATEGORY_CONFIGS } from "./categoryConfig";

const CSV_PATH = path.join(__dirname, "prices.seed.csv");
const csvText = fs.readFileSync(CSV_PATH, "utf8");

describe("prices.seed.csv integrity", () => {
  it("parses with no errors at all", () => {
    // A FieldMismatch here is the exact signature of the incident above: rows
    // merging into each other because a row terminator wasn't recognised.
    const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
    expect(parsed.errors).toEqual([]);
  });

  it("uses one consistent line ending throughout", () => {
    // The root cause, asserted directly — mixed endings parse fine in most
    // tools and catastrophically in Papa, so "it looked fine in my editor" is
    // not evidence. Either convention is acceptable; mixing them is not.
    const crlf = (csvText.match(/\r\n/g) ?? []).length;
    const bareLf = (csvText.match(/(?<!\r)\n/g) ?? []).length;
    expect(Math.min(crlf, bareLf)).toBe(0);
  });

  it("yields one PriceRow per data line", () => {
    // The end-to-end check: whatever the parser and the row-level filters do,
    // the count that reaches the app must match the count in the file. Rows
    // are only legitimately dropped for a missing/zero price (spec §4.3), so
    // this also catches a price column that silently stops being numeric.
    const dataLines = csvText
      .split(/\r?\n/)
      .slice(1)
      .filter((l) => l.trim() !== "").length;
    expect(loadSeed().prices).toHaveLength(dataLines);
  });

  it("never offers a combined size (\"20/25/32mm\") as a single pick", () => {
    // A dropdown value like "75 x 20/25/32mm" means the rep can only pick the
    // whole group, so the printed line can\'t say which of the sizes the
    // customer actually gets (see the PPR Reducing Fitting incident this
    // guards against — supabase/migrations/20260925110000_split_ppr_reducing_sizes.sql).
    // A genuine fraction like `1/2"` or `1-1/4"` is fine; what's checked for
    // is two whole numbers joined by a slash.
    // A run of digit groups joined by "/" that lands directly on "mm" (never
    // a `"` or another `x`, which is how the genuine fractions like `1/2"`
    // and `1-1/4"` all read).
    const offenders = loadSeed()
      .prices.filter((p) => /\d+(?:\/\d+)+mm/.test(p.sizeInch))
      .map((p) => `${p.category} ${p.productFamily} ${p.sizeInch}`);
    expect(offenders).toEqual([]);
  });

  it("has at least one row for every configured category", () => {
    // A category can only vanish two ways: every row dropped, or the config
    // and the data disagreeing on the key. Both make products unquotable
    // *and* invisible to the AI parser's catalogue digest, which is what makes
    // this worth failing the build over rather than warning about.
    const present = new Set(loadSeed().prices.map((r) => r.category));
    const missing = CATEGORY_CONFIGS.map((c) => c.category).filter((c) => !present.has(c));
    expect(missing).toEqual([]);
  });
});
