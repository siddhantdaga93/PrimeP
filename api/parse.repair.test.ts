// The model can break its own tool schema. This is what stops that from
// reaching the browser as a dead screen.
import { describe, it, expect } from "vitest";
import { repairResult } from "./parse";

describe("repairResult", () => {
  it("passes a well-formed result through untouched", () => {
    const input = { customer: { name: "A" }, lines: [{ raw: "x", qty: 1 }], ignored: ["civil"] };
    expect(repairResult(input)).toEqual(input);
  });

  it("parses `lines` that arrived as a JSON string", () => {
    // Observed from claude-haiku-4-5 on a real enquiry: the whole array came
    // back as a string, and the parse screen threw .map is not a function.
    const out = repairResult({ customer: {}, lines: '[{"raw":"HDPE PLB","qty":1000}]' });
    expect(out?.lines).toEqual([{ raw: "HDPE PLB", qty: 1000 }]);
  });

  it("drops a broken `ignored` rather than failing the whole parse", () => {
    const out = repairResult({ lines: [], ignored: "civil works" });
    expect(out).toEqual({ lines: [] });
  });

  it("keeps `ignored` when it is a JSON string of an array", () => {
    const out = repairResult({ lines: [], ignored: '["civil works"]' });
    expect(out?.ignored).toEqual(["civil works"]);
  });

  it("refuses anything where lines cannot be made an array", () => {
    expect(repairResult({ lines: "not json at all" })).toBeNull();
    expect(repairResult({ lines: '{"raw":"x"}' })).toBeNull();
    expect(repairResult({ lines: 42 })).toBeNull();
    expect(repairResult({ customer: {} })).toBeNull();
    expect(repairResult(null)).toBeNull();
    expect(repairResult("nope")).toBeNull();
  });
});
