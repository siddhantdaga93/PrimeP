// Per-company letterhead, tax IDs, bank details, footer, and default Terms —
// one company entity can issue a quote using the same catalogue/pricing engine.
// Prime Pipes & Fittings (PPF) is unchanged from the original build; the other two
// (RISHI, PTEL) are transcribed from "QUOTAITON - DRAFT.xlsx" (RISHI/PTEL tabs).
import {
  COMPANY,
  REG_OFF,
  UNIT1,
  UNIT2,
  GST_NO,
  PAN,
  MSME,
  BANK,
} from "./constants";
import type { Terms } from "../state/quoteReducer";

export type CompanyKey = "PPF" | "RISHI" | "PTEL";

export const COMPANY_OPTIONS: { key: CompanyKey; label: string }[] = [
  { key: "PPF", label: "Prime Pipes & Fittings" },
  { key: "RISHI", label: "Rishi Polymach" },
  { key: "PTEL", label: "Prime Tele-Extrusions" },
];

export type CompanyInfo = {
  key: CompanyKey;
  logoSrc: string;
  logoFallback: string; // short text shown if the logo image fails to load
  name: string; // header company name
  addressLines: string[]; // header address block, top to bottom
  titleLine: string; // "QUOTATION / PROFORMA INVOICE."
  gstNo: string;
  panNo: string;
  msmeNo: string;
  bank: { name: string; bank: string; branch: string; acc: string; ifsc: string };
  footerCompanyLine: string; // "For X Private Limited"
  footerNote?: string[]; // Rishi's tagline + ISO clause; nobody else has one
  /**
   * Which print layout this quote was issued with (see PRINT_LAYOUT). Only ever
   * present on a letterhead stored with a saved quote. A stored letterhead
   * without it was issued before layout 2 and must keep printing exactly as it
   * went out.
   */
  layout?: number;
};

/**
 * The printed quote's layout version. Bump it when the printed arrangement
 * changes, and gate the change on it in QuotationPrint: a quote already issued
 * is the record of what was sent, so it keeps its own layout forever.
 *   1 (no stamp): M/S label always shown; Kind Attn after the address block.
 *   2: M/S only with a company name; Kind Attn directly under the company.
 */
export const PRINT_LAYOUT = 2;

export const COMPANIES: Record<CompanyKey, CompanyInfo> = {
  PPF: {
    key: "PPF",
    logoSrc: "/prime_logo.png",
    logoFallback: "PRIME",
    name: COMPANY,
    addressLines: [...REG_OFF, UNIT1, UNIT2],
    titleLine: "QUOTATION / PROFORMA INVOICE.",
    gstNo: GST_NO,
    panNo: PAN,
    msmeNo: MSME,
    bank: { ...BANK },
    footerCompanyLine: "FOR PRIME PIPES & FITTINGS PRIVATE LIMITED",
    // Confirmed from an issued PPF quote (Minimines Cleantech Solutions 64) — this
    // tagline isn't Rishi-only, it's just wearing each company's own name.
    footerNote: ["PRIME PIPES - THE NAME THAT SPELLS QUALITY"],
  },
  RISHI: {
    key: "RISHI",
    logoSrc: "/rishi_logo.png",
    logoFallback: "RISHI",
    name: "RISHI POLYMACH PRIVATE LIMITED",
    addressLines: [
      "REG OFF : C-2, DAGA ICON, KUDREMUKH COLONY, KORMANGALA 2ND BLOCK, SAJAPURA ROAD, BANGALORE - 560034.",
      "FACTORY : PLOT NO. 39 & 40, HAROHALLI 1ST PHASE, INDUSTRIAL AREA, KANAKAPURA TQ, RAMANAGARA DIST-562112",
      "E-MAIL : info@rishipipes.com / sales@primepipes.com / info@primepipes.com  TEL - 080 25522365/66",
    ],
    // Standardized to match PPF/PTEL, which both end in a period — previously
    // the one place the three companies' letterhead text genuinely disagreed.
    titleLine: "QUOTATION / PROFORMA INVOICE.",
    gstNo: "29AAACR8789A1Z1",
    panNo: "AAACR8789A",
    msmeNo: "UDYAM- KR-03-0054211",
    bank: {
      name: "RISHI POLYMACH PRIVATE LIMITED",
      bank: "STATE BANK OF INDIA",
      branch: "BANGALORE CITY, BANGALORE",
      acc: "52075185341",
      ifsc: "SBIN0000814",
    },
    footerCompanyLine: "FOR RISHI POLYMACH PRIVATE LIMITED",
    footerNote: [
      "RISHI PIPES - THE NAME THAT SPELLS QUALITY",
      "ISO CLAUSE 8.2.2 OF ISO 9001:2015  DOC NO : F - CRP - 02 & ISSUE DATE: 01.01.2018",
    ],
  },
  PTEL: {
    key: "PTEL",
    // Reusing the Prime Pipes logo file per instruction — swap in a dedicated
    // PTEL logo file at /public/ptel_logo.png later if one becomes available.
    logoSrc: "/prime_logo.png",
    logoFallback: "PTEL",
    name: "PRIME TELE-EXTRUSIONS LIMITED",
    addressLines: [
      "REG OFF : C-2, DAGA ICON, 1ST FLOOR, KUDREMUKH COLONY, KORMANGALA 2ND BLOCK,",
      "SAJAPURA ROAD, BANGALORE - 560034. TEL - 080 25534026/2553402666  E-MAIL: info@primepipes.com",
      "FACTORY : #143C-1, BOMMASANDRA INDL.AREA, HOSUR ROAD, BANGALORE-560099.",
      "TEL: 080 41658995, www.primepipes.com",
    ],
    titleLine: "QUOTATION / PROFORMA INVOICE.",
    gstNo: "29AACCP0375N1Z0",
    panNo: "AACCP0375N",
    msmeNo: "UDYAM- KR-03-0048302",
    bank: {
      // Cleaned up a stray double-space/hyphen quirk in the source data
      // ("PRIME TELE- EXTRUSIONS  LIMITED") while touching this for caps anyway.
      name: "PRIME TELE-EXTRUSIONS LIMITED",
      bank: "STATE BANK OF INDIA",
      branch: "NCC BASAVANGUDI, BANGALORE",
      acc: "40887509860",
      ifsc: "SBIN0040014",
    },
    footerCompanyLine: "FOR PRIME TELE EXTRUSIONS LIMITED",
  },
};

// Company-specific Terms overrides, transcribed from each tab's actual sample
// values. Kept (exported) for reference even though applyCompanyTerms no
// longer applies them — see the note there.
export const TERMS_OVERRIDES: Record<Exclude<CompanyKey, "PPF">, Partial<Terms>> = {
  RISHI: {
    gst: "CGST 9%. SGST 9%. (TOTAL 18%). EXTRA",
    freightChoice: "EXTRA TO YOUR ACCOUNT",
    insurance: "EXTRA TO YOUR ACCOUNT",
    paymentChoice: "100% ADVANCE ALONG WITH ORDER",
    paymentCustom: "",
    delivery: "AS PER MUTUAL AGREEMENT",
    inspection: "EXTRA TO YOUR ACCOUNT",
    unload: "AT YOUR SCOPE",
    validity: "THIS OFFER IS VALID TILL NEXT RAW MATERIAL RATE CHANGE",
  },
  PTEL: {
    gst: "CGST 9%. SGST 9%. TOTAL 18%. EXTRA AS SHOWN",
    freightChoice: "EXTRA TO YOUR ACCOUNT",
    insurance: "EXTRA TO YOUR ACCOUNT",
    // PTEL's real wording doesn't match either shared 50%/100% preset exactly,
    // so it's stored as a custom payment string rather than forcing new presets
    // onto every other company's dropdown.
    paymentChoice: "{custom}",
    paymentCustom: "ADVANCE 50% & BALANCE BEFORE DISPATCH",
    delivery: "AS PER MUTUAL AGREEMENT",
    inspection: "EXTRA TO YOUR ACCOUNT",
    // PTEL's real sample quote omits an Unload row entirely; defaulting to PPF's
    // standard wording rather than leaving it blank. Validity has no sensible
    // company-neutral default (Rishi's is specific to raw-material pricing), so
    // it stays blank here — the print skips the row when blank.
    unload: "AT YOUR SCOPE",
    validity: "",
  },
};

/**
 * Every company's default Terms selection — every field, not just the
 * dropdowns — is just the base (Config-driven) baseline, the same one PPF
 * always used. Rishi/PTEL previously got their own transcribed overrides
 * here; per instruction, only the *default selection* changes now, back to
 * whatever the base already offers first (Freight: Included, Payment: the
 * 50% preset, ...) — nothing about the wording of any option changes, and a
 * rep can still hand-edit any field for a specific quote exactly as before.
 */
export function applyCompanyTerms(_company: CompanyKey, base: Terms): Terms {
  return base;
}
