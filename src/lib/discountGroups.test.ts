import { describe, it, expect } from "vitest";
import { discountGroupKey, distinctDiscountGroups, OTHER_CUSTOM_LABEL } from "./discountGroups";

const label = (category: string) => `${category} label`;

describe("discountGroupKey", () => {
  it("uses the real category for a catalogue line", () => {
    expect(
      discountGroupKey({ category: "GI_FLANGE", description: "GI FLANGE 50MM", isCustom: false })
    ).toBe("GI_FLANGE");
  });

  it("uses the first word of the description for a custom line", () => {
    expect(discountGroupKey({ category: "CUSTOM", description: "FRP Flange 100mm", isCustom: true })).toBe(
      "CUSTOM:FRP"
    );
    expect(discountGroupKey({ category: "CUSTOM", description: "ppc valve", isCustom: true })).toBe(
      "CUSTOM:PPC"
    );
  });

  it("strips punctuation from the first word and normalises case", () => {
    expect(discountGroupKey({ category: "CUSTOM", description: "  FRP, 20mm", isCustom: true })).toBe(
      "CUSTOM:FRP"
    );
  });

  it("skips a leading size token to find the first real word", () => {
    expect(discountGroupKey({ category: "CUSTOM", description: "20mm FRP Pipe", isCustom: true })).toBe(
      "CUSTOM:FRP"
    );
  });

  it("falls back to one shared bucket for a blank or number-only first word", () => {
    expect(discountGroupKey({ category: "CUSTOM", description: "", isCustom: true })).toBe(
      `CUSTOM:${OTHER_CUSTOM_LABEL}`
    );
    expect(discountGroupKey({ category: "CUSTOM", description: "   ", isCustom: true })).toBe(
      `CUSTOM:${OTHER_CUSTOM_LABEL}`
    );
    expect(discountGroupKey({ category: "CUSTOM", description: "20mm", isCustom: true })).toBe(
      `CUSTOM:${OTHER_CUSTOM_LABEL}`
    );
  });
});

describe("distinctDiscountGroups", () => {
  it("groups custom lines separately by first word instead of all sharing one bucket", () => {
    const lines = [
      { category: "CUSTOM", description: "FRP Flange 100mm", isCustom: true },
      { category: "CUSTOM", description: "FRP Elbow", isCustom: true },
      { category: "CUSTOM", description: "PPC Valve", isCustom: true },
      { category: "GI_FLANGE", description: "GI Flange 50mm", isCustom: false },
    ];
    const groups = distinctDiscountGroups(lines, label);
    expect(groups).toEqual([
      { key: "CUSTOM:FRP", label: "Custom: FRP", count: 2 },
      { key: "CUSTOM:PPC", label: "Custom: PPC", count: 1 },
      { key: "GI_FLANGE", label: "GI_FLANGE label", count: 1 },
    ]);
  });

  it("recomputes cleanly as lines are added and removed", () => {
    expect(distinctDiscountGroups([], label)).toEqual([]);
    const one = [{ category: "CUSTOM", description: "FRP Tee", isCustom: true }];
    expect(distinctDiscountGroups(one, label)).toEqual([{ key: "CUSTOM:FRP", label: "Custom: FRP", count: 1 }]);
  });
});
