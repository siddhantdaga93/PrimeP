import { describe, it, expect } from "vitest";
import {
  buildReviewRows,
  consequenceText,
  decisionOptions,
  defaultDecision,
  describeRow,
  needsApproval,
  plannedLine,
  reviewSummary,
  rowOutcome,
  OUTCOME_ORDER,
  OUTCOME_LABEL,
  type RowOutcome,
} from "./enquiryReview";
import type { Resolution } from "./resolve";
import type { PriceRow } from "../data/types";
import type { ParsedLine } from "./parseTypes";

function row(patch: Partial<PriceRow> = {}): PriceRow {
  return {
    category: "SPECTRA_PVC_FITTING",
    productFamily: "Coupler",
    sizeMM: 110,
    sizeInch: '4"',
    spec: "6KG",
    joint: "Ring",
    standard: "IS 4985",
    unit: "NOS",
    priceUnitBasis: "NOS",
    listPricePerUnit: 120,
    source: "seed",
    ...patch,
  } as PriceRow;
}

function line(patch: Partial<ParsedLine> = {}): ParsedLine {
  return { raw: "110MM PVC COLLAR", qty: 10, ...patch };
}

const matched: Resolution = {
  status: "matched",
  line: line(),
  row: row(),
  qty: 10,
  unit: "NOS",
  notes: [],
};

const ambiguous: Resolution = {
  status: "ambiguous",
  line: line({ qty: 5 }),
  candidates: [row({ spec: "4KG", listPricePerUnit: 90 }), row({ spec: "6KG" })],
  notes: [],
};

const unavailable: Resolution = {
  status: "unavailable",
  line: line({ qty: 3 }),
  reason: "we don't make that",
  nearest: [row({ sizeMM: 90, sizeInch: '3"', listPricePerUnit: 100 })],
};

describe("defaultDecision", () => {
  it("never pre-picks a candidate for an ambiguous line", () => {
    // The whole point of this screen is that the rep decides. Defaulting to
    // candidates[0] would be the resolver guessing under their name, and the
    // first candidate is first only because of catalogue order.
    expect(defaultDecision(ambiguous)).toBe("");
  });

  it("keeps an unavailable line on the quote to be priced by hand", () => {
    // Losing the line silently is worse than a ₹0 line the rep can see.
    expect(defaultDecision(unavailable)).toBe("manual");
  });

  it("uses the match for a line that resolved cleanly", () => {
    expect(defaultDecision(matched)).toBe("auto");
  });

  it("leaves out a row the model set aside as not our supply", () => {
    expect(defaultDecision(null)).toBe("skip");
  });
});

describe("decisionOptions", () => {
  it("makes an ambiguous line's choice explicit, with a way to decline", () => {
    const opts = decisionOptions(ambiguous);
    expect(opts[0].value).toBe("");
    expect(opts.map((o) => o.value)).toContain("cand:0");
    expect(opts.map((o) => o.value)).toContain("cand:1");
    // Both escapes matter: "none of these" and "leave out" are different
    // answers, and neither should require abandoning the row undecided.
    expect(opts.map((o) => o.value)).toContain("manual");
    expect(opts.map((o) => o.value)).toContain("skip");
  });

  it("shows prices so the choice can be made without opening the catalogue", () => {
    const opts = decisionOptions(ambiguous);
    expect(opts[1].label).toContain("₹90");
    expect(opts[2].label).toContain("₹120");
  });

  it("only spends space on the category when candidates span more than one", () => {
    const same = decisionOptions(ambiguous);
    expect(same[1].label).not.toContain("PVC Fitting");

    const spanning = decisionOptions({
      ...ambiguous,
      candidates: [row(), row({ category: "HDPE" })],
    } as Resolution);
    expect(spanning[1].label).toContain("PVC Fitting");
  });

  it("names the category in words, never the raw key", () => {
    // "SPECTRA_PVC_FITTING" is a column in a CSV. A rep choosing a product
    // should not have to read one.
    const spanning = decisionOptions({
      ...ambiguous,
      candidates: [row(), row({ category: "HDPE" })],
    } as Resolution);
    expect(spanning[1].label).not.toContain("SPECTRA_PVC_FITTING");
  });

  it("offers the near matches as substitutions, labelled as such", () => {
    const opts = decisionOptions(unavailable);
    expect(opts.map((o) => o.value)).toEqual(["manual", "use:0", "skip"]);
    expect(opts[1].label).toMatch(/^Supply instead: /);
  });

  it("lets a row the model set aside be brought back", () => {
    // The model does sometimes file something we sell under "not our supply",
    // so that verdict has to be reversible.
    expect(decisionOptions(null).map((o) => o.value)).toEqual(["skip", "manual"]);
  });

  it("lets a cleanly matched line be dropped", () => {
    expect(decisionOptions(matched).map((o) => o.value)).toEqual(["auto", "skip"]);
  });
});

describe("needsApproval", () => {
  it("is true only for the model's own unassisted pick", () => {
    expect(needsApproval("auto")).toBe(true);
    expect(needsApproval("cand:0")).toBe(false);
    expect(needsApproval("use:0")).toBe(false);
    expect(needsApproval("manual")).toBe(false);
    expect(needsApproval("skip")).toBe(false);
    expect(needsApproval("")).toBe(false);
  });
});

describe("rowOutcome", () => {
  it("holds a clean match at 'confirm' until a human ticks it", () => {
    // Nobody but the model has looked at this line yet — it should not read
    // as settled just because the resolver was confident.
    expect(rowOutcome(matched, "auto", false)).toBe("confirm");
    expect(rowOutcome(matched, "auto", true)).toBe("ready");
  });

  it("treats a rep's own choice as already approved — no further tick needed", () => {
    // A chosen candidate or substitute is itself a human decision; `approved`
    // is irrelevant here and both true and false read the same.
    expect(rowOutcome(ambiguous, "cand:1", false)).toBe("ready");
    expect(rowOutcome(unavailable, "use:0", false)).toBe("ready");
  });

  it("keeps an undecided line visibly undecided", () => {
    expect(rowOutcome(ambiguous, "", false)).toBe("pick");
  });

  it("separates priced-by-hand from left-out", () => {
    expect(rowOutcome(unavailable, "manual", false)).toBe("byhand");
    expect(rowOutcome(unavailable, "skip", false)).toBe("out");
    expect(rowOutcome(null, "manual", false)).toBe("byhand");
    expect(rowOutcome(null, "skip", false)).toBe("out");
  });
});

describe("OUTCOME_ORDER", () => {
  it("puts what needs attention first and settled matches last", () => {
    expect(OUTCOME_ORDER.pick).toBeLessThan(OUTCOME_ORDER.confirm);
    expect(OUTCOME_ORDER.confirm).toBeLessThan(OUTCOME_ORDER.byhand);
    expect(OUTCOME_ORDER.byhand).toBeLessThan(OUTCOME_ORDER.out);
    expect(OUTCOME_ORDER.out).toBeLessThan(OUTCOME_ORDER.ready);
  });
});

describe("plannedLine", () => {
  it("carries the resolver's own qty and unit for a matched line", () => {
    expect(plannedLine(matched, "auto")).toEqual({
      row: matched.status === "matched" ? matched.row : row(),
      unit: "NOS",
      qty: 10,
      substituted: false,
    });
  });

  it("uses the enquiry's qty for a chosen candidate", () => {
    const planned = plannedLine(ambiguous, "cand:0");
    expect(planned?.qty).toBe(5);
    expect(planned?.row.spec).toBe("4KG");
    expect(planned?.substituted).toBe(false);
  });

  it("flags a substitution so the description can say so", () => {
    // Quoting 90mm against a request for something else has to be stated on
    // the quote, the way a rep writing it by hand would.
    const planned = plannedLine(unavailable, "use:0");
    expect(planned?.substituted).toBe(true);
    expect(planned?.row.sizeMM).toBe(90);
  });

  it("contributes nothing for skip, manual or undecided", () => {
    expect(plannedLine(ambiguous, "")).toBeNull();
    expect(plannedLine(ambiguous, "skip")).toBeNull();
    expect(plannedLine(unavailable, "manual")).toBeNull();
    expect(plannedLine(null, "manual")).toBeNull();
  });

  it("falls back to qty 1 when the enquiry gave none", () => {
    const zeroQty = { ...ambiguous, line: line({ qty: 0 }) } as Resolution;
    expect(plannedLine(zeroQty, "cand:0")?.qty).toBe(1);
  });

  it("returns null rather than throwing on an index that no longer exists", () => {
    // Guards a stale decision surviving a re-parse with fewer candidates.
    expect(plannedLine(ambiguous, "cand:99")).toBeNull();
    expect(plannedLine(unavailable, "use:99")).toBeNull();
  });

  it("ignores a decision that doesn't belong to this row's status", () => {
    expect(plannedLine(matched, "cand:0")).toBeNull();
    expect(plannedLine(ambiguous, "use:0")).toBeNull();
  });
});

describe("describeRow", () => {
  it("reads exactly the way the quote will print it — it's the same function", () => {
    // describeRow is defaultDescription; there is no second implementation
    // left to drift out of step with what a quote actually says.
    // SPECTRA_PVC_FITTING carries a descriptionPrefix — "Coupler" alone would
    // be indistinguishable from HDPE_EF_FITTING's or PPR_FITTING's own.
    expect(describeRow(row())).toBe('PVC Coupler 110MM (4") 6KG IS 4985');
  });

  it("leaves the standard off PPH, matching the quote", () => {
    expect(describeRow(row({ category: "PPH", standard: "IS 4984" }))).not.toContain("IS 4984");
  });

  it("prints ID (not OD) for DWC_DRAIN — sold by inner diameter", () => {
    expect(
      describeRow(
        row({
          category: "DWC_DRAIN",
          productFamily: "DWC Pipe",
          sizeMM: 170,
          odMM: 195,
          sizeInch: "",
          spec: "SN4",
          joint: "",
          standard: "IS 16098",
        })
      )
    ).toBe("DWC Pipe ID 170MM SN4 IS 16098");
  });

  it("prints both ID and OD for DWC_ELEC — the PO states both", () => {
    expect(
      describeRow(
        row({
          category: "DWC_ELEC",
          productFamily: "DWC Electrical Pipe",
          sizeMM: 38,
          odMM: 50,
          sizeInch: "",
          spec: "",
          joint: "",
          standard: "IS 16025 PT 24",
        })
      )
    ).toBe("DWC Electrical Pipe ID 38MM OD 50MM IS 16025 PT 24");
  });

  it("prints OD, ID and the picked colour for HDPE_PLB", () => {
    // sizeMM/odMM are swapped at the data layer so sizeMM is OD, the pick,
    // and odMM is ID — see the HDPE_PLB migration and CategoryConfig entry.
    expect(
      describeRow(
        row({
          category: "HDPE_PLB",
          productFamily: "HDPE PLB Pipe",
          sizeMM: 40,
          odMM: 33,
          sizeInch: "",
          spec: "Without Rope",
          joint: "Blue",
          standard: "",
        })
      )
    ).toBe("HDPE PLB Pipe OD 40MM ID 33MM Without Rope Blue");
  });

  it("never prints Joint for a category where it's a fixed reference value", () => {
    // MDPE_SADDLE's Joint is a constant ("BLUE") shown separately, never
    // folded into the printed line — unlike PPR/PPR_FITTING/HDPE_PLB.
    expect(
      describeRow(
        row({
          category: "MDPE_SADDLE",
          productFamily: "PP Saddle",
          sizeMM: 0,
          sizeInch: '110mm x 3/4"',
          spec: "Brass Thread",
          joint: "BLUE",
          standard: "",
        })
      )
    ).not.toContain("BLUE");
  });
});

describe("reviewSummary and consequenceText", () => {
  const outcomes: RowOutcome[] = ["ready", "ready", "pick", "confirm", "byhand", "out"];

  it("counts every row exactly once", () => {
    const s = reviewSummary(outcomes);
    expect(s).toEqual({ ready: 2, pick: 1, confirm: 1, byhand: 1, out: 1, total: 6 });
    expect(s.ready + s.pick + s.confirm + s.byhand + s.out).toBe(s.total);
  });

  it("says out loud that undecided AND unconfirmed lines get dropped", () => {
    // The consequence a rep most needs is the one they didn't choose — and an
    // unticked match is just as much "didn't choose" as an unpicked candidate.
    const text = consequenceText(reviewSummary(outcomes));
    expect(text).toContain("still undecided");
    expect(text).toContain("left out");
    // Both buckets collapse into one number, not two, since the consequence
    // — excluded unless something changes — is identical either way.
    expect(text).toContain("2 still undecided");
  });

  it("stays quiet about buckets that are empty", () => {
    const text = consequenceText(reviewSummary(["ready", "ready"]));
    expect(text).toBe("2 priced");
  });

  it("says something useful when there is nothing at all", () => {
    expect(consequenceText(reviewSummary([]))).toBe("Nothing to add yet.");
  });
});

describe("buildReviewRows", () => {
  it("keeps the customer's own order, numbered so it reconciles", () => {
    // A rep checking our reading is holding their email; line 2 there has to
    // be line 2 here or the check cannot be done.
    const rows = buildReviewRows([matched, ambiguous, unavailable]);
    expect(rows.map((r) => r.position)).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.resolution?.status)).toEqual([
      "matched",
      "ambiguous",
      "unavailable",
    ]);
  });

  it("includes the rows the model set aside, so the count adds up", () => {
    // If they pasted 5 lines and the table shows 3, the natural question is
    // what happened to the other 2 — and the answer belongs on screen.
    const rows = buildReviewRows([matched], ["Civil works — excavation", "TOTAL"]);
    expect(rows).toHaveLength(3);
    expect(rows[1].resolution).toBeNull();
    expect(rows[2].raw).toBe("TOTAL");
  });

  it("gives every row a distinct key across both sources", () => {
    const rows = buildReviewRows([matched, ambiguous], ["x"]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it("trims the wording and carries the quantity through", () => {
    const padded = { ...matched, line: line({ raw: "  110MM PVC COLLAR  ", qty: 7 }) } as Resolution;
    const [row0] = buildReviewRows([padded]);
    expect(row0.raw).toBe("110MM PVC COLLAR");
    expect(row0.qty).toBe(7);
  });

  it("handles an enquiry that produced nothing at all", () => {
    expect(buildReviewRows([], [])).toEqual([]);
    expect(buildReviewRows([])).toEqual([]);
  });
});

describe("Print as written", () => {
  it("is the one plain choice beside Leave out for a line we cannot price", () => {
    const labels = decisionOptions(null).map((o) => o.label);
    expect(labels).toEqual(["Leave out", "Print as written"]);
  });

  it("no longer talks about manual lines or pricing by hand", () => {
    const unavailable = { status: "unavailable", line: { raw: "GOLD TAP", qty: 1 }, reason: "Not in our catalogue", nearest: [] } as unknown as Resolution;
    const labels = decisionOptions(unavailable).map((o) => o.label).join("|");
    expect(labels).toContain("Print as written");
    expect(labels).not.toMatch(/manual|by hand/i);
  });

  it("is what the status and the button's summary call it", () => {
    expect(OUTCOME_LABEL.byhand).toBe("As written");
    const text = consequenceText({ ready: 1, pick: 0, confirm: 0, byhand: 2, out: 0, total: 3 });
    expect(text).toContain("2 printed as written");
    expect(text).not.toMatch(/by hand/i);
  });

  it("uses no em dashes in anything a rep reads", () => {
    const all = [
      ...decisionOptions(null).map((o) => o.label),
      ...Object.values(OUTCOME_LABEL),
      consequenceText({ ready: 1, pick: 1, confirm: 1, byhand: 1, out: 1, total: 5 }),
    ].join(" ");
    expect(all).not.toContain("—");
  });
});
