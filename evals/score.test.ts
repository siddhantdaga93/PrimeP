// Grades a saved eval run the way a rep experiences it.
//
// Not a unit test of anything — a scorer, written as a vitest file because it
// needs loadSeed() and resolveLine(), both of which are Vite-coupled. Run it
// after evals/run.py:
//
//   npx vitest run evals/score.test.ts            # every saved run
//   EVAL_RUNS=haiku-v3,sonnet-v3 npx vitest run evals/score.test.ts
//
// It always passes; the report is the output. There is no threshold to trip
// because the number that matters (how often a confident answer is wrong) is a
// judgement call, not a build gate.
//
// WHAT IS SCORED, and why it isn't field accuracy: the model's fields only
// matter through what the resolver does with them, so every parsed line is put
// through the real resolveLine() and graded on where it lands:
//
//   hit      resolved to a catalogue row the rep actually quoted
//   pick     ambiguous, with the right row among the candidates — the rep
//            chooses, which is the screen working as designed
//   miss     gave up on a line we do stock, or withheld a field it had
//   WRONG    confidently resolved to a row the rep did NOT quote, or
//            confidently quoted something we don't stock at all
//
// WRONG is the only category that can put a bad price in front of a customer,
// so it is reported separately and is the number to drive to zero.
import { describe, it } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { loadSeed } from "../src/data/sheet";
import { resolveLine } from "../src/lib/resolve";
import type { ParsedLine } from "../src/lib/parseTypes";
import type { PriceRow } from "../src/data/types";

const EVAL = join(__dirname, "..", "enquiries-local", "eval");
const { prices } = loadSeed();

type Matcher = { cat: string; fam?: string | null; mm?: number; inch?: string; spec?: string };
type Expect = {
  raw: string;
  qty: number | null;
  any?: Matcher[];
  none?: boolean;
  allow_none?: boolean;
  allow_any?: Matcher[];
  note?: string;
};
type Case = { source: string; input?: string; image?: string; expect: Expect[]; ignore_expected?: number };

function rowMatches(row: PriceRow, m: Matcher): boolean {
  if (row.category !== m.cat) return false;
  if (m.fam && row.productFamily !== m.fam) return false;
  if (m.mm !== undefined && row.sizeMM !== m.mm) return false;
  if (m.inch !== undefined && row.sizeInch.replace(/\s/g, "") !== m.inch.replace(/\s/g, "")) return false;
  if (m.spec !== undefined && row.spec !== m.spec) return false;
  return true;
}

/** Words and numbers of a line. Tokenised BEFORE punctuation is stripped —
 *  stripping first glues "PPRC PN10 110mm" into one meaningless blob and makes
 *  every alignment wrong. */
const tokens = (s: string) => new Set(s.toLowerCase().match(/[a-z]+|\d+/g) ?? []);

/** Pair each expected line with the parsed line that best corresponds to it.
 *  Order is the strong signal (both the enquiry and the answer are lists), so
 *  index order is kept and only used as a tie-break on a token overlap score —
 *  a model that drops or merges a line must not shift every later grade. */
function align(expected: Expect[], parsed: ParsedLine[]): (ParsedLine | null)[] {
  const used = new Set<number>();
  return expected.map((e, ei) => {
    const want = tokens(e.raw);
    let best = -1;
    let bestScore = 0;
    parsed.forEach((p, pi) => {
      if (used.has(pi)) return;
      const got = tokens(p.raw ?? "");
      let overlap = 0;
      for (const t of want) if (got.has(t)) overlap++;
      const score = overlap - Math.abs(pi - ei) * 0.15;
      if (score > bestScore) {
        bestScore = score;
        best = pi;
      }
    });
    if (best < 0) return null;
    used.add(best);
    return parsed[best];
  });
}

type Grade = "hit" | "pick" | "miss" | "WRONG";

function grade(e: Expect, line: ParsedLine | null): { grade: Grade; detail: string } {
  if (!line) return { grade: e.none ? "hit" : "miss", detail: "line not returned" };

  const r = resolveLine(line, prices);
  const acceptable = [...(e.any ?? []), ...(e.allow_any ?? [])];
  const ok = (row: PriceRow) => acceptable.some((m) => rowMatches(row, m));
  const desc = (row: PriceRow) =>
    `${row.category} ${row.productFamily} ${row.sizeMM || row.sizeInch}${row.spec ? " " + row.spec : ""}`;

  if (e.none) {
    // Nothing in the catalogue serves this line (or the only honest answer is
    // to withhold a field). Quoting it confidently is the expensive mistake.
    if (r.status === "matched") {
      return ok(r.row) ? { grade: "hit", detail: desc(r.row) } : { grade: "WRONG", detail: `quoted ${desc(r.row)}` };
    }
    if (r.status === "ambiguous") {
      return { grade: "pick", detail: `${r.candidates.length} candidates offered` };
    }
    return { grade: "hit", detail: "priced by hand" };
  }

  if (r.status === "matched") {
    return ok(r.row) ? { grade: "hit", detail: desc(r.row) } : { grade: "WRONG", detail: `quoted ${desc(r.row)}` };
  }
  if (r.status === "ambiguous") {
    const right = r.candidates.filter(ok).length;
    return right > 0
      ? { grade: "pick", detail: `${right}/${r.candidates.length} candidates right` }
      : { grade: "WRONG", detail: `${r.candidates.length} candidates, none right` };
  }
  return e.allow_none ? { grade: "hit", detail: r.reason } : { grade: "miss", detail: r.reason };
}

describe("parser eval", () => {
  const cases = existsSync(join(EVAL, "cases.json"))
    ? (JSON.parse(readFileSync(join(EVAL, "cases.json"), "utf8")) as Record<string, Case>)
    : {};
  const outRoot = join(EVAL, "out");
  const runs = (process.env.EVAL_RUNS ?? "").trim()
    ? process.env.EVAL_RUNS!.split(",").map((s) => s.trim())
    : existsSync(outRoot)
      ? readdirSync(outRoot)
      : [];

  // The corpus is gitignored (real customer enquiries), so on any checkout
  // without it this skips rather than fails the whole suite.
  it.skipIf(!existsSync(join(EVAL, "cases.json")))("reports every saved run", () => {
    for (const run of runs) {
      const dir = join(outRoot, run);
      if (!existsSync(dir)) continue;
      const totals: Record<Grade, number> = { hit: 0, pick: 0, miss: 0, WRONG: 0 };
      let qtyWrong = 0;
      let seconds = 0;
      let model = "";
      let version = "";
      const wrongs: string[] = [];

      console.log(`\n${"=".repeat(78)}\nRUN ${run}`);
      for (const [name, c] of Object.entries(cases)) {
        const f = join(dir, `${name}.json`);
        if (!existsSync(f)) continue;
        const saved = JSON.parse(readFileSync(f, "utf8"));
        model = saved.model;
        version = saved.promptVersion;
        seconds += saved.seconds ?? 0;
        // A model can violate its own tool schema — Haiku returned `lines` as a
        // JSON string once. api/parse.ts repairs that now; the scorer still has
        // to survive an old saved run that captured it.
        const rawLines = saved.result.lines;
        const parsed: ParsedLine[] = Array.isArray(rawLines)
          ? rawLines
          : typeof rawLines === "string"
            ? (() => {
                try {
                  const p = JSON.parse(rawLines);
                  return Array.isArray(p) ? p : [];
                } catch {
                  return [];
                }
              })()
            : [];
        const malformed = !Array.isArray(rawLines);
        const aligned = align(c.expect, parsed);
        const per: Record<Grade, number> = { hit: 0, pick: 0, miss: 0, WRONG: 0 };

        c.expect.forEach((e, i) => {
          const g = grade(e, aligned[i]);
          per[g.grade]++;
          totals[g.grade]++;
          if (aligned[i] && e.qty != null && aligned[i]!.qty !== e.qty) qtyWrong++;
          if (g.grade === "WRONG") wrongs.push(`${name}: "${e.raw}" -> ${g.detail}`);
        });
        const extra = parsed.length - c.expect.length;
        console.log(
          `  ${name.padEnd(16)} hit ${per.hit}  pick ${per.pick}  miss ${per.miss}  WRONG ${per.WRONG}` +
            `   (${parsed.length} lines${extra ? `, ${extra > 0 ? "+" : ""}${extra} vs expected` : ""}` +
            `${c.ignore_expected ? `, ignored ${(saved.result.ignored ?? []).length}/${c.ignore_expected}` : ""}` +
            `${malformed ? ", MALFORMED lines field" : ""})`
        );
      }
      const n = totals.hit + totals.pick + totals.miss + totals.WRONG;
      const usable = totals.hit + totals.pick;
      console.log(
        `  ${"TOTAL".padEnd(16)} usable ${usable}/${n} (${Math.round((usable / n) * 100)}%)` +
          `  hit ${totals.hit}  pick ${totals.pick}  miss ${totals.miss}  WRONG ${totals.WRONG}` +
          `  qty errors ${qtyWrong}  ${Math.round(seconds)}s  [${model} ${version}]`
      );
      if (wrongs.length) {
        console.log("  confidently wrong:");
        for (const w of wrongs) console.log(`    - ${w}`);
      }
    }
  });
});
