// Which categories get a material/system prefix ahead of the part name, and
// why it matters: the printed quote is one flat list with no section headers
// (see defaultDescription's own comment), so "COUPLER 63MM" on its own says
// nothing about which pipe system it belongs to — and several categories
// genuinely share the exact same bare part names.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { defaultDescription, withPrefix } from "./quoteReducer";
import type { PriceRow } from "../data/types";
import { compareSizesInOrder } from "../lib/resolve";

const { prices } = loadSeed();

function findRow(category: string, productFamily: string): PriceRow {
  const row = prices.find((p) => p.category === category && p.productFamily === productFamily);
  if (!row) throw new Error(`no ${category} row with productFamily "${productFamily}" in seed`);
  return row;
}

describe("defaultDescription — the real collision this exists to break", () => {
  it("prints a different, unambiguous line for the same part name in different categories", () => {
    // All four genuinely exist in the seed catalogue with this exact part name.
    const hdpeEf = defaultDescription(findRow("HDPE_EF_FITTING", "Coupler"));
    const ppr = defaultDescription(findRow("PPR_FITTING", "Coupler/Socket"));
    const cpvc = defaultDescription(findRow("SPECTRA_CPVC_FITTING", "Coupler"));
    const upvc = defaultDescription(findRow("SPECTRA_UPVC_FITTING", "Coupler"));

    expect(hdpeEf).toMatch(/^HDPE Electrofusion Coupler /);
    expect(ppr).toMatch(/^PPR Coupler\/Socket /);
    expect(cpvc).toMatch(/^CPVC Coupler /);
    expect(upvc).toMatch(/^UPVC Coupler /);

    // The whole point: four different products, four different printed lines.
    expect(new Set([hdpeEf, ppr, cpvc, upvc]).size).toBe(4);
  });
});

describe("defaultDescription — descriptionPrefix per category", () => {
  it("HDPE Electrofusion Fitting: 'HDPE Electrofusion' ahead of the part name", () => {
    expect(defaultDescription(findRow("HDPE_EF_FITTING", "Elbow 90°"))).toMatch(
      /^HDPE Electrofusion Elbow 90° /
    );
  });

  it("PPR Fitting, Threaded, Reducing and Weld Saddle: 'PPR' ahead of the part name", () => {
    expect(defaultDescription(findRow("PPR_FITTING", "Elbow 45°"))).toMatch(/^PPR Elbow 45° /);
    expect(defaultDescription(findRow("PPR_THREADED", "Female Threaded Elbow"))).toMatch(
      /^PPR Female Threaded Elbow /
    );
    expect(defaultDescription(findRow("PPR_REDUCING", "Reducing Elbow"))).toMatch(
      /^PPR Reducing Elbow /
    );
    expect(defaultDescription(findRow("PPR_SADDLE", "Female Threaded Weld Saddle"))).toMatch(
      /^PPR Female Threaded Weld Saddle /
    );
  });

  it("PP Fittings tab: 'PP Compression' ahead of every part name", () => {
    expect(defaultDescription(findRow("PE_PP_FITTING", "Coupler"))).toMatch(/^PP Compression Coupler /);
    expect(defaultDescription(findRow("PE_PP_FITTING", "Elbow 90"))).toMatch(/^PP Compression Elbow 90 /);
    expect(defaultDescription(findRow("PE_PP_FITTING", "Tee with Male Thread Offtake"))).toMatch(
      /^PP Compression Tee with Male Thread Offtake /
    );
    expect(defaultDescription(findRow("PE_PP_FITTING", "Reducer"))).toMatch(/^PP Compression Reducer /);
  });

  it("the four Spectra fitting ranges: their own material ahead of the part name", () => {
    expect(defaultDescription(findRow("SPECTRA_CPVC_FITTING", "Ball Valve (Long Handle)"))).toMatch(
      /^CPVC Ball Valve /
    );
    expect(defaultDescription(findRow("SPECTRA_UPVC_FITTING", "Ball Valve"))).toMatch(
      /^UPVC Ball Valve /
    );
    expect(defaultDescription(findRow("SPECTRA_PVC_FITTING", "Brass FTA"))).toMatch(/^PVC Brass FTA /);
    expect(defaultDescription(findRow("SPECTRA_SWR_FITTING", "Door Cap"))).toMatch(/^SWR Door Cap /);
  });

  it("prints the Spectra fitting's class, so two products at one size can't read alike", () => {
    // The source sheets name the class in the table title, not the size:
    // "ELBOW PN6" vs "ELBOW LW", and a whole separate PVC FABRICATED FITTINGS
    // banner. Entered verbatim those were separate items; as a Spec they have
    // to still reach the printed line or a 63mm elbow prints four ways
    // identically at four different prices.
    const find = (family: string, spec: string) => {
      const row = prices.find(
        (p) => p.category === "SPECTRA_PVC_FITTING" && p.productFamily === family && p.spec === spec
      );
      if (!row) throw new Error(`no SPECTRA_PVC_FITTING ${family} / ${spec} in seed`);
      return defaultDescription(row);
    };
    expect(find("Elbow", "HW (Heavy)")).toMatch(/^PVC Elbow .* HW \(Heavy\)$/);
    expect(find("Elbow", "PN6 (6KG)")).toMatch(/^PVC Elbow .* PN6 \(6KG\)$/);
    expect(find("Bend", "Fabricated 6KG")).toMatch(/^PVC Bend .* Fabricated 6KG$/);

    // Four Elbow classes, four distinct lines.
    const elbows = ["HW (Heavy)", "PN6 (6KG)", "PN4 (4KG)", "LW (Light)"].map((s) =>
      find("Elbow", s)
    );
    expect(new Set(elbows).size).toBe(4);
  });

  it("prints which socket an SWR fitting is for — it used to be in the item name", () => {
    const find = (spec: string) => {
      const row = prices.find(
        (p) =>
          p.category === "SPECTRA_SWR_FITTING" && p.productFamily === "Coupler" && p.spec === spec
      );
      if (!row) throw new Error(`no SWR Coupler / ${spec} in seed`);
      return defaultDescription(row);
    };
    expect(find("Ring Socket")).toMatch(/^SWR Coupler .* Ring Socket$/);
    expect(find("Pasting Socket")).toMatch(/^SWR Coupler .* Pasting Socket$/);
  });

  it("no longer doubles the prefix on the PVC solvent line", () => {
    // The item was entered as "PVC Solvent" under a category that already
    // prefixes "PVC", so the line read "PVC PVC Solvent 50ml".
    const line = defaultDescription(findRow("SPECTRA_PVC_FITTING", "Solvent"));
    expect(line).toMatch(/^PVC Solvent /);
    expect(line).not.toContain("PVC PVC");
  });

  it("keeps the moulded/fabricated marker out of the middle of a size", () => {
    // Was '3/4(M)" (20mm)' — the source's (M)/(F) footnote glued inside the
    // inch alias, so the quote printed the mark where the size should be.
    for (const category of ["SPECTRA_CPVC_FITTING", "SPECTRA_UPVC_FITTING"]) {
      for (const family of ["Long Bend", "Step Over Bend"]) {
        const rows = prices.filter((p) => p.category === category && p.productFamily === family);
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) {
          expect(row.sizeInch).not.toMatch(/\((M|F)\)/);
          expect(["Moulded", "Fabricated"]).toContain(row.spec);
          expect(defaultDescription(row)).toMatch(/ (Moulded|Fabricated)$/);
        }
      }
    }
  });

  it("leaves a category alone when its own productFamily already names the system", () => {
    // Prepending anything here would just repeat "PP Compression Fitting" or
    // "HDPE Pipe" — these categories were never ambiguous.
    expect(defaultDescription(findRow("PP_COMP_FITTING", "PP Compression Fitting"))).toMatch(
      /^PP Compression Fitting /
    );
    expect(defaultDescription(findRow("HDPE", "HDPE Pipe PE100"))).toMatch(/^HDPE Pipe PE100 /);
    expect(defaultDescription(findRow("PPH_FITTING", "PPH End Cap"))).toMatch(/^PPH End Cap /);
  });
});

describe("defaultDescription — never says a word twice", () => {
  // Five issued quote lines read "HDPE Electrofusion Electrofusion Saddle …":
  // the category prefix "HDPE Electrofusion" was glued onto product families
  // that already begin with "Electrofusion".
  it("HDPE Electrofusion Saddle and Reducer print the word once", () => {
    const saddle = prices.find(
      (p) => p.category === "HDPE_EF_FITTING" && /^Electrofusion Saddle/.test(p.productFamily)
    );
    const reducer = prices.find(
      (p) => p.category === "HDPE_EF_FITTING" && /^Electrofusion Reducer/.test(p.productFamily)
    );
    expect(saddle && defaultDescription(saddle)).toMatch(/^HDPE Electrofusion Saddle/);
    expect(reducer && defaultDescription(reducer)).toMatch(/^HDPE Electrofusion Reducer/);
  });

  it("GI flange and rubber gasket lines read as agreed", () => {
    const flange = prices.filter((p) => p.category === "GI_FLANGE");
    const gasket = prices.filter((p) => p.category === "RUBBER_GASKET");
    expect(flange).toHaveLength(30);
    expect(gasket).toHaveLength(8);
    const f = flange.find((p) => p.sizeMM === 32 && p.spec === "10")!;
    expect(defaultDescription(f).toUpperCase()).toBe("GI FLANGE 32MM THICKNESS 10 ZINC COATING");
    expect(f.listPricePerUnit).toBe(390);
    expect(flange.find((p) => p.sizeMM === 110 && p.spec === "12")!.listPricePerUnit).toBe(1620);
    expect(flange.filter((p) => p.sizeMM === 160).map((p) => p.spec)).toEqual(["9", "10"]);
    const g = gasket.find((p) => p.sizeMM === 50)!;
    expect(defaultDescription(g).toUpperCase()).toBe(
      "RUBBER GASKET 50MM OD 85MM ID 45MM THICKNESS 3MM"
    );
    expect(g.listPricePerUnit).toBe(180);
  });

  it("PPR Reducing Fitting sizes sort by the base pipe, then the outlet", () => {
    // compareSizesInOrder (resolve.ts) — the same sort every sizeInch
    // dropdown uses now (LineBuilder.tsx), not just this category.
    const socket = Array.from(
      new Set(
        // Green/Blue colour rows repeat every size — dedupe, since this
        // checks the size ordering, not the colour split.
        prices
          .filter((p) => p.category === "PPR_REDUCING" && p.productFamily === "Reducing Socket")
          .map((p) => p.sizeInch)
      )
    ).sort(compareSizesInOrder);
    // Ascending by the pipe size throughout — 25 before 32 before 40 ...
    // before 160 — and within one pipe size, ascending by outlet too (20
    // before 25 before 32), never left in whatever order the catalogue
    // happened to list a tie in. (160 x 110mm is the largest the price list
    // has; a 200 x 160mm used to be here but that column is empty on the sheet.)
    expect(socket.slice(0, 6)).toEqual(["25 x 20mm", "32 x 20mm", "32 x 25mm", "40 x 20mm", "40 x 25mm", "40 x 32mm"]);
    expect(socket[socket.length - 1]).toBe("160 x 110mm");
  });

  it("PPR Reducing Fitting never offers a combined size — each outlet is its own row", () => {
    // The source list prices "75 x 20/25/32mm" as one row/one price for three
    // different reducers; a rep could only ever pick the combined string, so
    // the customer never learned which of the three they'd actually get.
    const reducing = prices.filter((p) => p.category === "PPR_REDUCING");
    const combined = reducing.filter((p) => /\d+(?:\/\d+)+mm/.test(p.sizeInch));
    expect(combined).toEqual([]);

    // Green/Blue colour rows repeat every size — one colour is enough to
    // check each outlet got its own row, which is what this asserts.
    const socket75 = reducing.filter(
      (p) =>
        p.productFamily === "Reducing Socket" &&
        p.joint === "Green" &&
        ["75 x 20mm", "75 x 25mm", "75 x 32mm"].includes(p.sizeInch)
    );
    expect(socket75.map((p) => p.sizeInch).sort()).toEqual([
      "75 x 20mm",
      "75 x 25mm",
      "75 x 32mm",
    ]);
    expect(socket75.every((p) => p.listPricePerUnit === 280)).toBe(true);

    const tee90 = reducing.filter(
      (p) =>
        p.productFamily === "Reducing Tee" &&
        p.joint === "Green" &&
        ["90 x 40mm", "90 x 50mm", "90 x 63mm", "90 x 75mm"].includes(p.sizeInch)
    );
    expect(tee90.map((p) => p.sizeInch).sort()).toEqual([
      "90 x 40mm",
      "90 x 50mm",
      "90 x 63mm",
      "90 x 75mm",
    ]);
    expect(tee90.every((p) => p.listPricePerUnit === 1750)).toBe(true);
  });

  it("no catalogue row repeats any word, and none has stray spacing or empty brackets", () => {
    // Every row, not a sample — the duplicate above hid in 32 of 2,103 rows.
    // A word ≥2 letters appearing twice anywhere in one description is
    // flagged, not only side by side, so a repeat split by a size can't slip
    // through either.
    const problems: string[] = [];
    for (const row of prices) {
      const d = defaultDescription(row);
      if (/\s\s|\(\)|^\s|\s$/.test(d)) problems.push(`spacing: ${d}`);
      const seen = new Set<string>();
      const words = d.toLowerCase().replace(/[()]/g, "").split(" ");
      words.forEach((word, i) => {
        // A labelled measurement ("ID 32MM", "OD 66MM") can equal the size
        // — a 32MM gasket's ID is 32MM — without being a repeated word.
        const labelled = i > 0 && (words[i - 1] === "id" || words[i - 1] === "od");
        if (word.length >= 2 && seen.has(word) && !labelled) problems.push(`"${word}" twice: ${d}`);
        seen.add(word);
      });
    }
    expect(problems).toEqual([]);
  });
});

describe("withPrefix", () => {
  it("joins a prefix the family doesn't already start with", () => {
    expect(withPrefix("PPR", "Elbow 45")).toBe("PPR Elbow 45");
    expect(withPrefix("HDPE Electrofusion", "Coupler")).toBe("HDPE Electrofusion Coupler");
  });

  it("merges the words where prefix ends and family begins", () => {
    expect(withPrefix("HDPE Electrofusion", "Electrofusion Saddle")).toBe(
      "HDPE Electrofusion Saddle"
    );
    expect(withPrefix("HDPE Electrofusion", "electrofusion reducer")).toBe(
      "HDPE Electrofusion reducer"
    );
    expect(withPrefix("PPR", "PPR Elbow")).toBe("PPR Elbow");
    expect(withPrefix("HDPE Electrofusion", "HDPE Electrofusion Tee")).toBe(
      "HDPE Electrofusion Tee"
    );
  });

  it("leaves a family alone when there's no prefix", () => {
    expect(withPrefix(undefined, "Bend 90")).toBe("Bend 90");
    expect(withPrefix("", "Bend 90")).toBe("Bend 90");
  });

  it("only merges at the join, never a matching word elsewhere", () => {
    expect(withPrefix("PVC", "Reducer PVC to GI")).toBe("PVC Reducer PVC to GI");
  });
});
