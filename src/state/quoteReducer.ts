// Quote state + reducer — spec §5. No persistence here (only the price cache in sheet.ts).
import type { Config, LineItem, PriceRow, Section } from "../data/types";
import { clampDiscount, coerceQty } from "../lib/pricing";
import { todayDDMMYYYY } from "../lib/format";
import { applyCompanyTerms, type CompanyKey } from "../lib/companies";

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
  freightChoice: string; // raw option from config, e.g. "Included" or "Extra to Your Account"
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

/** Default lettered-section header text derived from the price row (editable later). */
export function defaultSectionHeader(row: PriceRow): string {
  const parts: string[] = [row.productFamily.toUpperCase()];
  if (row.standard) parts.push(`AS PER ${row.standard.toUpperCase()}`);
  const joint = effectiveJoint(row);
  if (joint) parts.push(`- ${joint.toUpperCase()} TYPE`);
  return parts.join(" ");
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
  const bits: string[] = [row.productFamily];
  if (row.sizeMM > 0) {
    bits.push(`${row.sizeMM}MM`);
    if (row.sizeInch) bits.push(`(${row.sizeInch})`);
  } else if (row.sizeInch) {
    bits.push(row.sizeInch);
  }
  if (row.spec) bits.push(row.spec);
  return bits.join(" ");
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function nextLetter(sections: Section[]): string {
  const used = sections.filter((s) => s.letter).length;
  return LETTERS[used] ?? `${used + 1}`;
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
  // `description` overrides the catalogue wording. Used when quoting from a customer
  // enquiry: our own quotes echo the customer's phrasing back at them (misspellings
  // and all) so they can tick our quote off line-by-line against their RFQ.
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
  | { type: "UPDATE_LINE"; id: string; patch: Partial<LineItem> }
  | { type: "DELETE_LINE"; id: string }
  | { type: "SET_CATEGORY_DISCOUNT"; category: string; pct: number }
  | { type: "SET_ADDITIONAL_DISCOUNT"; pct: number }
  | { type: "SET_NOTES"; value: string }
  // Swaps a line with its neighbour within the same section (a section is a
  // printed group — moving a line out of it would need to decide which group
  // it now belongs to, so this stays scoped to reordering within one).
  | { type: "MOVE_LINE"; id: string; direction: "up" | "down" }
  // Reorders a whole lettered group. Sections are derived per category, so most
  // hold a single line — without this, that line is both first and last in its
  // section and neither MOVE_LINE arrow can do anything, which reads as broken.
  | { type: "MOVE_SECTION"; id: string; direction: "up" | "down" }
  // A one-time bulk re-arrange, not a persisted view mode — after sorting, a rep
  // can still hand-adjust with MOVE_LINE without the app re-imposing the sort.
  | { type: "SORT_LINES"; key: "description" | "price" }
  | { type: "SET_SECTION_HEADER"; id: string; header: string }
  | { type: "SET_TERMS"; patch: Partial<Terms> }
  | { type: "SET_SIGNATORY"; patch: Partial<Signatory> }
  | { type: "RESET" };

/**
 * Set a category's shared discount and apply it to every line in that category
 * (custom lines all share the CUSTOM_SECTION_ID category, so this covers both).
 */
function applyCategoryDiscount(
  state: QuoteState,
  category: string,
  pct: number
): QuoteState {
  const clamped = clampDiscount(pct);
  const lines = state.lines.map((l) =>
    l.category === category ? { ...l, discountPct: clamped } : l
  );
  return {
    ...state,
    lines,
    discountByCategory: { ...state.discountByCategory, [category]: clamped },
  };
}

/** Remove sections that no longer have any lines, and re-letter A, B, C... in order. */
function pruneSections(sections: Section[], lines: LineItem[]): Section[] {
  const usedIds = new Set(lines.map((l) => l.sectionId));
  const kept = sections.filter((s) => usedIds.has(s.id));
  let letterIdx = 0;
  return kept.map((s) => {
    if (s.id === CUSTOM_SECTION_ID) return { ...s, letter: "" };
    const letter = LETTERS[letterIdx] ?? `${letterIdx + 1}`;
    letterIdx += 1;
    return { ...s, letter };
  });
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
        terms: { ...action.payload.terms, validity: action.payload.terms.validity ?? "" },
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
      let sections = state.sections;
      let section = sections.find((s) => s.id === key);
      if (!section) {
        section = {
          id: key,
          letter: nextLetter(sections),
          header: defaultSectionHeader(row),
        };
        sections = [...sections, section];
      }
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
      };
      return { ...state, sections, lines: [...state.lines, line] };
    }

    case "ADD_CUSTOM_LINE": {
      let sections = state.sections;
      if (!sections.find((s) => s.id === CUSTOM_SECTION_ID)) {
        sections = [
          ...sections,
          { id: CUSTOM_SECTION_ID, letter: "", header: "ADDITIONAL ITEMS" },
        ];
      }
      const line: LineItem = {
        description: "",
        qty: 1,
        unit: "NOS",
        listPrice: 0,
        // Legacy default: if the rep manually switches this to LENGTH, it behaves
        // like the original hardcoded ×6 (custom lines have no catalogue basis).
        priceUnitBasis: "PER_LENGTH_6M",
        discountPct: state.discountByCategory[CUSTOM_SECTION_ID] ?? 0,
        ...action.patch,
        // Identity and placement stay ours, whatever the patch asks for.
        id: nextId("custom"),
        isCustom: true,
        sectionId: CUSTOM_SECTION_ID,
        category: CUSTOM_SECTION_ID,
      };
      return { ...state, sections, lines: [...state.lines, line] };
    }

    case "UPDATE_LINE": {
      const { discountPct, ...rest } = action.patch;
      const patch: Partial<LineItem> = { ...rest };
      if (patch.qty !== undefined) patch.qty = coerceQty(patch.qty);

      let nextState = state;
      if (discountPct !== undefined) {
        const line = state.lines.find((l) => l.id === action.id);
        if (line) {
          // A discount edit on any single line applies to its whole category —
          // all products in a category always share one discount value.
          nextState = applyCategoryDiscount(state, line.category, discountPct);
        }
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

    case "MOVE_LINE": {
      const idx = state.lines.findIndex((l) => l.id === action.id);
      if (idx === -1) return state;
      const line = state.lines[idx];
      // The nearest neighbour in that direction that shares this line's section —
      // skipping over any lines from other sections in between (sections aren't
      // necessarily contiguous once lines have been reordered a few times).
      const step = action.direction === "up" ? -1 : 1;
      let swapWith = -1;
      for (let i = idx + step; i >= 0 && i < state.lines.length; i += step) {
        if (state.lines[i].sectionId === line.sectionId) {
          swapWith = i;
          break;
        }
      }
      if (swapWith === -1) return state; // already first/last in its section
      const lines = state.lines.slice();
      [lines[idx], lines[swapWith]] = [lines[swapWith], lines[idx]];
      return { ...state, lines };
    }

    case "MOVE_SECTION": {
      // Only sections that actually have lines are shown, so move relative to
      // that visible order rather than to any empty ones still in state.
      const visible = state.sections.filter((s) =>
        state.lines.some((l) => l.sectionId === s.id)
      );
      const pos = visible.findIndex((s) => s.id === action.id);
      if (pos === -1) return state;
      const target = action.direction === "up" ? pos - 1 : pos + 1;
      if (target < 0 || target >= visible.length) return state;

      const reordered = visible.slice();
      [reordered[pos], reordered[target]] = [reordered[target], reordered[pos]];

      // Keep the lines array in step: it drives print order, and the letters are
      // re-assigned from section order, so both have to move together.
      const lines = reordered.flatMap((s) =>
        state.lines.filter((l) => l.sectionId === s.id)
      );
      const empties = state.sections.filter(
        (s) => !state.lines.some((l) => l.sectionId === s.id)
      );
      return {
        ...state,
        sections: pruneSections([...reordered, ...empties], lines),
        lines,
      };
    }

    case "SORT_LINES": {
      // Stable sort, and scoped to each section separately — sections are the
      // printed grouping (by category/standard/joint) and this only ever
      // reorders rows within one, never moves a line into another section.
      const bySection = new Map<string, LineItem[]>();
      for (const line of state.lines) {
        const list = bySection.get(line.sectionId);
        if (list) list.push(line);
        else bySection.set(line.sectionId, [line]);
      }
      const compare =
        action.key === "price"
          ? (a: LineItem, b: LineItem) => a.listPrice - b.listPrice
          : (a: LineItem, b: LineItem) => a.description.localeCompare(b.description);
      for (const list of bySection.values()) list.sort(compare);
      const bySectionCursor = new Map<string, number>();
      const lines = state.lines.map((line) => {
        const sorted = bySection.get(line.sectionId)!;
        const cursor = bySectionCursor.get(line.sectionId) ?? 0;
        bySectionCursor.set(line.sectionId, cursor + 1);
        return sorted[cursor];
      });
      return { ...state, lines };
    }

    case "SET_SECTION_HEADER": {
      const sections = state.sections.map((s) =>
        s.id === action.id ? { ...s, header: action.header } : s
      );
      return { ...state, sections };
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
  return terms.freightChoice;
}

/** The resolved payment string for printing. */
export function resolvedPayment(terms: Terms): string {
  if (terms.paymentChoice === CUSTOM_TOKEN) return terms.paymentCustom.trim();
  return terms.paymentChoice;
}

export type Validation = {
  ok: boolean;
  missing: string[];
};

/** Generate is allowed only when name+address+pincode filled, >=1 line, signatory chosen. §5.8 */
export function validateForGenerate(state: QuoteState): Validation {
  const missing: string[] = [];
  if (!state.customer.name.trim()) missing.push("Customer name");
  if (!state.customer.address.trim()) missing.push("Address");
  if (!state.customer.pincode.trim()) missing.push("Pincode");
  if (state.lines.length === 0) missing.push("At least one line item");
  if (!resolvedSignatory(state.signatory)) missing.push("Signatory");
  return { ok: missing.length === 0, missing };
}
