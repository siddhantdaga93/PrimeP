// Quote state + reducer — spec §5. No persistence here (only the price cache in sheet.ts).
import type { Config, LineItem, PriceRow, Section } from "../data/types";
import { clampDiscount, coerceQty } from "../lib/pricing";
import { todayDDMMYYYY } from "../lib/format";
import { dateProblem, gstProblem, mobileProblem, pincodeProblem } from "../lib/fieldFormat";
import { applyCompanyTerms, type CompanyKey } from "../lib/companies";
import { getCategoryConfig } from "../data/categoryConfig";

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
  // Shared discount % per category (and CUSTOM_SECTION_ID for custom lines). A key is
  // only present once a discount has been explicitly set — absence means "blank" in
  // the UI (0 for math). All lines of a category always show this one value.
  discountByCategory: Record<string, number>;
  /**
   * A negotiated discount on the whole quote, applied after the per-category ones
   * (those track oil prices and are set by hand). Printed as its own line, e.g.
   * "AFTER 10% ADDITIONAL DISCOUNT" on the Minimines quote.
   */
  additionalDiscountPct: number;
  /** Free-text note printed below the item table, e.g. a delivery caveat or an
   * offer that's specific to this one quote. Blank prints nothing. */
  notes: string;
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
  const bits: string[] = prefix ? [prefix, row.productFamily] : [row.productFamily];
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
  } else if (row.sizeMM > 0) {
    bits.push(`${row.sizeMM}MM`);
    if (row.sizeInch) bits.push(`(${row.sizeInch})`);
  } else if (row.sizeInch) {
    bits.push(row.sizeInch);
  }
  if (row.spec) bits.push(row.spec);
  // Colour only ever prints for the categories where it's a real pick (PPR,
  // PPR_FITTING, HDPE_PLB — see categoryConfig.ts) — everywhere else Joint is
  // either blank or a fixed reference value (e.g. MDPE_SADDLE's constant
  // "BLUE") that's shown separately, never folded into the description.
  if (
    row.joint &&
    (row.category === "PPR" || row.category === "PPR_FITTING" || row.category === "HDPE_PLB")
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
    freightChoice: config.freightOptions[0] ?? "Included",
    freightCustom: "",
    // Default payment = the 50% preset if present, else first option — spec §5.5.
    paymentChoice:
      config.paymentOptions.find((p) => /50%/i.test(p)) ??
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
    additionalDiscountPct: 0,
    notes: "",
    config,
  };
}

// --- Actions -------------------------------------------------------------

export type Action =
  | { type: "SET_CONFIG"; config: Config }
  | { type: "SET_COMPANY"; company: CompanyKey }
  | { type: "SET_QUOTE_NUMBER"; value: string }
  | { type: "RESTORE"; payload: PersistedQuote }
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
   * A line from a trading/supplier price list — `listPrice` is what the
   * document said, never a catalogue lookup, even when `row` names a
   * confident match (that's the whole point: it's someone else's price,
   * about to be marked up into ours). `row: null` means nothing in our
   * catalogue matched confidently; the line is still added, verbatim, as a
   * plain custom line — trusting the source means never dropping a row over
   * an uncertain match.
   *
   * `description` is only used when `row` is null — the same "no catalogue
   * row to standardise to" case ADD_LINE's own optional description covers.
   * When `row` is set, the printed line uses defaultDescription(row), same
   * as every other catalogue line, never the document's own wording.
   */
  | {
      type: "ADD_TRADING_LINE";
      row: PriceRow | null;
      description?: string;
      qty: number;
      unit: LineItem["unit"];
      listPrice: number;
      /** This line's own markupPct at creation — see LineItem.markupPct for
       * why it's never shared with any other line. */
      markupPct: number;
    }
  | { type: "UPDATE_LINE"; id: string; patch: Partial<LineItem> }
  | { type: "DELETE_LINE"; id: string }
  | { type: "SET_CATEGORY_DISCOUNT"; category: string; pct: number }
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
 * Set a category's shared discount and apply it to every line in that category
 * (custom lines all share the CUSTOM_SECTION_ID category, so this covers both).
 */
/**
 * Setting a category's discount also clears markupPct on every line in that
 * category — the two are meant to be mutually exclusive per line (see
 * LineItem.markupPct), and this is the bulk path: a rep pulling a category
 * back onto a shared discount is choosing that discount for all of it,
 * including any one line in there that had been individually marked up.
 */
function applyCategoryDiscount(
  state: QuoteState,
  category: string,
  pct: number
): QuoteState {
  const clamped = clampDiscount(pct);
  const lines = state.lines.map((l) =>
    l.category === category ? { ...l, discountPct: clamped, markupPct: 0 } : l
  );
  return {
    ...state,
    lines,
    discountByCategory: { ...state.discountByCategory, [category]: clamped },
  };
}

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
        terms: applyCompanyTerms(action.company, termsFromConfig(state.config)),
      };

    case "RESTORE":
      // Defensive defaults: drafts saved before these fields existed won't have them.
      return {
        ...state,
        ...action.payload,
        company: action.payload.company ?? "PPF",
        quoteNumber: action.payload.quoteNumber ?? "",
        discountByCategory: action.payload.discountByCategory ?? {},
        // A draft or archived quote from before markupPct existed has it
        // simply absent per line, not 0 — left alone it reads as `undefined`
        // at runtime despite the type saying number, and undefined/100 is
        // NaN, which would silently wreck that line's price the moment
        // netBasic runs.
        lines: action.payload.lines.map((l) => ({ ...l, markupPct: l.markupPct ?? 0 })),
        terms: {
          ...action.payload.terms,
          validity: action.payload.terms.validity ?? "",
          freightCustom: action.payload.terms.freightCustom ?? "",
        },
      };

    case "SET_QUOTE_NUMBER":
      return { ...state, quoteNumber: action.value };

    case "SET_CUSTOMER":
      return {
        ...state,
        customer: { ...state.customer, [action.field]: action.value },
      };

    case "SET_CUSTOMER_BULK":
      return {
        ...state,
        customer: { ...state.customer, ...action.patch },
      };

    case "ADD_LINE": {
      const { row, unit } = action;
      const key = sectionKeyFor(row);
      const sections = ensureSection(state.sections, key);
      const line: LineItem = {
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
        // Inherit the category's already-set discount, if any — spec §5.4 extension:
        // a category's discount stays the same across all its products.
        discountPct: state.discountByCategory[row.category] ?? 0,
        markupPct: 0,
      };
      return { ...state, sections, lines: [...state.lines, line] };
    }

    case "ADD_CUSTOM_LINE": {
      const sections = ensureSection(state.sections, CUSTOM_SECTION_ID);
      const line: LineItem = {
        description: "",
        qty: 1,
        unit: "NOS",
        listPrice: 0,
        // Legacy default: if the rep manually switches this to LENGTH, it behaves
        // like the original hardcoded ×6 (custom lines have no catalogue basis).
        priceUnitBasis: "PER_LENGTH_6M",
        discountPct: state.discountByCategory[CUSTOM_SECTION_ID] ?? 0,
        markupPct: 0,
        ...action.patch,
        // Identity and placement stay ours, whatever the patch asks for.
        id: nextId("custom"),
        isCustom: true,
        sectionId: CUSTOM_SECTION_ID,
        category: CUSTOM_SECTION_ID,
      };
      return { ...state, sections, lines: [...state.lines, line] };
    }

    case "ADD_TRADING_LINE": {
      const { row, description, qty, unit, listPrice, markupPct } = action;
      const clampedMarkup = clampDiscount(markupPct);
      if (row) {
        const key = sectionKeyFor(row);
        const sections = ensureSection(state.sections, key);
        const line: LineItem = {
          id: nextId("trade"),
          isCustom: false,
          sectionId: key,
          category: row.category,
          // Always our own standard wording when matched — never the
          // document's, and never overridable here (unlike ADD_LINE's
          // escape-hatch `description`, which exists for a different caller).
          description: defaultDescription(row),
          qty: coerceQty(qty),
          unit,
          listPrice,
          priceUnitBasis: row.priceUnitBasis,
          odMM: row.odMM,
          discountPct: 0,
          markupPct: clampedMarkup,
        };
        return { ...state, sections, lines: [...state.lines, line] };
      }
      // Nothing in our catalogue matched confidently — same shape
      // ADD_CUSTOM_LINE produces, so it behaves identically afterward
      // (editable description/unit/price, grouped with the other customs).
      const sections = ensureSection(state.sections, CUSTOM_SECTION_ID);
      const line: LineItem = {
        id: nextId("trade"),
        isCustom: true,
        sectionId: CUSTOM_SECTION_ID,
        category: CUSTOM_SECTION_ID,
        description: description?.trim() || "Item from price list",
        qty: coerceQty(qty),
        unit,
        listPrice,
        priceUnitBasis: "PER_LENGTH_6M",
        discountPct: 0,
        markupPct: clampedMarkup,
      };
      return { ...state, sections, lines: [...state.lines, line] };
    }

    case "UPDATE_LINE": {
      const { discountPct, markupPct, ...rest } = action.patch;
      const patch: Partial<LineItem> = { ...rest };
      if (patch.qty !== undefined) patch.qty = coerceQty(patch.qty);

      let nextState = state;
      if (discountPct !== undefined) {
        const line = state.lines.find((l) => l.id === action.id);
        if (line) {
          // A discount edit on any single line applies to its whole category —
          // all products in a category always share one discount value. This
          // also clears markupPct across the category — see applyCategoryDiscount.
          nextState = applyCategoryDiscount(state, line.category, discountPct);
        }
      }
      if (markupPct !== undefined) {
        // Unlike discount, markup is never shared across a category — each
        // line's own value, touched one row at a time. Setting it here also
        // zeroes this one line's discountPct: a line reads as either
        // discounted or marked up, never both (see LineItem.markupPct).
        nextState = {
          ...nextState,
          lines: nextState.lines.map((l) =>
            l.id === action.id
              ? { ...l, markupPct: clampDiscount(markupPct), discountPct: 0 }
              : l
          ),
        };
      }
      const lines = nextState.lines.map((l) =>
        l.id === action.id ? { ...l, ...patch } : l
      );
      return { ...nextState, lines };
    }

    case "DELETE_LINE": {
      const lines = state.lines.filter((l) => l.id !== action.id);
      return { ...state, lines, sections: pruneSections(state.sections, lines) };
    }

    case "SET_CATEGORY_DISCOUNT":
      return applyCategoryDiscount(state, action.category, action.pct);

    case "SET_ADDITIONAL_DISCOUNT":
      return { ...state, additionalDiscountPct: clampDiscount(action.pct) };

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

/** Distinct non-custom categories currently used in the quote, in first-seen order. */
export function categoriesInQuote(lines: LineItem[]): string[] {
  const seen: string[] = [];
  for (const l of lines) {
    if (!l.isCustom && !seen.includes(l.category)) seen.push(l.category);
  }
  return seen;
}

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
 * Generate is allowed only when name+address filled, >=1 line, signatory chosen. §5.8
 *
 * Pincode is deliberately not required. Plenty of real enquiries arrive without
 * one, and the printed quote already handles a blank pincode (the city/state
 * line just omits the " - 560034" suffix) — so blocking Generate over it only
 * ever meant a rep inventing a number to get past the banner.
 */
export function validateForGenerate(state: QuoteState): Validation {
  const missing: string[] = [];
  if (!state.customer.name.trim()) missing.push("Customer name");
  // Optional fields may be left out, but not left half-written: a 5-digit
  // pincode or 9-digit mobile on a printed quote is worse than none.
  if (pincodeProblem(state.customer.pincode)) missing.push("Pincode");
  if (mobileProblem(state.customer.mobile)) missing.push("Mobile");
  if (gstProblem(state.customer.gst)) missing.push("Customer GST");
  if (dateProblem(state.customer.date)) missing.push("Date");
  if (state.lines.length === 0) missing.push("At least one line item");
  if (!resolvedSignatory(state.signatory)) missing.push("Signatory");
  return { ok: missing.length === 0, missing };
}
