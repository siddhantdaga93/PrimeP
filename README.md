# Prime Pipes — Quotation Generator

A single-page web app for building pipe quotations via cascading dropdowns, applying
per-category discounts, and producing a PDF that matches Prime Pipes' existing
quotation/proforma-invoice template. No backend, no database.

Built to the `CLAUDE_CODE_BUILD_SPEC.md` specification.

## Convenience features (beyond the spec)

- **Draft autosave** — the in-progress quote is saved to the browser continuously and
  restored on reload, so a refresh or accidental close never loses work.
- **Quote numbering** — an editable, auto-incrementing sequential number (per device),
  printed in the `Q N -- P I` slot. Format it however you like; the trailing number
  drives the next suggestion.
- **Customer memory** — every generated quote remembers the customer; typing a known
  name auto-fills the rest, and City/State autocomplete from past entries.
- **Duplicate-line guard** — adding an identical catalogue line asks for confirmation.

All of the above live in the browser's `localStorage`, so they are **per device** (not
shared across the team). Sharing them would require a small backend.

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173
```

```bash
npm run build    # type-check + production build into dist/
npm run test     # run the pricing unit tests (Vitest)
npm run preview  # preview the production build
```

## How pricing works (spec §3 — verified, do not change)

```
lengthFactor = (unit === "LENGTH") ? 6 : 1     # a pipe "length" is 6 metres
netBasic     = round( listPrice * lengthFactor * (1 - discount/100) )   # per unit, rounded FIRST
amount       = netBasic * qty                  # then multiplied by qty
subTotal     = sum(amount)
CGST = SGST  = round2(subTotal * 0.09)
grandTotal   = subTotal + CGST + SGST
```

The discount % is internal and is **never printed**. The five real-quote acceptance
rows from the spec are covered by unit tests in `src/lib/pricing.test.ts`.

### Schema v2 — extended catalog (DWC, ASTM, Casing, PPH, MDPE, compression fittings)

The price schema now carries two extra columns per row:
- `ODmm` — outer diameter, shown as a read-only reference next to the match (DWC, Casing).
- `PriceUnitBasis` — how the list price maps to a sellable unit: `PER_METER`,
  `PER_LENGTH_6M`, `PER_LENGTH_10FT`, or `PER_PIECE`. This replaced the old hardcoded
  "×6 for LENGTH" — Casing, for example, is priced **per whole 10ft length**, so its
  factor is 1, never 6.

Which dropdown fields a category needs (and in what order) is now data-driven —
see `src/data/categoryConfig.ts`. Adding a new category is a config entry, not a
code change. 12 categories were added this way: `ASTM`, `DWC_DRAIN`, `DWC_ELEC`,
`CASING`, `PPH`, `PPH_FITTING`, `PP_COMP_FITTING`, `MDPE_COMP_FITTING`, `MDPE_PIPE`,
`MDPE_SADDLE` (on top of the original 9). All 128 new rows are in
`src/data/prices.seed.csv` alongside the original 688, and the new pricing rows are
covered by tests in `src/lib/pricing.test.ts`.

## Where prices come from

The provided price list (688 rows) and config (signatories, freight, payment, terms)
are **bundled into the app** as seed data (`src/data/prices.seed.csv`,
`src/data/config.seed.csv`). This means the app works instantly, offline, with zero
setup — and a price-sheet outage can never stop a quote from being made.

### Optional: live Google Sheet

To let staff edit prices without touching code, publish a Google Sheet and point the
app at it:

1. Create a Sheet with two tabs, **Prices** and **Config**, with the same columns as
   the two seed CSVs. Seed them by importing those CSVs.
2. In the Sheet: **File → Share → Publish to web → Entire document → CSV**.
3. Copy the Sheet ID from its URL (`.../spreadsheets/d/<SHEET_ID>/edit`).
4. Create a `.env` file (see `.env.example`):
   ```
   VITE_SHEET_ID=your_sheet_id_here
   ```
5. Rebuild/redeploy.

Load behaviour when a Sheet is configured: **live Sheet → last-good cache → bundled
seed**. A badge in the header shows which source is in use, and a banner appears when
falling back to cache/seed.

## Deploy (Vercel)

Framework preset **Vite**, output directory `dist/`, build command `npm run build`.
No serverless functions or secrets are required (the published Sheet is public-read).
Add `VITE_SHEET_ID` as an environment variable only if you use the live Sheet.

## The logo

Drop the letterhead file at **`public/prime_logo.png`** and it will appear in the
printed header. Until then, a red "PRIME" placeholder box is shown (the app never
breaks on a missing logo).

## Generating a PDF

Fill customer + at least one line + choose a signatory, then **Generate quotation →**.
This opens a pixel-exact print preview; click **Print / Save as PDF** and use the
browser's "Save as PDF" destination. The layout is print-only CSS (A4 portrait, vector,
no app chrome), so it paginates cleanly for long quotes.

## Project structure

```
src/
  main.tsx, App.tsx
  data/    types.ts, sheet.ts (fetch + parse + cache), *.seed.csv
  lib/     pricing.ts (+ pricing.test.ts), format.ts, constants.ts
  components/  CustomerBlock, LineBuilder, LinesTable, DiscountPanel,
               TermsPanel, SignatorySelect, Totals, QuotationPrint
  state/   quoteReducer.ts
```

## Notes on the config seed

`config_for_google_sheet.csv` ships with `signatory,LALITHA` plus three
`<NAME N - TBD>` placeholder rows — replace those with the real authorised signatory
names (in the Sheet, or in the seed CSV). The signatory is a required field with no
default, so every quote is attributable to a named person.
