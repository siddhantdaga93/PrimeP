// The customer directory's record rules: who may add, how an entry is tidied
// before it's written, what blocks it, and what the rep is told when the
// database says no.
import { describe, it, expect } from "vitest";
import type { SavedCustomer } from "./customerHistory";
import {
  CUSTOMER_EDITORS,
  addCustomerErrorMessage,
  canAddCustomers,
  canonicalTitle,
  customerFields,
  fromRow,
  isMissingTable,
  newCustomerProblems,
  normalizeNewCustomer,
  sameNameAndCity,
  sameNameElsewhere,
  stripMsPrefix,
  toRow,
} from "./customerRecord";

function saved(patch: Partial<SavedCustomer> = {}): SavedCustomer {
  return {
    name: "SHARMA TRADERS",
    kindAttnTitle: "",
    kindAttnName: "",
    address: "",
    city: "PUNE",
    state: "",
    pincode: "",
    mobile: "",
    gst: "",
    ...patch,
  };
}

describe("canAddCustomers", () => {
  it("allows VIKAS and MUKESH", () => {
    expect(CUSTOMER_EDITORS).toEqual(["VIKAS", "MUKESH"]);
    expect(canAddCustomers("VIKAS")).toBe(true);
    expect(canAddCustomers("MUKESH")).toBe(true);
  });

  it("ignores case and stray spaces", () => {
    expect(canAddCustomers(" vikas ")).toBe(true);
  });

  it("refuses everyone else, and no rep at all", () => {
    expect(canAddCustomers("RIYA")).toBe(false);
    expect(canAddCustomers("")).toBe(false);
    expect(canAddCustomers("VIKASH")).toBe(false);
  });
});

describe("normalizeNewCustomer", () => {
  it("capitalises, collapses spaces and strips M/S", () => {
    const out = normalizeNewCustomer(
      saved({ name: " m/s  sharma   traders ", city: " pune ", state: "maharashtra", kindAttnName: "ravi  kumar" })
    );
    expect(out.name).toBe("SHARMA TRADERS");
    expect(out.city).toBe("PUNE");
    expect(out.state).toBe("MAHARASHTRA");
    expect(out.kindAttnName).toBe("RAVI KUMAR");
  });

  it("keeps an address's line breaks but drops blank lines", () => {
    expect(normalizeNewCustomer(saved({ address: "12, mg road\n\n  near  bus stand " })).address).toBe(
      "12, MG ROAD\nNEAR BUS STAND"
    );
  });

  it("cleans pincode, mobile and GST like the editor does", () => {
    const out = normalizeNewCustomer(saved({ pincode: "411 001", mobile: "+91 98765 43210", gst: "27abcde1234f1z5" }));
    expect(out.pincode).toBe("411001");
    expect(out.mobile).toBe("9876543210");
    expect(out.gst).toBe("27ABCDE1234F1Z5");
  });

  it("keeps the title in the editor's spelling", () => {
    expect(normalizeNewCustomer(saved({ kindAttnTitle: "MR." })).kindAttnTitle).toBe("Mr");
  });
});

describe("canonicalTitle", () => {
  it("maps any spelling of Mr/Mrs/Ms to the select's value", () => {
    expect(canonicalTitle("mr")).toBe("Mr");
    expect(canonicalTitle("MRS.")).toBe("Mrs");
    expect(canonicalTitle(" Ms ")).toBe("Ms");
  });

  it("drops what the select can't show", () => {
    expect(canonicalTitle("Shri")).toBe("");
    expect(canonicalTitle("")).toBe("");
  });
});

describe("stripMsPrefix", () => {
  it("removes M/S in its usual spellings, and nothing else", () => {
    expect(stripMsPrefix("M/S ABC")).toBe("ABC");
    expect(stripMsPrefix("m/s. ABC")).toBe("ABC");
    expect(stripMsPrefix("M / S ABC")).toBe("ABC");
    expect(stripMsPrefix("MESSRS ABC")).toBe("ABC");
    expect(stripMsPrefix("MS PIPES")).toBe("MS PIPES");
  });
});

describe("newCustomerProblems", () => {
  it("requires a name", () => {
    expect(newCustomerProblems(saved({ name: "  " }), []).name).toBe("Customer name is required");
    expect(newCustomerProblems(saved({ name: "M/S" }), []).name).toBe("Customer name is required");
  });

  it("is happy with a name and nothing else", () => {
    expect(newCustomerProblems(saved({ city: "" }), [])).toEqual({});
  });

  it("flags half-written pincode, mobile and GST", () => {
    const p = newCustomerProblems(saved({ pincode: "4110", mobile: "98765", gst: "27ABC" }), []);
    expect(p.pincode).toBe("Pincode must be 6 digits");
    expect(p.mobile).toBe("Mobile must be 10 digits");
    expect(p.gst).toBe("GST number must be 15 characters");
  });

  it("blocks the same name in the same city, punctuation and case aside", () => {
    const existing = [saved({ name: "A.B.C. TRADERS", city: "PUNE" })];
    expect(newCustomerProblems(saved({ name: "abc traders", city: "Pune" }), existing).name).toBe(
      "Already in the database — A.B.C. TRADERS, PUNE. Pick it in Customer Name instead."
    );
  });

  it("says so when the existing one has no city", () => {
    const existing = [saved({ city: "" })];
    expect(newCustomerProblems(saved({ city: "" }), existing).name).toBe(
      "Already in the database — SHARMA TRADERS (no city). Pick it in Customer Name instead."
    );
  });

  it("allows the same name in another city", () => {
    expect(newCustomerProblems(saved({ city: "AGRA" }), [saved({ city: "PUNE" })])).toEqual({});
  });
});

describe("sameNameAndCity / sameNameElsewhere", () => {
  const existing = [saved({ city: "PUNE" }), saved({ city: "AGRA" }), saved({ name: "OTHER", city: "AGRA" })];

  it("finds the entry in the same city", () => {
    expect(sameNameAndCity(existing, saved({ city: "agra" }))?.city).toBe("AGRA");
    expect(sameNameAndCity(existing, saved({ city: "DELHI" }))).toBeUndefined();
  });

  it("lists the same name in other cities", () => {
    expect(sameNameElsewhere(existing, saved({ city: "DELHI" })).map((c) => c.city)).toEqual(["PUNE", "AGRA"]);
    expect(sameNameElsewhere(existing, saved({ city: "PUNE" })).map((c) => c.city)).toEqual(["AGRA"]);
  });
});

describe("rows", () => {
  it("round-trips through the database shape", () => {
    const c = saved({ kindAttnTitle: "Mr", kindAttnName: "RAVI", mobile: "9876543210" });
    const row = { id: "abc", ...toRow(c, " VIKAS ") };
    expect(row.created_by).toBe("VIKAS");
    expect(fromRow(row)).toEqual({ ...c, id: "abc", createdBy: "VIKAS" });
  });

  it("treats nulls as blanks", () => {
    const r = fromRow({
      id: "x",
      name: "A",
      kind_attn_title: null,
      kind_attn_name: null,
      address: null,
      city: null,
      state: null,
      pincode: null,
      mobile: null,
      gst: null,
      created_by: null,
    });
    expect(r.city).toBe("");
    expect(r.createdBy).toBe("");
  });

  it("customerFields keeps only the Customer card's fields", () => {
    const withExtras = { ...saved(), id: "1", createdBy: "VIKAS" };
    expect(Object.keys(customerFields(withExtras)).sort()).toEqual(Object.keys(saved()).sort());
  });
});

describe("addCustomerErrorMessage", () => {
  it("explains a duplicate", () => {
    expect(addCustomerErrorMessage({ code: "23505", message: "duplicate key" }, saved())).toBe(
      "A customer named SHARMA TRADERS in PUNE is already in the database."
    );
    expect(addCustomerErrorMessage({ code: "23505" }, saved({ city: "" }))).toBe(
      "A customer named SHARMA TRADERS with no city is already in the database."
    );
  });

  it("explains a missing table", () => {
    const err = { code: "PGRST205", message: "Could not find the table 'public.customers' in the schema cache" };
    expect(isMissingTable(err)).toBe(true);
    expect(isMissingTable({ code: "42P01" })).toBe(true);
    expect(addCustomerErrorMessage(err, saved())).toMatch(/hasn't been set up yet/);
  });

  it("explains a lost connection", () => {
    expect(addCustomerErrorMessage({ message: "TypeError: Failed to fetch" }, saved())).toMatch(
      /Couldn't reach the database/
    );
  });

  it("always says nothing was saved", () => {
    expect(addCustomerErrorMessage({ message: "boom" }, saved())).toMatch(/nothing was saved: boom/);
    expect(addCustomerErrorMessage(null, saved())).toMatch(/nothing was saved/);
  });
});
