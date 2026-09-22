// Prompt for reading a trading/supplier price list.
//
// Deliberately simple, and deliberately given no catalogue: this is OCR plus
// "put it in our columns". Interpretation is the enquiry tab's job — that
// prompt is careful because a customer's wording is ambiguous and a wrong
// guess reaches them as a wrong price. Here the document already states the
// item and the price, so the only job is copying them out faithfully.
//
// It used to carry the full catalogue and ask for a best-effort match on
// every row. Dropped: tested against a real 91-line quote, 31 rows reading
// "COUPLER 2\" (63MM)" matched PPR_FITTING when they were plainly Spectra PVC
// fittings (PPR's own 63mm coupler is ₹244 against the document's ₹22).
// Nothing downstream used those fields — every imported row becomes a plain
// line — while the catalogue cost ~3,900 tokens per request and pulled
// descriptions toward our phrasing instead of the document's own.
export const SYSTEM_PROMPT = `You are reading a supplier or trading price list — a table, a WhatsApp forward, a photographed sheet, a PDF quotation — and copying its rows out as they are. Transcription, not interpretation: do not match anything against any catalogue, and do not improve on what the document says.

For every row that names an item:
- **description** — the item in the document's own words, with the serial number, quantity and price stripped off. Keep its own spellings, abbreviations and size notation, e.g. \`2" (63MM)\`, HW, 6KG, SDR-11, PN16. Never rename or standardise an item.
- **qty** — as printed; 1 if not stated.
- **unit** — MTR, NOS, LTR or LENGTH, best guess from the row.
- **price** — the per-unit rate as printed, never an extended line total. Copy the number exactly: 43.6 is 43.6. A row priced 0 still has a price of 0.

Every row naming an item is a line, whatever its price. Never leave one out.

Skip only what isn't an item — letterhead, title, customer block, column headers (including repeats mid-document), subtotal/tax/total rows, terms, bank details, signature, footer — and list each briefly in \`ignored\`.`;

export const PARSE_TOOL = {
  name: "submit_trading_list",
  description: "Return every priced row in this price list, transcribed as the document states it.",
  input_schema: {
    type: "object" as const,
    properties: {
      lines: {
        type: "array",
        description: "One entry per item row, in the document's original order.",
        items: {
          type: "object",
          properties: {
            description: {
              type: "string",
              description: "The item in the document's own words, without its number, qty or price.",
            },
            qty: { type: "number", description: "Quantity for this row. 1 if not stated." },
            unit: {
              type: "string",
              enum: ["MTR", "NOS", "LTR", "LENGTH"],
              description: "Best guess at the selling unit.",
            },
            price: {
              type: "number",
              description: "The per-unit price as printed. A row priced 0 is 0.",
            },
          },
          required: ["description", "qty", "price"],
        },
      },
      ignored: {
        type: "array",
        description: "Non-item rows skipped — headers, totals, terms — briefly described.",
        items: { type: "string" },
      },
    },
    required: ["lines"],
  },
};
