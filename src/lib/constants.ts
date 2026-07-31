// Static company constants baked into the quote — spec §7.
// A/C number is intentionally a STRING (never a number) — spec §6 / §9.10.

export const COMPANY = "PRIME PIPES & FITTINGS PRIVATE LIMITED";

export const REG_OFF = [
  "REG OFF : C-2, DAGA ICON, 1ST FLOOR, KUDREMUKH COLONY, KORMANGALA 2ND BLOCK,",
  "SARJAPURA ROAD, BANGALORE - 560034. TEL - 080 25534026/27  E-MAIL: info@primepipes.com",
];

export const UNIT1 = "UNIT-1 : SURVEY NO. 5, SRINGARAPURAM, MANDUR POST, BANGALORE-560049.";
export const UNIT2 =
  "UNIT-2 : 263B, INTERNAL ROAD, HAROHALLI INDUSTRIAL AREA PHASE 2, RAMANAGARA, KARNATAKA - 562112";

export const GST_NO = "29AAHCP5527H1Z4";
export const PAN = "AAHCP5527H";
export const MSME = "UDYAM- KR-03-0057449";

export const BANK = {
  name: "PRIME PIPES & FITTINGS PRIVATE LIMITED",
  bank: "HDFC BANK LIMITED",
  branch: "4TH B BLOCK, KORAMANGALA, BANGALORE",
  acc: "50200029685246", // string on purpose — original Excel showed 5.02E+13
  ifsc: "HDFC0003780",
} as const;

// Tax rates — spec §3.
export const CGST_RATE = 0.09;
export const SGST_RATE = 0.09;

// Fallback config used if the Config tab/seed is missing keys — spec §4.1.
export const DEFAULT_CONFIG_FALLBACK = {
  termGst: "CGST 9%. SGST 9%. TOTAL 18%. EXTRA AS SHOWN",
  termInsurance: "EXTRA TO YOUR ACCOUNT",
  termDelivery: "AS PER MUTUALLY AGREED",
  termInspection: "EXTRA TO YOUR ACCOUNT",
  termUnload: "AT YOUR SCOPE",
} as const;
