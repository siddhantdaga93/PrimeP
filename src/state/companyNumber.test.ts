// Switching company on a quote that hasn't been generated: a number the rep
// chose follows the company; an automatic (blank) one stays blank.
import { describe, it, expect } from "vitest";
import { makeInitialState, quoteReducer } from "./quoteReducer";
import { loadSeed } from "../data/sheet";

const { config } = loadSeed();

describe("SET_COMPANY and the quote number", () => {
  it("a number the rep set follows the company", () => {
    let s = makeInitialState(config);
    s = quoteReducer(s, { type: "SET_QUOTE_NUMBER", value: "PPF/587/2026-27" });
    s = quoteReducer(s, { type: "SET_COMPANY", company: "RISHI" });
    expect(s.company).toBe("RISHI");
    expect(s.quoteNumber).toBe("RISHI/587/2026-27");
  });

  it("an automatic number stays automatic", () => {
    let s = makeInitialState(config);
    s = quoteReducer(s, { type: "SET_COMPANY", company: "PTEL" });
    expect(s.quoteNumber).toBe("");
  });

  it("a revision's number is not rewritten", () => {
    let s = makeInitialState(config);
    s = quoteReducer(s, { type: "SET_QUOTE_NUMBER", value: "PPF/557/2026-27 REVISED" });
    s = quoteReducer(s, { type: "SET_COMPANY", company: "RISHI" });
    expect(s.quoteNumber).toBe("PPF/557/2026-27 REVISED");
  });
});
