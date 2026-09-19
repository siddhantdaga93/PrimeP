// Typing behaviour and validation for the customer and terms fields.
//
// The capitalisation tests are written as sequences of keystrokes on purpose:
// "capitalise the first letter" is easy to get right for one letter typed into
// an empty box and easy to get wrong the moment a rep edits, pastes, or wants a
// lowercase letter on purpose.
import { describe, it, expect } from "vitest";
import {
  formatTyped,
  deletionOf,
  caretAfter,
  cleanMobile,
  cleanPincode,
  cleanGst,
  pincodeProblem,
  mobileProblem,
  gstProblem,
  dateProblem,
  type FieldMode,
  type Deletion,
} from "./fieldFormat";

/** Type `keys` one character at a time into a field, as the browser would. */
function typeInto(mode: FieldMode, start: string, keys: string): string {
  let value = start;
  for (const key of keys) value = formatTyped(mode, value, value + key);
  return value;
}

describe("words — capital at the start of each word", () => {
  it("capitalises as the rep types", () => {
    expect(typeInto("words", "", "abc traders")).toBe("Abc Traders");
  });

  it("leaves capitals the rep typed themselves alone", () => {
    expect(typeInto("words", "", "ABC traders")).toBe("ABC Traders");
    expect(typeInto("words", "", "12, MG road")).toBe("12, MG Road");
  });

  it("does not capitalise mid-word, so apostrophes and dots don't split words", () => {
    expect(typeInto("words", "", "ram's e.g.")).toBe("Ram's E.g.");
  });

  it("capitalises after a bracket, slash or hyphen", () => {
    expect(typeInto("words", "", "(opp) a/c ram-lal")).toBe("(Opp) A/C Ram-Lal");
  });

  it("capitalises every word of a pasted block", () => {
    expect(formatTyped("words", "", "12 mg road, whitefield")).toBe("12 Mg Road, Whitefield");
  });

  it("leaves what was already there untouched when text is inserted", () => {
    // Only the newly typed "x" is a candidate — "abc" and "def" stay as they were.
    expect(formatTyped("words", "abc def", "abc xdef")).toBe("abc Xdef");
    // Inside a word there's nothing to capitalise.
    expect(formatTyped("words", "abc def", "abc dxef")).toBe("abc dxef");
  });

  it("never touches a deletion", () => {
    expect(formatTyped("words", "Abc Traders", "Abc Trader")).toBe("Abc Trader");
  });

  it("lets a rep type over a capital with its lowercase", () => {
    // Select the "M" of "Mumbai" and type "m".
    expect(formatTyped("words", "Mumbai", "mumbai")).toBe("mumbai");
  });

  it("lets a rep backspace the capital and retype it lowercase", () => {
    const afterBackspace = formatTyped("words", "M", "");
    const deleted = deletionOf("M", afterBackspace) as Deletion;
    expect(deleted).toEqual({ at: 0, char: "M" });
    expect(formatTyped("words", "", "m", deleted)).toBe("m");
  });

  it("still capitalises when a rep clears a field and starts again", () => {
    // Select-all then type "a": more than one character was replaced, so it's
    // a fresh start, not a lowercase-on-purpose.
    expect(formatTyped("words", "Mumbai", "a")).toBe("A");
  });

  it("does not remember a deletion for a different letter", () => {
    const deleted: Deletion = { at: 0, char: "M" };
    expect(formatTyped("words", "", "p", deleted)).toBe("P");
  });

  it("capitalises text typed over a selection, even when it ends like what it replaced", () => {
    // Select "Mumbai" and type "i". Compared as plain strings that reads as
    // "deleted 'Mumba'" — the browser's caret (after the "i") says otherwise.
    expect(formatTyped("words", "Mumbai", "i")).toBe("i"); // no caret: ambiguous
    expect(formatTyped("words", "Mumbai", "i", null, 1)).toBe("I");
    // And the same for a lowercase the rep already had.
    expect(formatTyped("words", "Kk", "k", null, 1)).toBe("K");
  });

  it("finds a single-character deletion by the caret, not by guessing", () => {
    expect(deletionOf("Kk", "k", 0)).toEqual({ at: 0, char: "K" }); // Backspace on the K
    expect(deletionOf("Kk", "k", 1)).toBeNull(); // typed over both letters
  });

  it("leaves scripts without capitals alone", () => {
    expect(typeInto("words", "", "मुंबई")).toBe("मुंबई");
  });
});

describe("sentence — capital at the start of each sentence", () => {
  it("capitalises the first letter only", () => {
    expect(typeInto("sentence", "", "rate valid for 3 days")).toBe("Rate valid for 3 days");
  });

  it("capitalises after a full stop, and after a new line", () => {
    expect(typeInto("sentence", "", "first. second")).toBe("First. Second");
    expect(formatTyped("sentence", "One.", "One.\ntwo")).toBe("One.\nTwo");
  });

  it("does not capitalise after a comma", () => {
    expect(typeInto("sentence", "", "a, b")).toBe("A, b");
  });

  it("respects a lowercase the rep chose on purpose", () => {
    expect(formatTyped("sentence", "Rate", "rate")).toBe("rate");
  });
});

describe("upper — terms & conditions", () => {
  it("capitalises everything, including a pasted lowercase run", () => {
    expect(formatTyped("upper", "", "valid for 7 days")).toBe("VALID FOR 7 DAYS");
    expect(typeInto("upper", "", "extra")).toBe("EXTRA");
  });
});

describe("pincode", () => {
  it("cannot hold anything but digits, at most six", () => {
    expect(formatTyped("pincode", "56", "56a")).toBe("56");
    expect(formatTyped("pincode", "", "5 6 0 0 3 4 7")).toBe("560034");
    expect(cleanPincode("Bangalore")).toBe("");
  });
});

describe("mobile", () => {
  it("cannot hold anything but digits, at most ten", () => {
    expect(cleanMobile("98765 43210")).toBe("9876543210");
    expect(cleanMobile("98765-43210")).toBe("9876543210");
    expect(cleanMobile("abc")).toBe("");
    expect(cleanMobile("98765432101")).toBe("9876543210");
  });

  it("drops a pasted +91 or leading 0", () => {
    expect(cleanMobile("+91 98765 43210")).toBe("9876543210");
    expect(cleanMobile("+91-9876543210")).toBe("9876543210");
    expect(cleanMobile("09876543210")).toBe("9876543210");
  });

  it("does not eat the start of a number typed by hand", () => {
    // Typing 91…, 0… one digit at a time must not be mistaken for a prefix.
    expect(typeInto("mobile", "", "919")).toBe("919");
    expect(typeInto("mobile", "", "0")).toBe("0");
  });
});

describe("gst", () => {
  it("is capitals and digits only, at most fifteen", () => {
    expect(cleanGst("29abcde1234f1z5")).toBe("29ABCDE1234F1Z5");
    expect(cleanGst("29 ABCDE-1234 F1Z5")).toBe("29ABCDE1234F1Z5");
    expect(cleanGst("29ABCDE1234F1Z5XYZ")).toBe("29ABCDE1234F1Z5");
  });
});

describe("date", () => {
  it("holds digits and dots only, at most ten characters", () => {
    expect(formatTyped("date", "19.09.202", "19.09.202a")).toBe("19.09.202");
    expect(formatTyped("date", "", "19-09-2026")).toBe("19092026");
    expect(formatTyped("date", "", "19.09.20261")).toBe("19.09.2026");
  });
});

describe("caretAfter", () => {
  it("leaves the caret where it is when only capitals change", () => {
    expect(caretAfter("words", "abc def", 5)).toBe(5);
  });

  it("moves the caret back by the characters dropped before it", () => {
    // "98 765" with the caret after the 5 (index 6): the space before it goes.
    expect(caretAfter("mobile", "98 765", 6)).toBe(5);
  });
});

describe("validation", () => {
  it("accepts blank optional fields", () => {
    expect(pincodeProblem("")).toBeNull();
    expect(mobileProblem("  ")).toBeNull();
    expect(gstProblem("")).toBeNull();
  });

  it("pincode: six digits, never starting 0", () => {
    expect(pincodeProblem("560034")).toBeNull();
    expect(pincodeProblem("56003")).toBe("Pincode must be 6 digits");
    expect(pincodeProblem("56003a")).toBe("Pincode must be 6 digits");
    expect(pincodeProblem("060034")).toBe("Pincode can't start with 0");
  });

  it("mobile: ten digits starting 6-9, and says which rule was broken", () => {
    expect(mobileProblem("9876543210")).toBeNull();
    expect(mobileProblem("6000000000")).toBeNull();
    expect(mobileProblem("987654321")).toBe("Mobile must be 10 digits");
    expect(mobileProblem("98765432101")).toBe("Mobile must be 10 digits");
    expect(mobileProblem("5876543210")).toBe("Mobile numbers start with 6, 7, 8 or 9");
    // Left over from before this field cleaned itself up.
    expect(mobileProblem("98765 43210")).toBe("Mobile must be 10 digits");
  });

  it("gst: the real 15-character shape, and says which rule was broken", () => {
    expect(gstProblem("29ABCDE1234F1Z5")).toBeNull();
    expect(gstProblem("29ABCDE1234F1Z")).toBe("GST number must be 15 characters");
    expect(gstProblem("29abcde1234f1z5")).toMatch(/right format/);
    expect(gstProblem("29ABCDE1234F1X5")).toMatch(/right format/); // 14th must be Z
  });

  it("date: a real dd.mm.yyyy day, and never blank", () => {
    expect(dateProblem("19.09.2026")).toBeNull();
    expect(dateProblem("5.9.2026")).toBeNull();
    expect(dateProblem("29.02.2028")).toBeNull(); // leap year
    expect(dateProblem("29.02.2027")).toBe("Date must be dd.mm.yyyy");
    expect(dateProblem("31.04.2026")).toBe("Date must be dd.mm.yyyy");
    expect(dateProblem("2026-09-19")).toBe("Date must be dd.mm.yyyy");
    expect(dateProblem("")).toBe("Date is missing");
  });
});
