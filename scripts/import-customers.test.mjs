// The customer import: finding columns in a spreadsheet whose layout isn't
// known yet, tidying each row the way the app would, and writing SQL that is
// safe to apply more than once.
import { describe, it, expect } from "vitest";
import Papa from "papaparse";
import {
  mapColumns,
  findHeaderRow,
  rowsToCustomers,
  splitKindAttn,
  toSql,
} from "./import-customers.mjs";

const csv = (text) => Papa.parse(text).data;

describe("mapColumns", () => {
  it("recognises the usual headings, whatever their spelling", () => {
    expect(
      mapColumns(["Customer Name", "Kind Attn.", "Address", "City", "State", "PIN Code", "Mobile No.", "GSTIN"])
    ).toEqual(["name", "kindAttnName", "address", "city", "state", "pincode", "mobile", "gst"]);
    expect(mapColumns(["Party Name", "Pin", "Phone", "GST No"])).toEqual(["name", "pincode", "mobile", "gst"]);
  });

  it("ignores unknown columns and repeats", () => {
    expect(mapColumns(["Name", "Balance", "Phone", "Phone"])).toEqual(["name", null, "mobile", null]);
  });
});

describe("findHeaderRow", () => {
  it("skips title rows above the headings", () => {
    expect(findHeaderRow([["CUSTOMER LIST 2026"], [""], ["S.No", "Customer Name", "City"]])).toBe(2);
  });

  it("gives up when there's no name column", () => {
    expect(findHeaderRow([["City", "State"]])).toBe(-1);
    expect(() => rowsToCustomers([["City", "State"]])).toThrow(/customer name column/);
  });
});

describe("splitKindAttn", () => {
  it("splits a title off the name", () => {
    expect(splitKindAttn("", "Mr. Ravi Kumar")).toEqual({ title: "Mr", name: "RAVI KUMAR" });
    expect(splitKindAttn("", "mrs sunita")).toEqual({ title: "Mrs", name: "SUNITA" });
  });

  it("prefers a separate title column", () => {
    expect(splitKindAttn("Ms.", "Priya")).toEqual({ title: "Ms", name: "PRIYA" });
  });

  it("leaves a name without a title alone", () => {
    expect(splitKindAttn("", "Mrinal Sen")).toEqual({ title: "", name: "MRINAL SEN" });
  });
});

describe("rowsToCustomers", () => {
  const sheet = csv(
    [
      "Customer List",
      "Name,Contact Person,Address 1,Address 2,City,State,Pincode,Phone,GSTIN,Balance",
      'm/s sharma  traders,Mr. Ravi,"12, mg road",near bus stand,pune,maharashtra,411 001,+91 98765 43210,27abcde1234f1z5,500',
      ",,,,,,,,,",
      "No Name Co?,,,,,,,,,",
      ",someone,,,,,,,,",
      "Gupta Pipes,,,,Agra,UP,2820,12345,BADGST,",
      "SHARMA TRADERS,,,,PUNE,,,,,",
      "Sharma Traders,,,,Agra,,,,,",
    ].join("\n")
  );
  const out = rowsToCustomers(sheet);

  it("tidies a full row like the app does", () => {
    expect(out.customers[0]).toEqual({
      name: "SHARMA TRADERS",
      kindAttnTitle: "Mr",
      kindAttnName: "RAVI",
      address: "12, MG ROAD, NEAR BUS STAND",
      city: "PUNE",
      state: "MAHARASHTRA",
      pincode: "411001",
      mobile: "9876543210",
      gst: "27ABCDE1234F1Z5",
    });
  });

  it("skips blank rows silently and counts rows with no name", () => {
    expect(out.skipped).toBe(1);
  });

  it("keeps invalid contact details as they are, with a warning naming the row", () => {
    const gupta = out.customers.find((c) => c.name === "GUPTA PIPES");
    expect(gupta.pincode).toBe("2820");
    expect(gupta.mobile).toBe("12345");
    expect(gupta.gst).toBe("BADGST");
    expect(out.warnings).toHaveLength(3);
    expect(out.warnings[0]).toMatch(/^Row 7 \(GUPTA PIPES\): pincode/);
  });

  it("writes a repeated name+city once, and keeps the same name in another city", () => {
    expect(out.duplicates).toEqual([{ line: 8, name: "SHARMA TRADERS", city: "PUNE", firstLine: 3 }]);
    expect(out.customers.filter((c) => c.name === "SHARMA TRADERS").map((c) => c.city)).toEqual(["PUNE", "AGRA"]);
  });

  it("lists the columns it didn't use", () => {
    expect(out.ignored).toEqual(["Balance"]);
  });
});

describe("toSql", () => {
  const c = {
    name: "D'SOUZA & SONS",
    kindAttnTitle: "",
    kindAttnName: "",
    address: "",
    city: "GOA",
    state: "",
    pincode: "",
    mobile: "",
    gst: "",
  };

  it("escapes quotes, marks rows as imported, and never overwrites", () => {
    const sql = toSql([c]);
    expect(sql).toContain("'D''SOUZA & SONS'");
    expect(sql).toContain("'IMPORT'");
    expect(sql).toMatch(/on conflict do nothing;/);
    expect(sql).toMatch(/^begin;$/m);
    expect(sql).toMatch(/^commit;$/m);
  });

  it("batches large files", () => {
    const sql = toSql(Array.from({ length: 5 }, () => c), { batchSize: 2 });
    expect(sql.match(/insert into public\.customers/g)).toHaveLength(3);
  });
});
