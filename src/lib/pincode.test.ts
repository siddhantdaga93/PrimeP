// The pure half of pincode.ts. lookupPincode itself needs a real fetch to
// /api/pincode (only served under `vercel dev`), so it's exercised in the
// browser rather than here — these tests cover the two things that can be
// checked without a network call, and the false-positive case that matters
// most: a mobile number or GST string sitting in the same address text.
import { describe, it, expect } from "vitest";
import { isValidPincode, extractPincode } from "./pincode";

describe("isValidPincode", () => {
  it("accepts exactly six digits", () => {
    expect(isValidPincode("560066")).toBe(true);
  });

  it("tolerates surrounding whitespace", () => {
    expect(isValidPincode(" 560066 ")).toBe(true);
  });

  it("rejects the wrong length", () => {
    expect(isValidPincode("56006")).toBe(false);
    expect(isValidPincode("5600666")).toBe(false);
  });

  it("rejects non-digits", () => {
    expect(isValidPincode("56006A")).toBe(false);
    expect(isValidPincode("")).toBe(false);
  });
});

describe("extractPincode", () => {
  it("finds a pincode sitting inside an address line", () => {
    expect(extractPincode("12 MG Road, Whitefield, Bangalore 560066, Karnataka")).toBe(
      "560066"
    );
  });

  it("returns null when there is no 6-digit run", () => {
    expect(extractPincode("12 MG Road, Whitefield, Bangalore, Karnataka")).toBeNull();
  });

  // The reason for the \b anchors: a 6-digit match is only real if it's not
  // part of a longer digit run. These pin down that a mobile number or a GST
  // string never gets mistaken for a pincode.
  it("does not match inside a 10-digit mobile number", () => {
    expect(extractPincode("Contact: 9845012345")).toBeNull();
  });

  it("does not match inside a 15-character GST number", () => {
    expect(extractPincode("GST: 29AAHCP5527H1Z4")).toBeNull();
  });

  it("still finds the real pincode when a mobile number is in the same string", () => {
    expect(extractPincode("Mob: 9845012345, Bangalore 560066")).toBe("560066");
  });

  it("picks the first match when more than one 6-digit run is present", () => {
    // An acknowledged limitation, not a crash — documented in pincode.ts.
    expect(extractPincode("560066 or maybe 400001")).toBe("560066");
  });
});
