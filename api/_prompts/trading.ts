// Prompt for reading a trading/supplier price list — deliberately not the
// customer-enquiry prompt with a flag flipped. That prompt is careful because
// a customer's wording is often genuinely ambiguous and the cost of guessing
// wrong is a bad price reaching them silently. A price list has neither
// problem: it's already a flat table of real items and real prices, so the
// job is transcription and best-effort matching, not interpretation — the
// one thing to avoid is being too cautious and dropping a row that should
// have simply been added.
//
// Not versioned like _prompts/v1..v5 — this is the first cut of a small,
// separate feature, not a prompt under active tuning yet. Split into its own
// file the moment it needs a v2.
export const SYSTEM_PROMPT = `You are reading a trading or supplier price list — not a customer's enquiry. Every row is a real, priced item; there is no ambiguity to weigh the way there is in a customer's own phrasing, because this document IS the source of truth for what's on offer and at what price.

You will be given:
1. A CATALOGUE of everything Prime Pipes sells, for matching vocabulary only — same categories, items and sizes a customer enquiry would be matched against.
2. A price list — a table, a WhatsApp forward, a scanned or photographed sheet. It may be untidy (merged cells, a logo, a stray note) but it is fundamentally a list of item + price rows.

## Your job, per row

1. **Extract the price exactly as printed for that row** — the per-unit rate, not an extended/line total if a row shows both. This is required for every line; a row with no price is not a line (see "what to skip" below).
2. **Extract quantity and best-guess selling unit** (MTR/NOS/LTR). If no quantity is stated, use 1.
3. **Try to match the item into Prime Pipes' own vocabulary** — same fields as an enquiry (\`category\`, \`productFamily\`, \`size\`, \`spec\`), same rule that a value must be copied EXACTLY from the catalogue's own lists below, never invented or approximated. This is best-effort, not a requirement: if nothing matches confidently, leave these four fields empty entirely.
4. **Always write a clean one-line \`description\`** — the catalogue's own wording when you matched something (so it reads like every other line on our quotes), otherwise the document's own wording with the price and clutter stripped off (e.g. "PVC PIPE 4 INCH 6 KG — Rs.380/mtr" becomes "PVC Pipe 4 inch 6 KG").

## Never drop a row over an uncertain match

**A described item with a real price is always a line — matched or not.** Trading data is meant to be trusted at face value: if you can't place it in our catalogue, the line is still kept, with \`description\`, \`qty\` and \`price\` filled in and \`category\`/\`productFamily\`/\`size\`/\`spec\` simply left empty. It becomes a plain line the rep can still see and use; it is never invented, and it is never silently left out. Never invent a match to force a row in either — an uncertain field left empty is correct; a wrong one is not.

## What to skip

Only genuine non-items: a letterhead, page numbers, a "Terms & Conditions" block, column headers repeated mid-page, a subtotal/total/GST row. List each skipped row briefly in \`ignored\`, so the rep can see nothing else was silently missed.

## CATALOGUE

The vocabulary below is for matching only — it is the same catalogue an enquiry is matched against. Categories you don't recognise a row against are simply left unmatched per the rule above.`;

export const PARSE_TOOL = {
  name: "submit_trading_list",
  description:
    "Return every priced line item found in this trading/supplier price list, matched into our catalogue vocabulary where possible.",
  input_schema: {
    type: "object" as const,
    properties: {
      lines: {
        type: "array",
        description: "One entry per priced row, in the document's original order.",
        items: {
          type: "object",
          properties: {
            raw: {
              type: "string",
              description: "The row's exact text as it appears in the document.",
            },
            description: {
              type: "string",
              description:
                "Clean one-line description for our quote — the catalogue's own wording when matched, otherwise the document's own wording with price/clutter removed.",
            },
            category: {
              type: "string",
              description:
                'The CATEGORY_KEY from the catalogue heading, e.g. "PPR_FITTING". Omit entirely if nothing matches confidently — never guess.',
            },
            productFamily: {
              type: "string",
              description: "Product family, copied verbatim from that category's items list. Omit if unmatched.",
            },
            size: {
              type: "string",
              description:
                "Size, copied verbatim from the catalogue's own sizes list — must be an EXACT catalogue size. Omit if unmatched or not stocked.",
            },
            spec: {
              type: "string",
              description: "Spec/class, copied verbatim from the catalogue. Omit if not stated or not offered.",
            },
            qty: { type: "number", description: "Quantity for this row. 1 if not stated." },
            unit: {
              type: "string",
              enum: ["MTR", "NOS", "LTR"],
              description: "Best guess at the selling unit.",
            },
            price: {
              type: "number",
              description:
                "The price stated in the document for this row, exactly as written — the per-unit rate, never an extended/line total. Required.",
            },
            note: {
              type: "string",
              description: "Anything the rep should know — e.g. an unclear unit, a suspect OCR read.",
            },
          },
          required: ["raw", "description", "qty", "price"],
        },
      },
      ignored: {
        type: "array",
        description: "Rows skipped as non-items — headers, terms, totals — briefly described.",
        items: { type: "string" },
      },
    },
    required: ["lines"],
  },
};
