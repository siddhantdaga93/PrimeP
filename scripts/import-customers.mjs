#!/usr/bin/env node
// Turns the owner's customer spreadsheet into a SQL file for the customer
// directory (public.customers). It never touches a database: it only writes a
// file, which someone reads over and then applies deliberately.
//
//   node scripts/import-customers.mjs customers.csv            → customers.sql
//   node scripts/import-customers.mjs customers.csv --out x.sql
//
// Excel files: open in Excel and "Save As → CSV (Comma delimited)" first.
//
// The spreadsheet's layout isn't known in advance, so columns are found by
// their heading, not their position, and many spellings are accepted (see
// COLUMN_ALIASES). A title row or two above the headings is fine — the first
// row that has a customer-name heading is taken as the header. Columns it
// doesn't recognise are listed in the summary and otherwise ignored.
//
// What happens to each row, matching what the app does when a rep adds one:
//  - text is put in capitals (the whole quotation prints that way) and runs of
//    spaces are collapsed; a leading "M/S" is dropped from the name, since the
//    printed quote adds its own;
//  - pincode, mobile and GST are cleaned the way the editor's boxes clean them
//    ("+91 98765 43210" → 9876543210); values that still aren't valid are kept
//    as they are and listed as warnings, so nothing is silently lost;
//  - a "Kind Attn" of "Mr. Ravi Kumar" is split into the title the editor's
//    select uses ("Mr") and the name;
//  - rows without a name are skipped; a name+city that appears twice in the
//    file is written once (the first).
//
// Every insert ends in `on conflict do nothing`, so re-running the file, or
// running it after reps have already added some of the same customers, adds
// only what's new and never overwrites anything.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import Papa from "papaparse";

/** Heading spellings accepted for each field, compared without case, spaces or punctuation. */
export const COLUMN_ALIASES = {
  name: [
    "name", "customername", "customer", "partyname", "party", "company", "companyname",
    "firm", "firmname", "clientname", "client", "buyer", "buyername", "accountname",
  ],
  kindAttnTitle: ["kindattntitle", "title", "salutation"],
  kindAttnName: [
    "kindattn", "kindattnname", "kindattention", "attn", "attention", "contactperson",
    "contactname", "person",
  ],
  address: ["address", "address1", "addressline1", "add1", "street", "billingaddress"],
  address2: ["address2", "addressline2", "add2", "area", "locality", "landmark"],
  address3: ["address3", "addressline3", "add3"],
  city: ["city", "town", "cityname", "place"],
  state: ["state", "statename"],
  pincode: ["pincode", "pin", "pinno", "pinnumber", "postalcode", "postcode", "zip", "zipcode"],
  mobile: [
    "mobile", "mobileno", "mobilenumber", "mob", "mobno", "phone", "phoneno", "phonenumber",
    "contactno", "contactnumber", "cell", "cellno", "whatsapp", "telephone", "tel",
  ],
  gst: ["gst", "gstin", "gstno", "gstnumber", "gstinno", "gstinnumber", "gstn"],
};

const headingKey = (h) => String(h ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Which field each column index holds, or null for columns we don't use. */
export function mapColumns(headings) {
  const byAlias = new Map();
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    for (const a of aliases) byAlias.set(a, field);
  }
  const used = new Set();
  return headings.map((h) => {
    const field = byAlias.get(headingKey(h));
    // The first column wins if a heading repeats ("Phone", "Phone").
    if (!field || used.has(field)) return null;
    used.add(field);
    return field;
  });
}

const tidy = (v) => String(v ?? "").replace(/\s+/g, " ").trim().toUpperCase();
const MS_PREFIX = /^\s*(M\s*\/\s*S\.?|MESSRS\.?)(\s+|$)/i;
const compact = (v) => String(v ?? "").replace(MS_PREFIX, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();

// The same cleaning as src/lib/fieldFormat.ts (cleanPincode/cleanMobile/cleanGst).
// Only applied when the result is valid — otherwise the original is kept and
// warned about, rather than, say, chopping an 11-digit landline to 10 digits.
export function cleanPincode(v) {
  const raw = String(v ?? "").trim();
  const d = raw.replace(/\D/g, "");
  return /^[1-9]\d{5}$/.test(d) ? { value: d } : { value: tidy(raw), bad: raw !== "" };
}

export function cleanMobile(v) {
  const raw = String(v ?? "").trim();
  let d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? { value: d } : { value: tidy(raw), bad: raw !== "" };
}

export function cleanGst(v) {
  const raw = String(v ?? "").trim();
  const g = raw.replace(/[^0-9a-z]/gi, "").toUpperCase();
  return /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)
    ? { value: g }
    : { value: tidy(raw), bad: raw !== "" };
}

/** "Mr. Ravi Kumar" → { title: "Mr", name: "RAVI KUMAR" }. */
export function splitKindAttn(title, name) {
  const canon = (t) => ({ MR: "Mr", MRS: "Mrs", MS: "Ms" })[tidy(t).replace(/\.$/, "")] ?? "";
  let t = canon(title);
  let n = String(name ?? "").trim();
  const m = /^(mrs|mr|ms)\.?\s+(.*)$/i.exec(n);
  if (m) {
    if (!t) t = canon(m[1]);
    n = m[2];
  }
  return { title: t, name: tidy(n) };
}

/** The first row, among the first ten, with a customer-name heading. */
export function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    if (mapColumns(rows[i]).includes("name")) return i;
  }
  return -1;
}

/**
 * Spreadsheet rows (arrays of cells, headings included) → customer records,
 * plus what the owner should know about: skipped rows, duplicates, warnings.
 */
export function rowsToCustomers(rows) {
  const headerAt = findHeaderRow(rows);
  if (headerAt < 0) {
    throw new Error(
      "Couldn't find a customer name column. The file needs a heading such as " +
        "'Name', 'Customer Name' or 'Party Name' in one of its first ten rows."
    );
  }
  const headings = rows[headerAt];
  const columns = mapColumns(headings);
  const ignored = headings.filter((h, i) => columns[i] === null && String(h ?? "").trim() !== "");

  const customers = [];
  const warnings = [];
  const duplicates = [];
  let skipped = 0;
  const seen = new Map();

  rows.slice(headerAt + 1).forEach((cells, i) => {
    const line = headerAt + i + 2; // spreadsheet row number, counting from 1
    const get = (field) => {
      const at = columns.indexOf(field);
      return at >= 0 ? String(cells[at] ?? "") : "";
    };
    if (cells.every((c) => String(c ?? "").trim() === "")) return;

    const name = tidy(get("name").replace(MS_PREFIX, ""));
    if (!compact(name)) {
      skipped++;
      return;
    }
    const attn = splitKindAttn(get("kindAttnTitle"), get("kindAttnName"));
    const pincode = cleanPincode(get("pincode"));
    const mobile = cleanMobile(get("mobile"));
    const gst = cleanGst(get("gst"));
    const customer = {
      name,
      kindAttnTitle: attn.title,
      kindAttnName: attn.name,
      address: [get("address"), get("address2"), get("address3")].map(tidy).filter(Boolean).join(", "),
      city: tidy(get("city")),
      state: tidy(get("state")),
      pincode: pincode.value,
      mobile: mobile.value,
      gst: gst.value,
    };

    const key = `${compact(customer.name)}|${compact(customer.city)}`;
    if (seen.has(key)) {
      duplicates.push({ line, name: customer.name, city: customer.city, firstLine: seen.get(key) });
      return;
    }
    seen.set(key, line);

    if (pincode.bad) warnings.push(`Row ${line} (${name}): pincode "${get("pincode").trim()}" isn't 6 digits — kept as is`);
    if (mobile.bad) warnings.push(`Row ${line} (${name}): mobile "${get("mobile").trim()}" isn't a 10-digit mobile — kept as is`);
    if (gst.bad) warnings.push(`Row ${line} (${name}): GST "${get("gst").trim()}" isn't a valid GSTIN — kept as is`);
    customers.push(customer);
  });

  return { customers, warnings, duplicates, skipped, ignored };
}

const sqlText = (v) => `'${String(v).replace(/'/g, "''")}'`;

/** A reviewable SQL file: one transaction, batched inserts, nothing overwritten. */
export function toSql(customers, { source = "", batchSize = 500 } = {}) {
  const cols =
    "name, kind_attn_title, kind_attn_name, address, city, state, pincode, mobile, gst, created_by";
  const out = [
    `-- Customer directory import${source ? ` from ${source}` : ""}: ${customers.length} customers.`,
    "-- Generated by scripts/import-customers.mjs. Read it over before applying.",
    "-- Safe to run more than once: an existing name+city is left untouched.",
    "begin;",
  ];
  for (let i = 0; i < customers.length; i += batchSize) {
    const batch = customers.slice(i, i + batchSize);
    out.push(`insert into public.customers (${cols}) values`);
    out.push(
      batch
        .map(
          (c) =>
            `  (${[c.name, c.kindAttnTitle, c.kindAttnName, c.address, c.city, c.state, c.pincode, c.mobile, c.gst, "IMPORT"]
              .map(sqlText)
              .join(", ")})`
        )
        .join(",\n")
    );
    out.push("on conflict do nothing;");
  }
  out.push("commit;", "");
  return out.join("\n");
}

function main(argv) {
  const args = argv.slice(2);
  const outFlag = args.indexOf("--out");
  const outArg = outFlag >= 0 ? args[outFlag + 1] : undefined;
  const input = args.find((a, i) => !a.startsWith("--") && (outFlag < 0 || i !== outFlag + 1));
  if (!input) {
    console.error("Usage: node scripts/import-customers.mjs <customers.csv> [--out <file.sql>]");
    process.exit(1);
  }
  const out = outArg ?? join(dirname(input), `${basename(input, extname(input))}.sql`);

  const text = readFileSync(input, "utf8").replace(/^﻿/, "");
  // Blank rows are kept (and skipped later) so the row numbers in warnings
  // match what the owner sees in the spreadsheet.
  const parsed = Papa.parse(text);
  const { customers, warnings, duplicates, skipped, ignored } = rowsToCustomers(parsed.data);

  writeFileSync(out, toSql(customers, { source: basename(input) }));

  console.log(`Read ${input}`);
  console.log(`  ${customers.length} customers written to ${out}`);
  if (skipped) console.log(`  ${skipped} rows skipped (no customer name)`);
  if (duplicates.length) {
    console.log(`  ${duplicates.length} repeated name+city rows left out (first one kept):`);
    for (const d of duplicates.slice(0, 20)) {
      console.log(`    row ${d.line}: ${d.name}${d.city ? `, ${d.city}` : ""} (same as row ${d.firstLine})`);
    }
  }
  if (ignored.length) console.log(`  Columns not used: ${ignored.join(", ")}`);
  if (warnings.length) {
    console.log(`  ${warnings.length} values to check:`);
    for (const w of warnings.slice(0, 50)) console.log(`    ${w}`);
    if (warnings.length > 50) console.log(`    …and ${warnings.length - 50} more`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv);
}
