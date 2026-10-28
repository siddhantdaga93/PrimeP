// Quote state + reducer — spec §5. No persistence here (only the price cache in sheet.ts).
import type { Config, LineInputs, LineItem, PriceRow, Section } from "../data/types";
import {
  clampDiscount,
  coerceQty,
  computeTotals,
  lineFigures,
  type Rounding,
  type Totals,
} from "../lib/pricing";
import { todayDDMMYYYY } from "../lib/format";
import { printedUnit } from "../lib/units";
import { tidyKindAttn } from "../lib/kindAttn";
import { dateProblem, gstProblem, mobileProblem, pincodeProblem } from "../lib/fieldFormat";
import { applyCompanyTerms, type CompanyInfo, type CompanyKey } from "../lib/companies";
import { getCategoryConfig } from "../data/categoryConfig";
import { DEFAULT_DOCUMENT_TYPE, parseDocumentType, type DocumentType } from "../lib/documentType";
import { discountGroupKey } from "../lib/discountGroups";
import { retargetNumber } from "../lib/quoteNumbering";

export type Customer = {
  name: string;
  kindAttnTitle: string; // "", "Mr", "Mrs", "Ms"
  kindAttnName: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  mobile: string;
  gst: string;
  date: string;
};

export type Terms = {
  freightChoice: string; // raw option from config, e.g. "Included" or "Extra to Your Account", or "{custom}"
  freightCustom: string; // free text when freightChoice === "{custom}"
  paymentChoice: string; // a preset option, or "{custom}"
  paymentCustom: string; // free text when paymentChoice === "{custom}"
  insurance: string;
  delivery: string;
  inspection: string;
  unload: string; // "" prints no Unload row (e.g. PTEL has none)
  gst: string;
  validity: string; // "" prints no Validity row (only Rishi has one)
};

export type Signatory = {
  choice: string; // a config name, or "{custom}", or "" (none)
  custom: string;
};

export type QuoteState = {
  customer: Customer;
  company: CompanyKey;
  quoteNumber: string;
  sections: Section[];
  lines: LineItem[];
  terms: Terms;
  signatory: Signatory;
  /**
   * Discount % set for a whole group from the "Discount by category" card.
   * Keyed by discountGroupKey() — a real category for a catalogue line, or
   * "CUSTOM:<WORD>" (see discountGroups.ts) for a custom/trading line, since
   * every one of those shares the one CUSTOM_SECTION_ID category and needs
   * its own bucket to mean anything. Setting one applies it to every current
   * line in the group, and new lines added to it start with it; a line's own
   * Disc % can still be changed afterwards, for that line alone. A key is
   * only present once set.
   */
  discountByCategory: Record<string, number>;
  /** Same as discountByCategory, for Markup % instead — see SET_CATEGORY_MARKUP.
   * A group has one or the other, never both, same rule as a single line. */
  markupByCategory: Record<string, number>;
  /**
   * A negotiated discount on the whole quote, applied after the per-category ones
   * (those track oil prices and are set by hand). Printed as its own line, e.g.
   * "AFTER 10% ADDITIONAL DISCOUNT" on the Minimines quote.
   */
  additionalDiscountPct: number;
  /** Free-text note printed below the item table, e.g. a delivery caveat or an
   * offer that's specific to this one quote. Blank prints nothing. */
  notes: string;
  /**
   * The totals block as shown and printed — stored, never re-derived on open.
   * Updated only when a line's amount or the additional discount changes.
   */
  totals: Totals;
  /**
   * The letterhead a saved quote was issued on (company name, addresses,
   * GST/PAN/MSME, bank), so a later change to those details can't alter it.
   * null = not issued yet, or deliberately refreshed (company switched,
   * Revise, Duplicate): the company's current letterhead applies, and is
   * what gets stored when the quote is generated.
   */
  letterhead: CompanyInfo | null;
  /**
   * Quotation or proforma invoice. null = issued before the choice existed:
   * it keeps printing as it was issued (see documentType.ts) for as long as it
   * is only being looked at. Starting to edit, revise or copy one makes it a
   * quotation explicitly (App.tsx), and a save files any leftover null as one.
   */
  docType: DocumentType | null;
  config: Config;
};

/** The persistable subset of a quote (everything except runtime config). */
export type PersistedQuote = Omit<QuoteState, "config">;

/** A quote state minus its runtime config — what gets saved, drafted or compared. */
export function persistedQuote(state: QuoteState): PersistedQuote {
  const { config, ...quote } = state;
  void config;
  return quote;
}

export const CUSTOM_SECTION_ID = "CUSTOM";
export const CUSTOM_TOKEN = "{custom}";

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

// --- Derivations ---------------------------------------------------------

// Categories where Joint is a genuine installation-type distinction (Ring vs
// Pasting) that should split into separate lettered sections. For every other
// category, Joint is either constant (e.g. Casing's "Threaded"/MDPE Saddle's
// "Mechanical") and shouldn't appear in the section header or line description
// at all — any per-item variant those categories need (e.g. MDPE Saddle's
// Plastic/Brass Thread) lives in Spec instead, which is always printed.
const JOINT_GROUPS_SECTIONS = new Set(["UGD_FOAM", "UGD_SOLID", "PVC_AGRI"]);

function effectiveJoint(row: PriceRow): string {
  return JOINT_GROUPS_SECTIONS.has(row.category) ? row.joint : "";
}

/** Stable section key for a price row: same category+standard+joint groups together. */
export function sectionKeyFor(row: PriceRow): string {
  return [row.category, row.standard, effectiveJoint(row)].join("|");
}

/**
 * A category's descriptionPrefix joined onto a product family, without saying
 * any word twice where the two meet: "HDPE Electrofusion" + "Electrofusion
 * Saddle" is "HDPE Electrofusion Saddle", not "HDPE Electrofusion
 * Electrofusion Saddle" — which is how five quote lines went out. Only the
 * words where the prefix ends and the family begins are merged; anything else
 * is printed exactly as written.
 */
export function withPrefix(prefix: string | undefined, family: string): string {
  if (!prefix) return family;
  const pre = prefix.split(/\s+/).filter(Boolean);
  const fam = family.split(/\s+/).filter(Boolean);
  const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  for (let k = Math.min(pre.length, fam.length); k > 0; k--) {
    const tail = pre.slice(pre.length - k);
    if (tail.every((w, i) => same(w, fam[i]))) {
      return [...pre, ...fam.slice(k)].join(" ");
    }
  }
  return `${prefix} ${family}`;
}

/**
 * Default printed description for a catalogue line, e.g. "110MM SN8 Ring".
 * Handles item-style rows (SizeMM=0, the real description lives in SizeInch).
 */
export function defaultDescription(row: PriceRow): string {
  // Always lead with the product name. A line used to show only its size/spec
  // (e.g. "40MM"), which only made sense read next to its section's header —
  // but a section holds every product in a category, so two different fittings
  // in the same section could print with nothing to tell them apart. An issued
  // quote (Minimines Cleantech Solutions 64) shows every line fully
  // self-contained regardless of its section, e.g. "PPR PIPE TRIPLE LAYER 32MM
  // PN16", "BLIND FLANGE 32MM" — this matches that.
  //
  // A category whose own productFamily is a bare part name ("Coupler", "Elbow
  // 45") gets that category's descriptionPrefix ahead of it — see
  // CategoryConfig.descriptionPrefix for why: without it, the exact same words
  // print for an HDPE electrofusion coupler and a PPR one.
  const prefix = getCategoryConfig(row.category)?.descriptionPrefix;
  const bits: string[] = [withPrefix(prefix, row.productFamily)];
  if (row.category === "DWC_DRAIN") {
    // Sold by inner diameter — "ID" makes that explicit on the line, same as
    // the picker already labels it. OD stays reference-only here; only
    // DWC_ELEC's conduit PO needs both dimensions on the line itself.
    if (row.sizeMM > 0) bits.push("ID", `${row.sizeMM}MM`);
  } else if (row.category === "DWC_ELEC") {
    if (row.sizeMM > 0) bits.push("ID", `${row.sizeMM}MM`);
    if (row.odMM) bits.push("OD", `${row.odMM}MM`);
  } else if (row.category === "HDPE_PLB") {
    // sizeMM/odMM were swapped at the data layer to make OD the pick (see
    // the migration and CategoryConfig.HDPE_PLB) — sizeMM is OD here, odMM
    // is ID. Both print, same reasoning as DWC_ELEC: a bare "50MM" gave no
    // way to tell whether that was the OD a customer asked for or the ID it
    // actually was.
    if (row.sizeMM > 0) bits.push("OD", `${row.sizeMM}MM`);
    if (row.odMM) bits.push("ID", `${row.odMM}MM`);
  } else if (row.category === "GI_FLANGE") {
    // "GI FLANGE 32MM THICKNESS 9 ZINC COATING" — the thickness as the price
    // list states it, and the coating every flange on it has.
    return [...bits, `${row.sizeMM}MM`, "Thickness", row.spec, "Zinc Coating"].join(" ");
  } else if (row.category === "RUBBER_GASKET") {
    // "RUBBER GASKET 50MM OD 85MM ID 45MM THICKNESS 3MM" — OD before ID.
    const parts = [...bits, `${row.sizeMM}MM`];
    if (row.odMM) parts.push("OD", `${row.odMM}MM`);
    if (row.spec) parts.push("ID", row.spec.toUpperCase());
    if (row.joint) parts.push("Thickness", row.joint.toUpperCase());
    return parts.join(" ");
  } else if (row.sizeMM > 0) {
    bits.push(`${row.sizeMM}MM`);
    if (row.sizeInch) bits.push(`(${row.sizeInch})`);
  } else if (row.sizeInch) {
    bits.push(row.sizeInch);
  }
  if (row.spec) bits.push(row.spec);
  // Colour only ever prints for the categories where it's a real pick (every
  // PPR category, plus HDPE_PLB — see categoryConfig.ts) — everywhere else
  // Joint is either blank or a fixed reference value (e.g. MDPE_SADDLE's
  // constant "BLUE") that's shown separately, never folded into the
  // description.
  if (
    row.joint &&
    (row.category === "PPR" ||
      row.category === "PPR_FITTING" ||
      row.category === "PPR_THREADED" ||
      row.category === "PPR_REDUCING" ||
      row.category === "PPR_SADDLE" ||
      row.category === "HDPE_PLB")
  ) {
    bits.push(row.joint);
  }
  // The standard reference (e.g. "IS 4985") always comes last. The column
  // existed since the initial schema but nothing ever read it until this —
  // deliberately excludes PPH, whose "DIN8077/ISO15494" value predates this
  // feature and hasn't been confirmed correct. Printing an unverified
  // standard on a customer-facing quote is worse than printing none; drop
  // this exclusion once PPH's real standard is confirmed.
  if (row.standard && row.category !== "PPH") bits.push(row.standard);
  return bits.join(" ");
}

// --- Initial state -------------------------------------------------------

const EMPTY_CONFIG: Config = {
  signatories: [],
  freightOptions: [],
  paymentOptions: [],
  termGst: "",
  termInsurance: "",
  termDelivery: "",
  termInspection: "",
  termUnload: "",
};

function termsFromConfig(config: Config): Terms {
  return {
    // Defaults the owner set (Sep 2026): freight extra to the customer's
    // account, 100% advance — each falling back to the first option if the
    // settings ever stop listing it. Saved quotes keep their own terms.
    freightChoice:
      config.freightOptions.find((f) => /extra/i.test(f)) ??
      config.freightOptions[0] ??
      "Included",
    freightCustom: "",
    paymentChoice:
      config.paymentOptions.find((p) => /100%/.test(p)) ??
      config.paymentOptions.find((p) => p !== CUSTOM_TOKEN) ??
      CUSTOM_TOKEN,
    paymentCustom: "",
    insurance: config.termInsurance,
    delivery: config.termDelivery,
    inspection: config.termInspection,
    unload: config.termUnload,
    gst: config.termGst,
    validity: "",
  };
}

export function makeInitialState(config: Config = EMPTY_CONFIG): QuoteState {
  return {
    customer: {
      name: "",
      kindAttnTitle: "",
      kindAttnName: "",
      address: "",
      city: "",
      state: "",
      pincode: "",
      mobile: "",
      gst: "",
      date: todayDDMMYYYY(),
    },
    company: "PPF",
    quoteNumber: "",
    sections: [],
    lines: [],
    terms: termsFromConfig(config),
    signatory: { choice: "", custom: "" }, // no default — spec §5.6
    discountByCategory: {},
    markupByCategory: {},
    additionalDiscountPct: 0,
    notes: "",
    totals: computeTotals([], 0),
    letterhead: null,
    docType: DEFAULT_DOCUMENT_TYPE,
    config,
  };
}

// --- Figures -------------------------------------------------------------
//
// The only place a line's Disc. Price and Amount, or the quote's totals, are
// worked out — and only when a rep changes something they depend on. Every
// screen reads the stored results.

/** A new line, priced. */
function withFigures(line: LineInputs): LineItem {
  return { ...line, ...lineFigures(line), unitLabel: printedUnit(line.unit, line.qty) };
}

/** What a line's Disc. Price depends on — qty only affects its Amount. */
function priceInputsChanged(a: LineItem, b: LineItem): boolean {
  return (
    a.listPrice !== b.listPrice ||
    a.unit !== b.unit ||
    a.discountPct !== b.discountPct ||
    a.markupPct !== b.markupPct ||
    a.priceUnitBasis !== b.priceUnitBasis ||
    a.category !== b.category
  );
}

/** Lines changed in a way that affects money: re-total. */
function withLines(state: QuoteState, lines: LineItem[]): QuoteState {
  return { ...state, lines, totals: computeTotals(lines, state.additionalDiscountPct) };
}

// --- Actions -------------------------------------------------------------

export type Action =
  | { type: "SET_CONFIG"; config: Config }
  | { type: "SET_COMPANY"; company: CompanyKey }
  | { type: "SET_QUOTE_NUMBER"; value: string }
  | { type: "RESTORE"; payload: PersistedQuote }
  /** null = use the company's current letterhead (Revise, Duplicate). */
  | { type: "SET_LETTERHEAD"; letterhead: CompanyInfo | null }
  | { type: "SET_DOC_TYPE"; docType: DocumentType }
  /**
   * Re-word every line's unit by today's rule ("1 NO"). For Revise and
   * Duplicate — new documents; prices stay exactly as they were.
   */
  | { type: "RELABEL_UNITS" }
  | { type: "SET_CUSTOMER"; field: keyof Customer; value: string }
  | { type: "SET_CUSTOMER_BULK"; patch: Partial<Customer> }
  // `description` overrides the catalogue's own wording (defaultDescription
  // below) with something else entirely. Nothing currently sends one — an
  // enquiry line used to override it with the customer's own phrasing, until
  // that was found to be the wrong default: a quote should read the same
  // regardless of how it was built. Left in place as an escape hatch for a rep
  // who needs a one-off wording on a specific line, not a name for what
  // enquiry lines print (see EnquiryOutcome in EnquiryPanel.tsx).
  | {
      type: "ADD_LINE";
      row: PriceRow;
      unit: LineItem["unit"];
      qty: number;
      description?: string;
    }
  // `patch` prefills the blank line — used when a parsed enquiry asks for something
  // we don't stock, so the rep gets the description filled in and only types a price.
  | { type: "ADD_CUSTOM_LINE"; patch?: Partial<LineItem> }
  /**
   * A row transcribed from a trading/supplier price list.
   *
   * Always becomes a custom line, never a catalogue one: nothing here came
   * out of our own range. `listPrice` is the document's own price, `qty`,
   * `unit` and `description` are its own words (see api/_prompts/trading.ts,
   * which is given no catalogue at all). Being custom is also what a rep
   * needs afterward — description, unit and price all stay editable in the
   * line table, which is exactly right for someone else's data typed into
   * our quote.
   */
  | {
      type: "ADD_TRADING_LINE";
      description: string;
      qty: number;
      unit: LineItem["unit"];
      listPrice: number;
      /** This line's own markupPct at creation — see LineItem.markupPct for
       * why it's never shared with any other line. */
      markupPct: number;
    }
  | { type: "UPDATE_LINE"; id: string; patch: Partial<LineItem> }
  | { type: "DELETE_LINE"; id: string }
  | { type: "SET_CATEGORY_DISCOUNT"; group: string; pct: number }
  | { type: "SET_CATEGORY_MARKUP"; group: string; pct: number }
  | { type: "SET_ADDITIONAL_DISCOUNT"; pct: number }
  | { type: "SET_NOTES"; value: string }
  // Free-form drag reorder: moves `id` to just before `beforeId` (to the end
  // when null). Lines aren't confined to a group — the printed quote is one
  // flat, continuously-numbered list, so a line can move anywhere in it.
  | { type: "REORDER_LINE"; id: string; beforeId: string | null }
  // A one-time bulk re-arrange, not a persisted view mode — after sorting, a rep
  // can still drag lines around without the app re-imposing the sort.
  | { type: "SORT_LINES"; key: "category" | "description" | "price" }
  | { type: "SET_TERMS"; patch: Partial<Terms> }
  | { type: "SET_SIGNATORY"; patch: Partial<Signatory> }
  | { type: "RESET" };

/**
 * Sections are no longer shown (the printed quote is one flat list — no group
 * headers, no letters), but `sectionId` on a line still points at one, and
 * that bookkeeping is what's persisted to Supabase's `quote_sections` table.
 * This just drops rows nothing points at any more, e.g. after the last line
 * in a group is deleted.
 */
/** A section is created on first use and never explicitly declared — every
 *  ADD_* case needs "this section exists, or create it" and nothing else. */
function ensureSection(sections: Section[], id: string): Section[] {
  if (sections.find((s) => s.id === id)) return sections;
  return [...sections, { id, letter: "", header: "" }];
}

function pruneSections(sections: Section[], lines: LineItem[]): Section[] {
  const usedIds = new Set(lines.map((l) => l.sectionId));
  return sections.filter((s) => usedIds.has(s.id));
}

/** A copy of `record` with `key` removed — used to clear a group's markup
 * when its discount is set, and vice versa (a group is one or the other). */
function omitKey(record: Record<string, number>, key: string): Record<string, number> {
  if (!(key in record)) return record;
  const { [key]: _omit, ...rest } = record;
  void _omit;
  return rest;
}

// The customer block prints in capitals like the rest of the quotation, so its
// text is kept that way however it arrives — typed, a pincode lookup filling
// city/state, a saved customer, or From enquiry. A saved quote opened again
// keeps exactly what it was issued with (RESTORE doesn't pass through here).
const UPPER_CUSTOMER_FIELDS: (keyof Customer)[] = [
  "name",
  "kindAttnName",
  "address",
  "city",
  "state",
  "gst",
];
function upperCustomer(patch: Partial<Customer>): Partial<Customer> {
  const out = { ...patch };
  for (const f of UPPER_CUSTOMER_FIELDS) {
    const v = out[f];
    if (typeof v === "string") out[f] = v.toUpperCase();
  }
  return out;
}

export function quoteReducer(state: QuoteState, action: Action): QuoteState {
  switch (action.type) {
    case "SET_CONFIG": {
      // Refresh config-derived defaults but preserve any work already in progress.
      const freshTerms = applyCompanyTerms(state.company, termsFromConfig(action.config));
      return {
        ...state,
        config: action.config,
        terms: state.lines.length === 0 ? freshTerms : { ...freshTerms, ...state.terms },
      };
    }

    case "SET_COMPANY":
      // Switching companies always refreshes Terms to that company's letterhead
      // defaults — the rep is deliberately re-issuing under a different entity.
      return {
        ...state,
        company: action.company,
        // A number the rep chose follows the company ("PPF/587" becomes
        // "RISHI/587"), so a quote can't end up with one company's number and
        // another's name. A blank (automatic) number is left blank, and
        // anything already saved never reaches here: see identityIsFinal.
        quoteNumber: retargetNumber(state.quoteNumber, state.company, action.company),
        terms: applyCompanyTerms(action.company, termsFromConfig(state.config)),
        // A stored letterhead belongs to the company it was issued under.
        letterhead: action.company === state.company ? state.letterhead : null,
      };

    case "RESTORE": {
      // Defensive defaults: drafts saved before these fields existed won't have them.
      //
      // Figures come in as they were stored and are kept exactly. Only a
      // draft from the build before figures were stored (17-23 Sep 2026)
      // lacks them; that build rounded up, so they're filled in the way it
      // showed them.
      const legacy: Rounding = "up";
      const lines = action.payload.lines.map((l) => {
        // A line from before markupPct existed has it absent, not 0 —
        // undefined/100 is NaN, which would wreck the line's price.
        // A line from before unit labels were stored printed its unit as-is.
        const withMarkup = { ...l, markupPct: l.markupPct ?? 0, unitLabel: l.unitLabel ?? l.unit };
        return typeof l.discPrice === "number" && typeof l.amount === "number"
          ? withMarkup
          : { ...withMarkup, ...lineFigures(withMarkup, legacy) };
      });
      return {
        ...state,
        ...action.payload,
        company: action.payload.company ?? "PPF",
        quoteNumber: action.payload.quoteNumber ?? "",
        lines,
        totals:
          action.payload.totals ??
          computeTotals(lines, action.payload.additionalDiscountPct ?? 0, legacy),
        letterhead: action.payload.letterhead ?? null,
        // A draft or saved quote from before the choice existed has none.
        docType: parseDocumentType(action.payload.docType),
        discountByCategory: action.payload.discountByCategory ?? {},
        markupByCategory: action.payload.markupByCategory ?? {},
        terms: {
          ...action.payload.terms,
          validity: action.payload.terms.validity ?? "",
          freightCustom: action.payload.terms.freightCustom ?? "",
        },
      };
    }

    case "SET_QUOTE_NUMBER":
      return { ...state, quoteNumber: action.value };

    case "SET_LETTERHEAD":
      return { ...state, letterhead: action.letterhead };

    case "SET_DOC_TYPE":
      return { ...state, docType: action.docType };

    case "RELABEL_UNITS":
      return {
        ...state,
        lines: state.lines.map((l) => ({ ...l, unitLabel: printedUnit(l.unit, l.qty) })),
      };

    case "SET_CUSTOMER":
      return {
        ...state,
        // A title typed into the name box ("MR VISHAL") moves to the title box, so
        // the printed quote can't say it twice.
        customer: tidyKindAttn({ ...state.customer, ...upperCustomer({ [action.field]: action.value }) }),
      };

    case "SET_CUSTOMER_BULK":
      return {
        ...state,
        customer: tidyKindAttn({ ...state.customer, ...upperCustomer(action.patch) }),
      };

    case "ADD_LINE": {
      const { row, unit } = action;
      const key = sectionKeyFor(row);
      const sections = ensureSection(state.sections, key);
      const line = withFigures({
        id: nextId("line"),
        isCustom: false,
        sectionId: key,
        category: row.category,
        description: action.description?.trim() || defaultDescription(row),
        qty: coerceQty(action.qty),
        unit,
        listPrice: row.listPricePerUnit,
        priceUnitBasis: row.priceUnitBasis,
        odMM: row.odMM,
        // Starts with its category's discount/markup, if one has been set.
        discountPct: state.discountByCategory[row.category] ?? 0,
        markupPct: state.markupByCategory[row.category] ?? 0,
      });
      return withLines({ ...state, sections }, [...state.lines, line]);
    }

    case "ADD_CUSTOM_LINE": {
      const sections = ensureSection(state.sections, CUSTOM_SECTION_ID);
      // Grouped by whatever description this line is arriving with — blank
      // for the "+ Add custom line" button (the shared "Other custom items"
      // bucket), but a real one already when this comes from a parsed
      // enquiry (see applyEnquiry in App.tsx), so it can pick up a discount
      // or markup already set for that word.
      const group = discountGroupKey({
        category: CUSTOM_SECTION_ID,
        description: action.patch?.description ?? "",
        isCustom: true,
      });
      const line = withFigures({
        description: "",
        qty: 1,
        unit: "NOS",
        listPrice: 0,
        // The price a rep types is the price for one unit, whatever the unit
        // says. This used to default to PER_LENGTH_6M, which silently multiplied
        // the typed price by 6 as soon as the unit was set to LENGTH (PPF/549:
        // 3,544 became 21,264, on 5-metre pipe). Lengths are mentioned in the
        // description or the note instead.
        priceUnitBasis: "PER_PIECE",
        discountPct: state.discountByCategory[group] ?? 0,
        markupPct: state.markupByCategory[group] ?? 0,
        ...action.patch,
        // Identity and placement stay ours, whatever the patch asks for.
        id: nextId("custom"),
        isCustom: true,
        sectionId: CUSTOM_SECTION_ID,
        category: CUSTOM_SECTION_ID,
      });
      return withLines({ ...state, sections }, [...state.lines, line]);
    }

    case "ADD_TRADING_LINE": {
      const { description, qty, unit, listPrice, markupPct } = action;
      // Same shape ADD_CUSTOM_LINE produces, so it behaves identically
      // afterward: editable description/unit/price, grouped with the other
      // customs. No catalogue row is consulted at any point.
      const sections = ensureSection(state.sections, CUSTOM_SECTION_ID);
      const line = withFigures({
        id: nextId("trade"),
        isCustom: true,
        sectionId: CUSTOM_SECTION_ID,
        category: CUSTOM_SECTION_ID,
        description: description.trim() || "Item from price list",
        qty: coerceQty(qty),
        unit,
        listPrice,
        // The price came off a document and is already final per unit, so a
        // LENGTH line must not be multiplied by six (see lengthFactor).
        priceUnitBasis: "PER_PIECE",
        discountPct: 0,
        markupPct: clampDiscount(markupPct),
      });
      return withLines({ ...state, sections }, [...state.lines, line]);
    }

    case "UPDATE_LINE": {
      const { discountPct, markupPct, ...rest } = action.patch;
      const patch: Partial<LineItem> = { ...rest };
      if (patch.qty !== undefined) patch.qty = coerceQty(patch.qty);

      let nextState = state;
      if (discountPct !== undefined) {
        // Never shared across a category — each line's own value, same as
        // markupPct. Setting it also zeroes this one line's markupPct: a
        // line reads as either discounted or marked up, never both.
        nextState = {
          ...nextState,
          lines: nextState.lines.map((l) =>
            l.id === action.id
              ? { ...l, discountPct: clampDiscount(discountPct), markupPct: 0 }
              : l
          ),
        };
      }
      if (markupPct !== undefined) {
        // Each line's own value, touched one row at a time, same as
        // discountPct above. Setting it here also zeroes this one line's
        // discountPct: a line reads as either discounted or marked up,
        // never both (see LineItem.markupPct).
        nextState = {
          ...nextState,
          lines: nextState.lines.map((l) =>
            l.id === action.id
              ? { ...l, markupPct: clampDiscount(markupPct), discountPct: 0 }
              : l
          ),
        };
      }
      let moneyChanged = false;
      const lines = nextState.lines.map((l) => {
        if (l.id !== action.id) return l;
        const before = state.lines.find((b) => b.id === l.id) ?? l;
        const next = { ...l, ...patch };
        // A custom line saved before that default changed can still carry
        // PER_LENGTH_6M. The moment a rep picks a unit on it, it joins every
        // other line: the typed price is the price for one unit.
        if (next.isCustom && next.unit !== before.unit) next.priceUnitBasis = "PER_PIECE";
        if (next.qty !== before.qty || next.unit !== before.unit) {
          next.unitLabel = printedUnit(next.unit, next.qty);
        }
        if (priceInputsChanged(before, next)) {
          moneyChanged = true;
          return { ...next, ...lineFigures(next) };
        }
        if (next.qty !== before.qty) {
          // Same price, new quantity: the stored Disc. Price stands.
          moneyChanged = true;
          return { ...next, amount: next.discPrice * next.qty };
        }
        // Description or other wording only — figures untouched.
        return next;
      });
      return moneyChanged ? withLines(nextState, lines) : { ...nextState, lines };
    }

    case "DELETE_LINE": {
      const lines = state.lines.filter((l) => l.id !== action.id);
      return withLines({ ...state, sections: pruneSections(state.sections, lines) }, lines);
    }

    case "SET_CATEGORY_DISCOUNT": {
      // The bulk path: every line in the group takes this discount (and
      // loses any markup — a line is discounted or marked up, never both),
      // including one that had been given its own. Lines already at exactly
      // this keep their stored figures untouched. "Group" rather than
      // "category" because a custom/trading line's real category is always
      // CUSTOM_SECTION_ID — discountGroupKey (discountGroups.ts) is what
      // actually tells two custom lines apart, by the first word of their
      // description.
      const pct = clampDiscount(action.pct);
      const lines = state.lines.map((l) => {
        if (discountGroupKey(l) !== action.group) return l;
        const next = { ...l, discountPct: pct, markupPct: 0 };
        return priceInputsChanged(l, next) ? { ...next, ...lineFigures(next) } : l;
      });
      return withLines(
        {
          ...state,
          discountByCategory: { ...state.discountByCategory, [action.group]: pct },
          markupByCategory: omitKey(state.markupByCategory, action.group),
        },
        lines
      );
    }

    case "SET_CATEGORY_MARKUP": {
      // Mirrors SET_CATEGORY_DISCOUNT exactly, for Markup % instead — a group
      // is discounted or marked up, never both, same as a single line.
      const pct = clampDiscount(action.pct);
      const lines = state.lines.map((l) => {
        if (discountGroupKey(l) !== action.group) return l;
        const next = { ...l, markupPct: pct, discountPct: 0 };
        return priceInputsChanged(l, next) ? { ...next, ...lineFigures(next) } : l;
      });
      return withLines(
        {
          ...state,
          markupByCategory: { ...state.markupByCategory, [action.group]: pct },
          discountByCategory: omitKey(state.discountByCategory, action.group),
        },
        lines
      );
    }

    case "SET_ADDITIONAL_DISCOUNT": {
      const pct = clampDiscount(action.pct);
      if (pct === state.additionalDiscountPct) return state;
      return withLines({ ...state, additionalDiscountPct: pct }, state.lines);
    }

    case "SET_NOTES":
      return { ...state, notes: action.value };

    case "REORDER_LINE": {
      if (action.id === action.beforeId) return state;
      const fromIdx = state.lines.findIndex((l) => l.id === action.id);
      if (fromIdx === -1) return state;
      const lines = state.lines.slice();
      const [moved] = lines.splice(fromIdx, 1);
      if (action.beforeId === null) {
        lines.push(moved);
      } else {
        const toIdx = lines.findIndex((l) => l.id === action.beforeId);
        if (toIdx === -1) return state;
        lines.splice(toIdx, 0, moved);
      }
      return { ...state, lines };
    }

    case "SORT_LINES": {
      // A one-time bulk re-arrange, not a persisted view mode — after sorting, a
      // rep can still drag lines around without the app re-imposing the sort.
      // Array#sort is stable, so ties (e.g. same category) keep their relative order.
      const compare: (a: LineItem, b: LineItem) => number =
        action.key === "price"
          ? (a, b) => a.listPrice - b.listPrice
          : action.key === "category"
            ? (a, b) => a.category.localeCompare(b.category)
            : (a, b) => a.description.localeCompare(b.description);
      return { ...state, lines: [...state.lines].sort(compare) };
    }

    case "SET_TERMS":
      return { ...state, terms: { ...state.terms, ...action.patch } };

    case "SET_SIGNATORY":
      return { ...state, signatory: { ...state.signatory, ...action.patch } };

    case "RESET":
      return makeInitialState(state.config);

    default:
      return state;
  }
}

// --- Selectors -----------------------------------------------------------

/** The effective, resolved signatory name (or "" if none chosen). */
export function resolvedSignatory(sig: Signatory): string {
  if (sig.choice === CUSTOM_TOKEN) return sig.custom.trim();
  return sig.choice.trim();
}

/** The resolved freight string for printing. */
export function resolvedFreight(terms: Terms): string {
  if (terms.freightChoice === CUSTOM_TOKEN) return terms.freightCustom.trim();
  return terms.freightChoice;
}

/** The resolved payment string for printing. */
export function resolvedPayment(terms: Terms): string {
  if (terms.paymentChoice === CUSTOM_TOKEN) return terms.paymentCustom.trim();
  return terms.paymentChoice;
}

export type Validation = {
  ok: boolean;
  /** Everything stopping Generate — a required thing left out, or an optional one written wrongly. */
  missing: string[];
};

/**
 * Generate is allowed once there's >=1 line and a signatory chosen. §5.8
 *
 * Nothing in the Customer block blocks Generate, including the name — a rep
 * filling in a quote before the customer's details are settled shouldn't be
 * stopped by the banner. Pincode/Mobile/GST/Date may still be left blank, but
 * not left half-written: a 5-digit pincode or 9-digit mobile on a printed
 * quote is worse than none.
 */
export function validateForGenerate(state: QuoteState): Validation {
  const missing: string[] = [];
  if (pincodeProblem(state.customer.pincode)) missing.push("Pincode");
  if (mobileProblem(state.customer.mobile)) missing.push("Mobile");
  if (gstProblem(state.customer.gst)) missing.push("Customer GST");
  if (dateProblem(state.customer.date)) missing.push("Date");
  if (state.lines.length === 0) missing.push("At least one line item");
  if (!resolvedSignatory(state.signatory)) missing.push("Signatory");
  return { ok: missing.length === 0, missing };
}
