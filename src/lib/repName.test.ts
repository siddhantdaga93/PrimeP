// Who's using this browser, and whether switching that changes who signs the quote.
//
// The signatory rule is the subtlest thing in the identity change and the one
// most likely to be "simplified" later into re-signing whatever is open — which
// would quietly put your name on a colleague's quote.
import { describe, it, expect } from "vitest";
import { isValidRep, signatoryAfterRepSwitch, signatoryForRestoredDraft } from "./repName";

const SIGNATORIES = ["RIZWAN", "RIYA", "LALITHA", "LAKSHMI", "VIKAS", "MUKESH"];

describe("isValidRep", () => {
  it("accepts a name on the list", () => {
    expect(isValidRep("LALITHA", SIGNATORIES)).toBe(true);
  });

  it("rejects an empty name — a fresh or cleared browser", () => {
    expect(isValidRep("", SIGNATORIES)).toBe(false);
    expect(isValidRep("   ", SIGNATORIES)).toBe(false);
  });

  it("rejects a name no longer on the list — someone who left", () => {
    // Both this and the empty case dead-end identically: the quote can't be
    // signed, and the editor has no signatory control to fix it with.
    expect(isValidRep("SOMEONE WHO LEFT", SIGNATORIES)).toBe(false);
  });

  it("rejects everything while the list is still empty", () => {
    // Guards against forcing the picker against the bundled seed config before
    // the real signatory list has loaded.
    expect(isValidRep("LALITHA", [])).toBe(false);
  });

  it("tolerates stray whitespace on either side", () => {
    expect(isValidRep(" LALITHA ", SIGNATORIES)).toBe(true);
    expect(isValidRep("LALITHA", [" LALITHA "])).toBe(true);
  });
});

describe("signatoryAfterRepSwitch", () => {
  it("signs an unsigned quote as the incoming rep", () => {
    const next = signatoryAfterRepSwitch("LALITHA", "RIYA", { choice: "", custom: "" });
    expect(next).toEqual({ choice: "RIYA", custom: "" });
  });

  it("follows along when the quote was signed by the outgoing rep", () => {
    const next = signatoryAfterRepSwitch("LALITHA", "RIYA", {
      choice: "LALITHA",
      custom: "",
    });
    expect(next).toEqual({ choice: "RIYA", custom: "" });
  });

  it("leaves a colleague's signature alone", () => {
    // The case this rule exists for: open MUKESH's archived quote, switch rep to
    // RIYA, and MUKESH must still be the signatory on his own quote.
    const current = { choice: "MUKESH", custom: "" };
    const next = signatoryAfterRepSwitch("LALITHA", "RIYA", current);
    expect(next).toBe(current);
  });

  it("leaves a hand-typed custom signatory alone", () => {
    const current = { choice: "{custom}", custom: "R. SHARMA" };
    const next = signatoryAfterRepSwitch("LALITHA", "RIYA", current);
    expect(next).toBe(current);
  });

  it("treats a whitespace-only custom signatory as unsigned", () => {
    // resolvedSignatory trims, so this renders as no signatory at all and should
    // be claimed rather than preserved.
    const next = signatoryAfterRepSwitch("LALITHA", "RIYA", {
      choice: "{custom}",
      custom: "   ",
    });
    expect(next).toEqual({ choice: "RIYA", custom: "" });
  });

  it("still follows when the outgoing rep name had stray whitespace", () => {
    const next = signatoryAfterRepSwitch(" LALITHA ", "RIYA", {
      choice: "LALITHA",
      custom: "",
    });
    expect(next).toEqual({ choice: "RIYA", custom: "" });
  });
});

describe("signatoryForRestoredDraft", () => {
  // The bug this exists to close: a draft autosaved by one rep, restored on
  // reload (or a shift change on a shared computer) while someone else is
  // now signed in — with no "switch rep" click for signatoryAfterRepSwitch
  // to ever see.
  it("blanks a draft signed by whoever was previously using this device", () => {
    const restored = { choice: "RIYA", custom: "" };
    const next = signatoryForRestoredDraft(restored, "LALITHA");
    expect(next).toEqual({ choice: "", custom: "" });
  });

  it("leaves it alone when it already matches whoever's using it now", () => {
    // The ordinary case: the same rep reloading their own in-progress quote.
    const restored = { choice: "LALITHA", custom: "" };
    const next = signatoryForRestoredDraft(restored, "LALITHA");
    expect(next).toBe(restored);
  });

  it("blanks an already-blank draft when no one is identified yet", () => {
    const restored = { choice: "", custom: "" };
    const next = signatoryForRestoredDraft(restored, "");
    expect(next).toEqual({ choice: "", custom: "" });
  });

  it("blanks a draft when nobody is identified on this device yet", () => {
    const restored = { choice: "RIYA", custom: "" };
    const next = signatoryForRestoredDraft(restored, "");
    expect(next).toEqual({ choice: "", custom: "" });
  });

  it("leaves a hand-typed custom signatory alone regardless of who's active", () => {
    const restored = { choice: "{custom}", custom: "R. SHARMA" };
    const next = signatoryForRestoredDraft(restored, "LALITHA");
    expect(next).toBe(restored);
  });

  it("tolerates stray whitespace on the current rep's name", () => {
    const restored = { choice: "LALITHA", custom: "" };
    const next = signatoryForRestoredDraft(restored, " LALITHA ");
    expect(next).toBe(restored);
  });
});
