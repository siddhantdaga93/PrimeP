// The customer list's record rules: how an entry is tidied before it's
// written, what blocks it, how a change is described, and what the rep is told
// when the database says no.
import { describe, it, expect } from "vitest";
import {
  EMPTY_CUSTOMER,
  bulkOutcome,
  canonicalTitle,
  changedFields,
  customerErrorMessage,
  customerFields,
  customerProblems,
  describeHistoryEntry,
  displayName,
  emailProblem,
  fromHistoryRow,
  fromRow,
  isBlankRecord,
  isMissingColumn,
  isMissingTable,
  mergeWrittenHere,
  normalizeCustomer,
  recordOf,
  sameNameAndCity,
  sameNameElsewhere,
  stripMsPrefix,
  toInsertRow,
  type CustomerRecord,
  type CustomerRow,
  type DirectoryCustomer,
} from "./customerRecord";

function rec(patch: Partial<CustomerRecord> = {}): CustomerRecord {
  return { ...EMPTY_CUSTOMER, name: "SHARMA TRADERS", city: "PUNE", ...patch };
}

let nextId = 0;
function dir(patch: Partial<DirectoryCustomer> = {}): DirectoryCustomer {
  nextId += 1;
  return {
    ...rec(),
    id: `id-${nextId}`,
    customerNo: nextId,
    createdBy: "VIKAS",
    createdAt: "2026-09-30T10:00:00+00:00",
    updatedBy: "",
    updatedAt: "2026-09-30T10:00:00+00:00",
    removedAt: null,
    removedBy: "",
    ...patch,
  };
}

describe("normalizeCustomer", () => {
  it("capitalises, collapses spaces and strips M/S", () => {
    const out = normalizeCustomer(
      rec({ name: " m/s  sharma   traders ", city: " pune ", state: "maharashtra", kindAttnName: "ravi  kumar" })
    );
    expect(out.name).toBe("SHARMA TRADERS");
    expect(out.city).toBe("PUNE");
    expect(out.state).toBe("MAHARASHTRA");
    expect(out.kindAttnName).toBe("RAVI KUMAR");
  });

  it("keeps an address's line breaks but drops blank lines", () => {
    expect(normalizeCustomer(rec({ address: "12, mg road\n\n  near  bus stand " })).address).toBe(
      "12, MG ROAD\nNEAR BUS STAND"
    );
  });

  it("cleans pincode, mobile and GST like the editor does", () => {
    const out = normalizeCustomer(rec({ pincode: "411 001", mobile: "+91 98765 43210", gst: "27abcde1234f1z5" }));
    expect(out.pincode).toBe("411001");
    expect(out.mobile).toBe("9876543210");
    expect(out.gst).toBe("27ABCDE1234F1Z5");
  });

  it("keeps the title in the editor's spelling", () => {
    expect(normalizeCustomer(rec({ kindAttnTitle: "MR." })).kindAttnTitle).toBe("Mr");
  });

  it("puts email in lower case with no spaces", () => {
    expect(normalizeCustomer(rec({ email: " Purchase@ABC.com " })).email).toBe("purchase@abc.com");
  });

  it("keeps notes as the rep wrote them — case and line breaks — only trimming the ends", () => {
    expect(normalizeCustomer(rec({ notes: "  Prefers Blue PPR.  \r\nAsk for Ravi.\n\n" })).notes).toBe(
      "Prefers Blue PPR.\nAsk for Ravi."
    );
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

describe("customerProblems", () => {
  it("requires nothing — a customer with only a mobile is fine", () => {
    expect(customerProblems(rec({ name: "", city: "", mobile: "9876543210" }), [])).toEqual({});
  });

  it("refuses a completely empty form, and nothing else when it does", () => {
    const p = customerProblems({ ...EMPTY_CUSTOMER }, []);
    expect(p.form).toMatch(/at least one detail/);
    expect(Object.keys(p)).toEqual(["form"]);
    // "M/S" on its own is still nothing once it's tidied.
    expect(customerProblems({ ...EMPTY_CUSTOMER, name: " m/s " }, []).form).toBeDefined();
  });

  it("flags half-written pincode, mobile, GST and email", () => {
    const p = customerProblems(rec({ pincode: "4110", mobile: "98765", gst: "27ABC", email: "ravi@" }), []);
    expect(p.pincode).toBe("Pincode must be 6 digits");
    expect(p.mobile).toBe("Mobile must be 10 digits");
    expect(p.gst).toBe("GST number must be 15 characters");
    expect(p.email).toBe("Email doesn't look right");
  });

  it("blocks the same name in the same city, punctuation and case aside", () => {
    const existing = [dir({ name: "A.B.C. TRADERS", city: "PUNE" })];
    expect(customerProblems(rec({ name: "abc traders", city: "Pune" }), existing).name).toBe(
      "Already in the list — A.B.C. TRADERS, PUNE."
    );
  });

  it("says so when the existing one has no city", () => {
    expect(customerProblems(rec({ city: "" }), [dir({ city: "" })]).name).toBe(
      "Already in the list — SHARMA TRADERS (no city)."
    );
  });

  it("allows the same name in another city", () => {
    expect(customerProblems(rec({ city: "AGRA" }), [dir({ city: "PUNE" })])).toEqual({});
  });

  it("doesn't clash with itself when editing", () => {
    const self = dir();
    expect(customerProblems(rec({ mobile: "9876543210" }), [self], self.id)).toEqual({});
  });

  it("points a removed duplicate at Restore instead of adding it again", () => {
    const existing = [dir({ removedAt: "2026-09-30T11:00:00+00:00", removedBy: "MUKESH" })];
    expect(customerProblems(rec(), existing).name).toMatch(/was removed earlier — restore it from Removed/);
  });

  it("prefers the live duplicate when there's a removed one too", () => {
    const existing = [dir({ removedAt: "2026-09-30T11:00:00+00:00" }), dir()];
    expect(customerProblems(rec(), existing).name).toMatch(/^Already in the list/);
  });

  it("never treats two nameless customers as the same", () => {
    const existing = [dir({ name: "", city: "PUNE", mobile: "9876543210" })];
    expect(customerProblems(rec({ name: "", mobile: "9123456789" }), existing)).toEqual({});
  });
});

describe("emailProblem / isBlankRecord", () => {
  it("accepts blank or plausible email, rejects the rest", () => {
    expect(emailProblem("")).toBeNull();
    expect(emailProblem("a@b.in")).toBeNull();
    expect(emailProblem("a@b")).not.toBeNull();
    expect(emailProblem("a b@c.in")).not.toBeNull();
  });

  it("counts only whitespace as blank", () => {
    expect(isBlankRecord({ ...EMPTY_CUSTOMER, address: " \n ", notes: "  " })).toBe(true);
    expect(isBlankRecord({ ...EMPTY_CUSTOMER, notes: "x" })).toBe(false);
  });
});

describe("sameNameAndCity / sameNameElsewhere", () => {
  const existing = [rec({ city: "PUNE" }), rec({ city: "AGRA" }), rec({ name: "OTHER", city: "AGRA" })];

  it("finds the entry in the same city", () => {
    expect(sameNameAndCity(existing, rec({ city: "agra" }))?.city).toBe("AGRA");
    expect(sameNameAndCity(existing, rec({ city: "DELHI" }))).toBeUndefined();
  });

  it("lists the same name in other cities", () => {
    expect(sameNameElsewhere(existing, rec({ city: "DELHI" })).map((c) => c.city)).toEqual(["PUNE", "AGRA"]);
    expect(sameNameElsewhere(existing, rec({ city: "PUNE" })).map((c) => c.city)).toEqual(["AGRA"]);
  });
});

describe("rows", () => {
  const row: CustomerRow = {
    id: "abc",
    customer_no: 42,
    name: "SHARMA TRADERS",
    kind_attn_title: "MR",
    kind_attn_name: "RAVI",
    address: "",
    city: "PUNE",
    state: "",
    pincode: "",
    mobile: "9876543210",
    gst: "",
    email: "ravi@sharma.in",
    notes: "Prefers Blue",
    created_by: "VIKAS",
    created_at: "2026-09-30T10:00:00+00:00",
    updated_by: "MUKESH",
    updated_at: "2026-10-02T10:45:00+00:00",
    removed_at: null,
    removed_by: "",
  };

  it("reads every column, tidying the title", () => {
    const c = fromRow(row);
    expect(c.customerNo).toBe(42);
    expect(c.kindAttnTitle).toBe("Mr");
    expect(c.email).toBe("ravi@sharma.in");
    expect(c.notes).toBe("Prefers Blue");
    expect(c.updatedBy).toBe("MUKESH");
    expect(c.removedAt).toBeNull();
  });

  it("treats nulls as blanks", () => {
    const nulls = Object.fromEntries(Object.keys(row).map((k) => [k, null])) as unknown as CustomerRow;
    const c = fromRow({ ...nulls, id: "x" });
    expect(c.name).toBe("");
    expect(c.email).toBe("");
    expect(c.createdBy).toBe("");
    expect(c.removedAt).toBeNull();
    expect(c.customerNo).toBeNull();
  });

  it("a new row records who added it, but not as an edit", () => {
    const insert = toInsertRow(rec({ email: "a@b.in" }), " VIKAS ");
    expect(insert.created_by).toBe("VIKAS");
    expect(insert.email).toBe("a@b.in");
    expect("updated_by" in insert).toBe(false);
  });

  it("customerFields keeps only the Customer card's fields — email and notes never reach a quote", () => {
    const fields = customerFields(fromRow(row));
    expect(Object.keys(fields).sort()).toEqual(
      ["address", "city", "gst", "kindAttnName", "kindAttnTitle", "mobile", "name", "pincode", "state"]
    );
  });

  it("recordOf keeps the record, email and notes included, and drops the rest", () => {
    const r = recordOf(fromRow(row));
    expect(r.notes).toBe("Prefers Blue");
    expect("id" in r).toBe(false);
    expect("createdBy" in r).toBe(false);
  });
});

describe("displayName", () => {
  it("falls back when there's no name", () => {
    expect(displayName(rec())).toBe("SHARMA TRADERS");
    expect(displayName(rec({ name: "  " }))).toBe("(no name)");
  });
});

describe("changedFields", () => {
  it("finds nothing when only spacing or case differs", () => {
    expect(changedFields(rec(), rec({ name: " sharma  traders ", city: "pune" }))).toEqual([]);
  });

  it("lists each changed field in the form's order, before and after", () => {
    const out = changedFields(rec({ mobile: "" }), rec({ mobile: "9876543210", gst: "27ABCDE1234F1Z5", city: "AGRA" }));
    expect(out.map((c) => c.label)).toEqual(["City", "Mobile", "GST"]);
    expect(out[1]).toEqual({ key: "mobile", label: "Mobile", from: "", to: "9876543210" });
  });

  it("shows Kind Attn as one line, title and name together", () => {
    const out = changedFields(rec({ kindAttnTitle: "Mr", kindAttnName: "RAVI" }), rec({ kindAttnTitle: "Ms", kindAttnName: "RAVI" }));
    expect(out).toEqual([{ key: "kindAttn", label: "Kind Attn", from: "MR RAVI", to: "MS RAVI" }]);
  });
});

describe("describeHistoryEntry", () => {
  const entry = (action: string, changes: Record<string, { from: string | null; to: string | null }> = {}) =>
    fromHistoryRow({ id: 1, action, changed_by: "MUKESH", changed_at: "2026-10-02T10:45:00+00:00", changes });

  it("says what happened for add, remove and restore", () => {
    expect(describeHistoryEntry(entry("added"))).toBe("Added the customer");
    expect(describeHistoryEntry(entry("removed"))).toBe("Removed the customer");
    expect(describeHistoryEntry(entry("restored"))).toBe("Restored the customer");
  });

  it("lists an edit's fields in the form's order, blanks spelled out", () => {
    const text = describeHistoryEntry(
      entry("edited", { mobile: { from: "9876543210", to: "9123456789" }, gst: { from: "", to: "27ABCDE1234F1Z5" } })
    );
    expect(text).toBe("Mobile: 9876543210 → 9123456789; GST: (blank) → 27ABCDE1234F1Z5");
  });

  it("shortens a long value", () => {
    const long = "Prefers Blue PPR and always asks for a fresh quote before every single order";
    const text = describeHistoryEntry(entry("edited", { notes: { from: null, to: long } }));
    expect(text.startsWith("Notes: (blank) → Prefers Blue PPR")).toBe(true);
    expect(text.endsWith("…")).toBe(true);
    expect(text.length).toBeLessThan(long.length + 20);
  });
});

describe("customerErrorMessage", () => {
  it("explains a duplicate", () => {
    expect(customerErrorMessage({ code: "23505", message: "duplicate key" }, rec(), "add")).toBe(
      "A customer named SHARMA TRADERS in PUNE is already in the list. Nothing was saved."
    );
    expect(customerErrorMessage({ code: "23505" }, rec({ city: "" }), "restore")).toBe(
      "A customer named SHARMA TRADERS with no city is already in the list. Nothing was saved."
    );
  });

  it("explains a database that hasn't been updated for this screen yet", () => {
    const table = { code: "PGRST205", message: "Could not find the table 'public.customers' in the schema cache" };
    const column = { code: "PGRST204", message: "Could not find the 'email' column of 'customers' in the schema cache" };
    expect(isMissingTable(table)).toBe(true);
    expect(isMissingTable({ code: "42P01" })).toBe(true);
    expect(isMissingColumn(column)).toBe(true);
    expect(customerErrorMessage(table, rec(), "add")).toMatch(/needs an update/);
    expect(customerErrorMessage(column, rec(), "save")).toMatch(/needs an update/);
  });

  it("explains a lost connection", () => {
    expect(customerErrorMessage({ message: "TypeError: Failed to fetch" }, rec(), "save")).toMatch(
      /Couldn't reach the database/
    );
  });

  it("always says nothing was saved, naming what was being done", () => {
    expect(customerErrorMessage({ message: "boom" }, rec(), "remove")).toBe(
      "Couldn't remove the customer, nothing was saved: boom"
    );
    expect(customerErrorMessage(null, rec(), "add")).toMatch(/nothing was saved/);
  });
});

describe("mergeWrittenHere", () => {
  it("keeps this tab's newer copy over an older reload, and adds what the reload missed", () => {
    const a = dir({ id: "a", updatedAt: "2026-10-01T10:00:00+00:00", mobile: "" });
    const aMine = { ...a, mobile: "9876543210", updatedAt: "2026-10-01T10:05:00+00:00" };
    const bMine = dir({ id: "b" });
    const out = mergeWrittenHere([a], new Map([["a", aMine], ["b", bMine]]));
    expect(out.map((c) => c.id)).toEqual(["a", "b"]);
    expect(out[0].mobile).toBe("9876543210");
  });

  it("takes the reload when it's newer — someone else changed it since", () => {
    const mine = dir({ id: "a", updatedAt: "2026-10-01T10:00:00+00:00", city: "PUNE" });
    const theirs = { ...mine, city: "AGRA", updatedAt: "2026-10-01T11:00:00+00:00" };
    expect(mergeWrittenHere([theirs], new Map([["a", mine]]))[0].city).toBe("AGRA");
  });
});

describe("bulkOutcome", () => {
  it("names a single customer, and says how to undo a removal", () => {
    expect(bulkOutcome("remove", ["ABC"], [])).toEqual({
      notice: "✓ ABC removed. It can be restored from Removed for 6 months.",
      error: "",
    });
    expect(bulkOutcome("restore", ["ABC"], []).notice).toMatch(/^✓ ABC restored/);
  });

  it("counts several", () => {
    expect(bulkOutcome("remove", ["A", "B", "C"], []).notice).toBe(
      "✓ 3 customers removed. They can be restored from Removed for 6 months."
    );
    expect(bulkOutcome("restore", ["A", "B"], []).notice).toBe("✓ 2 customers restored.");
  });

  it("says which ones failed, and why, alongside what was done", () => {
    expect(bulkOutcome("remove", ["A", "B"], [{ name: "C", message: "Couldn't reach the database." }])).toEqual({
      notice: "",
      error: "2 removed, but C couldn't be removed: Couldn't reach the database.",
    });
    expect(
      bulkOutcome("restore", [], [
        { name: "A", message: "already in the list" },
        { name: "B", message: "other" },
      ]).error
    ).toBe("2 customers (A, B) couldn't be restored: already in the list");
  });
});

describe("title capitals in the change history", () => {
  it("shows a Kind Attn title change as MR / MS", () => {
    const e = fromHistoryRow({
      id: 2, action: "edited", changed_by: "RIYA", changed_at: "2026-10-03T10:45:00+00:00",
      changes: { kind_attn_title: { from: "Mr", to: "Ms" } },
    });
    expect(describeHistoryEntry(e)).toBe("Kind Attn title: MR → MS");
  });
});
