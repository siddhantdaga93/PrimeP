// Customer Name suggestions. What matters: the threshold, that ranking puts the
// name a rep is most likely typing first, that M/S and punctuation never get in
// the way, and that the bold highlight lands on the right letters.
import { describe, it, expect } from "vitest";
import type { SavedCustomer } from "./customerHistory";
import {
  MAX_SUGGESTIONS,
  compactName,
  customerCandidates,
  indexCustomers,
  isSearchable,
  searchCustomers,
} from "./customerSearch";

type C = { name: string; city?: string };
const idx = (names: (string | C)[]) =>
  indexCustomers(
    names.map((n) => (typeof n === "string" ? { name: n } : n)),
    (c) => c
  );
const names = (index: ReturnType<typeof idx>, q: string) =>
  searchCustomers(index, q).matches.map((m) => m.item.name);

function saved(patch: Partial<SavedCustomer>): SavedCustomer {
  return {
    name: "",
    kindAttnTitle: "",
    kindAttnName: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    mobile: "",
    gst: "",
    ...patch,
  };
}

describe("threshold", () => {
  const index = idx(["SHARMA TRADERS"]);

  it("suggests nothing for one character", () => {
    expect(isSearchable("s")).toBe(false);
    expect(names(index, "s")).toEqual([]);
  });

  it("starts at two characters", () => {
    expect(isSearchable("sh")).toBe(true);
    expect(names(index, "sh")).toEqual(["SHARMA TRADERS"]);
  });

  it("counts letters, not punctuation, spaces or an M/S", () => {
    expect(isSearchable("s.")).toBe(false);
    expect(isSearchable("  s ")).toBe(false);
    expect(isSearchable("M/S")).toBe(false);
    expect(isSearchable("M/S s")).toBe(false);
    expect(isSearchable("M/S sh")).toBe(true);
  });
});

describe("matching", () => {
  it("ignores case", () => {
    expect(names(idx(["Sharma Traders"]), "SHAR")).toEqual(["Sharma Traders"]);
    expect(names(idx(["SHARMA TRADERS"]), "shar")).toEqual(["SHARMA TRADERS"]);
  });

  it("matches anywhere in the name", () => {
    expect(names(idx(["SHARMA TRADERS"]), "arma")).toEqual(["SHARMA TRADERS"]);
  });

  it("ignores an M/S on either side", () => {
    expect(names(idx(["M/S SHARMA TRADERS"]), "sharma")).toEqual(["M/S SHARMA TRADERS"]);
    expect(names(idx(["SHARMA TRADERS"]), "M/S sharma")).toEqual(["SHARMA TRADERS"]);
    expect(names(idx(["M/s. SHARMA TRADERS"]), "m/s. shar")).toEqual(["M/s. SHARMA TRADERS"]);
    expect(names(idx(["MESSRS SHARMA TRADERS"]), "shar")).toEqual(["MESSRS SHARMA TRADERS"]);
  });

  it("does not treat a name that merely starts with MS as an M/S", () => {
    expect(names(idx(["MS PIPES"]), "ms")).toEqual(["MS PIPES"]);
  });

  it("ignores punctuation and spacing differences", () => {
    const index = idx(["A.B.C. TRADERS", "A B C PIPES", "SRI-RAM AGENCIES"]);
    expect(names(index, "abc")).toEqual(["A B C PIPES", "A.B.C. TRADERS"]);
    expect(names(index, "a.b.c")).toEqual(["A B C PIPES", "A.B.C. TRADERS"]);
    expect(names(index, "sriram")).toEqual(["SRI-RAM AGENCIES"]);
    expect(names(index, "sri ram")).toEqual(["SRI-RAM AGENCIES"]);
  });

  it("finds a name from the start of each typed word", () => {
    expect(names(idx(["SHARMA PIPE TRADERS"]), "sha tra")).toEqual(["SHARMA PIPE TRADERS"]);
    expect(names(idx(["SHARMA PIPE TRADERS"]), "tra sha")).toEqual(["SHARMA PIPE TRADERS"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(names(idx(["SHARMA TRADERS"]), "xyz")).toEqual([]);
  });

  it("skips entries with no usable name", () => {
    expect(names(idx(["", "M/S", "..."]), "ms")).toEqual([]);
  });
});

describe("ranking", () => {
  it("puts names starting with the text first, then word starts, then the rest", () => {
    const index = idx(["KRISHNA PIPES", "RAM PIPES", "SHRIRAM TRADERS", "BALRAM & SONS", "SRI RAM AGENCIES"]);
    expect(names(index, "ram")).toEqual([
      "RAM PIPES", // starts with it
      "SRI RAM AGENCIES", // a word starts with it
      "BALRAM & SONS", // anywhere — alphabetical
      "SHRIRAM TRADERS",
    ]);
  });

  it("puts every-word matches after single word-start matches", () => {
    const index = idx(["SHARMA PIPE TRADERS", "PIPE SHOP"]);
    expect(searchCustomers(index, "pipe sh").matches.map((m) => [m.item.name, m.tier])).toEqual([
      ["PIPE SHOP", 0],
      ["SHARMA PIPE TRADERS", 2],
    ]);
  });

  it("puts an exact name first within its tier", () => {
    const index = idx(["ABC TRADERS PVT LTD", "ABC TRADERS", "ABC TRADERS AND CO"]);
    expect(names(index, "abc traders")[0]).toBe("ABC TRADERS");
  });

  it("sorts numbers in names the way a person would", () => {
    expect(names(idx(["SHOP 10", "SHOP 2", "SHOP 1"]), "shop")).toEqual(["SHOP 1", "SHOP 2", "SHOP 10"]);
  });

  it("keeps the same firm in different cities together, by city", () => {
    const index = idx([
      { name: "SHARMA TRADERS", city: "PUNE" },
      { name: "SHARMA ENTERPRISES", city: "AGRA" },
      { name: "SHARMA TRADERS", city: "AGRA" },
    ]);
    expect(searchCustomers(index, "sharma").matches.map((m) => `${m.item.name}/${m.item.city}`)).toEqual([
      "SHARMA ENTERPRISES/AGRA",
      "SHARMA TRADERS/AGRA",
      "SHARMA TRADERS/PUNE",
    ]);
  });

  it(`caps the list at ${MAX_SUGGESTIONS} and reports the full count`, () => {
    const many = Array.from({ length: 20 }, (_, i) => `SHAH ${String(i).padStart(2, "0")}`);
    const result = searchCustomers(idx(many), "shah");
    expect(result.matches).toHaveLength(MAX_SUGGESTIONS);
    expect(result.total).toBe(20);
  });
});

describe("highlight ranges", () => {
  const range = (name: string, q: string) => {
    const m = searchCustomers(idx([name]), q).matches[0];
    return m.ranges.map(([a, b]) => name.slice(a, b));
  };

  it("covers the typed text at the start", () => {
    expect(range("SHARMA TRADERS", "shar")).toEqual(["SHAR"]);
  });

  it("covers a later word", () => {
    expect(range("SHARMA TRADERS", "trad")).toEqual(["TRAD"]);
  });

  it("spans the punctuation inside a match", () => {
    expect(range("A.B.C. TRADERS", "abc")).toEqual(["A.B.C"]);
  });

  it("skips a leading M/S", () => {
    expect(range("M/S SHARMA TRADERS", "shar")).toEqual(["SHAR"]);
  });

  it("marks each word of a multi-word match", () => {
    expect(range("SHARMA PIPE TRADERS", "sha tra")).toEqual(["SHA", "TRA"]);
  });

  it("covers a match in the middle", () => {
    expect(range("SHARMA TRADERS", "arma")).toEqual(["ARMA"]);
  });
});

describe("compactName", () => {
  it("drops M/S, punctuation, spaces and case", () => {
    expect(compactName(" m/s  A.B.C.  Traders ")).toBe("ABCTRADERS");
  });
});

describe("customerCandidates", () => {
  it("lists the directory first, then past-quote customers it doesn't have", () => {
    const out = customerCandidates(
      [{ ...saved({ name: "SHARMA TRADERS", city: "PUNE" }), id: "1" }],
      [saved({ name: "GUPTA PIPES", city: "AGRA" })]
    );
    expect(out.map((c) => [c.customer.name, c.source])).toEqual([
      ["SHARMA TRADERS", "directory"],
      ["GUPTA PIPES", "history"],
    ]);
  });

  it("drops a past-quote customer the directory already has in the same city", () => {
    const out = customerCandidates(
      [{ ...saved({ name: "SHARMA TRADERS", city: "PUNE" }), id: "1" }],
      [saved({ name: "Sharma Traders", city: "Pune" })]
    );
    expect(out).toHaveLength(1);
    expect(out[0].source).toBe("directory");
  });

  it("keeps a past-quote customer of the same name in another city", () => {
    const out = customerCandidates(
      [{ ...saved({ name: "SHARMA TRADERS", city: "PUNE" }), id: "1" }],
      [saved({ name: "SHARMA TRADERS", city: "AGRA" })]
    );
    expect(out.map((c) => c.customer.city)).toEqual(["PUNE", "AGRA"]);
  });

  it("drops a city-less past-quote customer whose name the directory has", () => {
    const out = customerCandidates(
      [{ ...saved({ name: "SHARMA TRADERS", city: "PUNE" }), id: "1" }],
      [saved({ name: "SHARMA TRADERS" })]
    );
    expect(out).toHaveLength(1);
  });

  it("is just past quotes when the directory is empty or unavailable", () => {
    const history = [saved({ name: "A" }), saved({ name: "B" })];
    expect(customerCandidates([], history).map((c) => c.source)).toEqual(["history", "history"]);
  });

  it("gives every candidate a unique key", () => {
    const out = customerCandidates(
      [
        { ...saved({ name: "X", city: "P" }), id: "1" },
        { ...saved({ name: "X", city: "Q" }), id: "2" },
      ],
      [saved({ name: "Y" }), saved({ name: "Z" })]
    );
    expect(new Set(out.map((c) => c.key)).size).toBe(out.length);
  });
});
