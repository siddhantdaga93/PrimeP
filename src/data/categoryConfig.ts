// Category configuration — SCHEMA_EXTENSION_v2.md §4.
// Each category declares which dropdown fields it needs (in order), what unit
// options it allows, and which fields (if any) are shown read-only for reference
// once a row is matched. LineBuilder renders exactly these — adding a category
// here needs no code change. Every field below must be verified against that
// category's actual source price list, never inherited from a similar-looking
// category (that's how ASTM ended up with a phantom LENGTH unit and a reversed
// pick order, and Casing silently lost its Nominal Dia column).
import type { LineUnit, PriceRow } from "./types";

export type DropdownField = "productFamily" | "sizeMM" | "sizeInch" | "spec" | "joint";

// Reference-only fields can include everything a dropdown can, plus odMM (which is
// never a pickable filter — just a number carried on the matched row), and the
// trading catalogue's std-packing columns (Packet/Box, either separately or as
// the single "packing" field that mirrors the source sheet's own STD. PACKING
// column — see referenceValue).
export type ReferenceField =
  | DropdownField
  | "odMM"
  | "standard"
  | "packet"
  | "box"
  | "packing";

// Which catalogue a category belongs to — PPF's own manufactured range, or a
// traded/resold brand (e.g. Spectra). Purely a browsing split (BrandTabs
// filters the Category dropdown by this); it's independent of the issuing
// Company on the printed quote (any company can in principle issue a traded
// line). Defaults to "PPF" so every pre-existing category needs no change.
export type BrandKey = "PPF" | "SPECTRA" | "PE_PP";

export type CategoryConfig = {
  category: string;
  label: string;
  brand?: BrandKey;
  // Which header the Category dropdown groups this under (see the
  // <optgroup> block in LineBuilder.tsx) — e.g. "HDPE" for both HDPE Pipe
  // and HDPE Electrofusion Fitting. Grouped by product-line/material family
  // as a rep would recognise it, not always by literal label prefix: PP
  // Service Saddle and PP Compression Fitting sit under "MDPE" because
  // that's the pipe system they're sold alongside, not because they're
  // MDPE material. Required on every entry rather than optional-with-a-
  // fallback, so a newly added category can't silently end up ungrouped.
  group: string;
  dropdowns: DropdownField[]; // ordered; each filters the price rows
  unitOptions: LineUnit[]; // e.g. ["MTR","LENGTH"] or ["NOS"] — verified per source list
  referenceFields: ReferenceField[]; // read-only, shown once matched, in order
  /**
   * Printed ahead of productFamily in defaultDescription — only for categories
   * whose own productFamily is a bare part name ("Coupler", "Elbow 45", "Brass
   * FTA") with nothing to say which pipe system it belongs to. The printed
   * quote is one flat list with no section headers to supply that context (see
   * defaultDescription), so on its own a line like "COUPLER 63MM" could be any
   * of several different fittings across categories — real collisions, not a
   * hypothetical: HDPE_EF_FITTING, PPR_FITTING and the Spectra *_FITTING
   * categories all have their own "Coupler"/"Elbow 45"/"Elbow 90"/"End Cap".
   * Left unset for every category whose productFamily already names the
   * system itself ("HDPE Pipe PE100", "PP Compression Fitting", "PPH End
   * Cap") — prepending one there would just repeat it.
   */
  descriptionPrefix?: string;
};

export const BRAND_OPTIONS: { key: BrandKey; label: string }[] = [
  { key: "PPF", label: "Prime" },
  { key: "SPECTRA", label: "Spectra" },
  { key: "PE_PP", label: "PP Fittings" },
];

export const CATEGORY_CONFIGS: CategoryConfig[] = [
  // --- Flanges & gaskets ---
  {
    category: "GI_FLANGE",
    label: "GI Flange",
    group: "Flanges & Gaskets",
    // GI FLANGE PRICE LIST (zinc coated). The sheet prices thickness in pairs
    // (9/10, 11/12); each thickness is its own pick so the quote can state
    // the one the customer gets. Thickness lives in `spec`.
    dropdowns: ["sizeMM", "spec"],
    unitOptions: ["NOS"],
    referenceFields: [],
  },
  {
    category: "RUBBER_GASKET",
    label: "Rubber Gasket",
    group: "Flanges & Gaskets",
    // RUBBER GASKET PRICE LIST (HSN 4016), all 3mm. Picked by size; OD (od_mm),
    // ID (`spec`) and thickness (`joint`) come with the row and print on the
    // line, OD first.
    dropdowns: ["sizeMM"],
    unitOptions: ["NOS"],
    referenceFields: ["odMM", "spec", "joint"],
  },
  // --- Original v1 categories ---
  {
    category: "HDPE",
    label: "HDPE Pipe",
    group: "HDPE",
    // Verified against "PRIME HDPE Pipes - PE100/PE80" price lists: Rs./mtr only,
    // no length convention. Family (PE80/PE100) picked first, then SDR/PN class,
    // then Size.
    dropdowns: ["productFamily", "spec", "sizeMM"],
    unitOptions: ["MTR"],
    referenceFields: [],
  },
  {
    category: "UGD_FOAM",
    label: "PVC-U UGD Foam Core Drain Pipe",
    group: "PVC",
    // Verified against "PRIME uPVC UGD Foam Core Drain Pipes AS PER IS:16098-Part
    // II": Rs./mtr only, no length convention. Spec/class (SN4/SN8 x
    // Pasting/Ring) picked first, then Size.
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["MTR"],
    referenceFields: [],
  },
  {
    category: "UGD_SOLID",
    label: "PVC-U UGD Solid Wall Drain Pipe",
    group: "PVC",
    // Verified against "PRIME uPVC UGD Solid Wall Drain Pipes AS PER IS:15328":
    // Rs./mtr only, no length convention. Spec/class (SN4/SN8 x Pasting/Ring)
    // picked first, then Size.
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["MTR"],
    referenceFields: [],
  },
  {
    category: "PVC_AGRI",
    label: "PVC Pipe",
    group: "PVC",
    // Verified against "PRIME PVC Agri Pipes as Per IS:4985": Rs./mtr only, no
    // length convention. Spec/class (Kg rating x Pasting/Ring) picked first,
    // then Size.
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["MTR"],
    referenceFields: [],
  },
  {
    category: "PPR",
    label: "PPR-C Pipe",
    group: "PPR",
    // Verified against the PPR price list: Rs./mtr only, no length convention.
    // Colour is only a real pick for "PPR Thermo FR" (Green/Blue, same
    // price) — every other family has a single Joint value ("") and the
    // field auto-selects with nothing to choose, same as any other
    // single-option dropdown in this app.
    dropdowns: ["productFamily", "sizeMM", "spec", "joint"],
    unitOptions: ["MTR"],
    referenceFields: [],
  },
  {
    category: "PPR_FITTING",
    label: "PPR Fitting",
    group: "PPR",
    // Colour (Green/Blue, same price on every item) added as a pick across
    // the whole range rather than per item — the source doesn't call any one
    // fitting out as colour-restricted.
    dropdowns: ["productFamily", "sizeMM", "joint"],
    unitOptions: ["NOS"],
    referenceFields: [],
    descriptionPrefix: "PPR",
  },
  {
    category: "PPR_THREADED",
    label: "PPR Threaded Fitting",
    group: "PPR",
    // Verified against the PPR Threaded Fittings price list: there is no
    // separate spec/class — just a size, shown as "mm x inch" (e.g.
    // "20mm x 1/2""), since one mm size can pair with more than one thread
    // size (25mm pairs with both 1/2" and 3/4"). Stored as one descriptive
    // SizeInch string, SizeMM left at 0 — same item-style pattern as
    // MDPE_SADDLE / the Spectra *_FITTING categories.
    // Colour (Green/Blue, same price either way) added across the whole
    // range, same reasoning as PPR_FITTING — every PPR category gets the
    // pick, not just the ones the source sheet happened to call out.
    dropdowns: ["productFamily", "sizeInch", "joint"],
    unitOptions: ["NOS"],
    referenceFields: [],
    descriptionPrefix: "PPR",
  },
  {
    category: "PPR_REDUCING",
    label: "PPR Reducing Fitting",
    group: "PPR",
    // Verified against the PPR Reducing Fitting price list: there is no
    // separate spec/class — just a compound size (e.g. "25 x 20mm"), stored
    // as one descriptive SizeInch string, SizeMM left at 0 — same item-style
    // pattern as PPR_THREADED. Colour (Green/Blue) added across the whole
    // range, same as PPR_THREADED above.
    dropdowns: ["productFamily", "sizeInch", "joint"],
    unitOptions: ["NOS"],
    referenceFields: [],
    descriptionPrefix: "PPR",
  },
  {
    category: "PPR_SADDLE",
    label: "PPR Weld Saddle",
    group: "PPR",
    // Verified against the PPR Threaded Weld Saddle price list: same
    // "mm x inch" size format as PPR_THREADED (e.g. "63mm x 1/2""), no
    // separate spec/class. Colour (Green/Blue) added across the whole range,
    // same as PPR_THREADED above. Stored as one descriptive SizeInch string,
    // SizeMM left at 0.
    dropdowns: ["productFamily", "sizeInch", "joint"],
    unitOptions: ["NOS"],
    referenceFields: [],
    descriptionPrefix: "PPR",
  },
  {
    category: "PPR_BALL_VALVE",
    label: "PPR Ball Valve",
    group: "PPR",
    // Never in the catalogue before — added from a photographed PPR Ball
    // Valve price sheet (20/25/32/40/50/63mm, Rs 197-1565/piece). The
    // sheet's own size column reads 20/25/32/40/50/"53" — every other PPR
    // size list in this catalogue runs 20/25/32/40/50/63, so 53 was treated
    // as a misread of 63 (confirmed with the owner). No Colour split, unlike
    // the rest of PPR — the sheet has no colour column, same as how the
    // Spectra ranges' own plain "Ball Valve" items carry no colour either.
    dropdowns: ["sizeMM"],
    unitOptions: ["NOS"],
    referenceFields: [],
    descriptionPrefix: "PPR",
  },

  // --- Schema v2 new categories ---
  {
    category: "ASTM",
    label: "uPVC ASTM D",
    group: "PVC",
    // Verified against "PRIME uPVC ASTM D PL.pdf": a Size(inch) × SCH(40/80) matrix,
    // quoted Rs./mtr ONLY — no length-quoting convention for this list.
    dropdowns: ["spec", "sizeInch"], // SCH picked first, then Size
    unitOptions: ["MTR"],
    referenceFields: [],
  },
  {
    category: "DWC_DRAIN",
    label: "DWC Pipe",
    group: "DWC",
    // Verified against "DWC PL 01 07 2022.pdf": quoted Rs./mtr only, no length
    // convention. Spec (SN4/SN8) picked first, then ID; OD is reference-only.
    // Label and productFamily were "DWC Drainage Pipe" — shortened so the
    // printed description reads "DWC Pipe ID 170MM ...", the wording this
    // category is actually quoted under.
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["MTR"],
    referenceFields: ["odMM"],
  },
  {
    category: "DWC_ELEC",
    label: "DWC Electrical Pipe",
    group: "DWC",
    // ID and OD both print on the line (defaultDescription special-cases this
    // category, same as DWC_DRAIN) — a customer's PO for conduit states both.
    // The category picker keeps "Electrical" (a rep needs it to tell this
    // apart from plain DWC_DRAIN in the dropdown) but the row's own
    // ProductFamily is just "DWC Pipe" — same shortening DWC_DRAIN already
    // had — so the printed line doesn't carry the word at all: "DWC PIPE ID
    // 32MM OD 40MM IS 16025 Part 24", not "DWC ELECTRICAL PIPE ...".
    dropdowns: ["sizeMM"],
    unitOptions: ["MTR"],
    referenceFields: ["odMM"],
  },
  {
    category: "CASING",
    label: "uPVC Threaded Casing",
    group: "PVC",
    // Verified against "PRIME uPVC Casing pipe Price List...pdf": table columns are
    // Size(inch) | Nominal Dia(DN) | OD(mm) | CS rate | CM rate. The rep picks by
    // Nominal Dia (the technical spec on a PO); Size-in-Inches and OD both show as
    // reference once matched.
    dropdowns: ["sizeMM", "spec"], // Nominal Dia (DN) first, then CS/CM class
    unitOptions: ["LENGTH"],
    referenceFields: ["sizeInch", "odMM"],
  },
  {
    category: "PPH",
    label: "PPH Pipe",
    group: "PPH",
    // Verified against the PPH price list: Rs./mtr only, no length convention.
    // Spec/class (PN10/16/20) picked first, then Size.
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["MTR"],
    referenceFields: [],
  },
  {
    category: "PPH_FITTING",
    label: "PPH Fitting",
    group: "PPH",
    dropdowns: ["productFamily", "sizeMM"],
    unitOptions: ["NOS"],
    referenceFields: [],
  },
  {
    category: "PP_COMP_FITTING",
    label: "PP Compression Fitting",
    group: "MDPE",
    dropdowns: ["sizeInch"],
    unitOptions: ["NOS"],
    referenceFields: [],
  },
  {
    category: "MDPE_PIPE",
    label: "MDPE Pipe PE80",
    group: "MDPE",
    // Verified against "RISHI MDPE PIPES - PE 80" (ISO 4427-2, w.e.f
    // 01.09.2026): Rs./mtr only, no length convention. Spec/class
    // (PN10/SDR13.6, PN12.5/SDR11, PN16/SDR9) picked first, then Size — 20mm
    // has no PN10 option, the source marks that cell "**".
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["MTR"],
    referenceFields: [],
  },
  {
    category: "MDPE_SADDLE",
    label: "PP Saddle",
    group: "MDPE",
    // Verified against "PRIME PP SADDLES PRICE LIST AS ON 01.08.2023": Item ->
    // Type (Plastic/SS304/Brass Thread) -> Size, each size sold in both 1/2"
    // and 3/4" thread. Colour ("BLUE") is its own column in the source,
    // constant across every row — stored in Joint and shown as a reference,
    // not a pickable field. Replaces the older "PP Service Saddle" list
    // (Plastic/Brass only, BLUE/BLACK, sizes 40-200mm 1/2" only) outright —
    // the two lists don't share a size or type in common.
    dropdowns: ["productFamily", "spec", "sizeInch"],
    unitOptions: ["NOS"],
    referenceFields: ["joint"],
  },
  {
    category: "HDPE_PLB",
    label: "HDPE PLB Pipe",
    group: "HDPE",
    // Verified against the handwritten "HDPE PLB Pipes" price note (rates
    // given 14.04.2022): the source's own SIZE column is ID/OD, but unlike
    // DWC_DRAIN this pipe is bought and specified by OD — same convention as
    // plain HDPE pipe (whose own sizeMM already means OD). sizeMM/odMM were
    // swapped at the data layer (20260922100000_hdpe_plb_pick_by_od.sql) so
    // sizeMM is OD, the pick, and odMM is ID, reference-only — dropdowns and
    // referenceFields below name the same fields as before the swap; only
    // which physical dimension lives in which column changed. Roll length is
    // reference-only, carried in Packet — it varies by size (500m for
    // 26/33mm ID, 300m for 42mm ID, 200m for 50mm ID) so it isn't a constant
    // worth a comment, but it isn't picked on either. Ships in
    // Orange/Blue/Green at one price across colours, but a rep still has to
    // tell the customer which one they're getting — Colour is a real pick
    // (like Rope), just not a priced one.
    dropdowns: ["sizeMM", "spec", "joint"],
    unitOptions: ["MTR"],
    referenceFields: ["odMM", "packet"],
  },

  {
    category: "HDPE_EF_FITTING",
    label: "HDPE Electrofusion Fitting",
    group: "HDPE",
    // Verified against "PRIME ELECTROFUSION FITTINGS PRICE LIST AS ON
    // 12.06.2026": one flat Item dropdown (Electrofusion Saddle, Tapping
    // Saddle, Coupler, Elbow 90, Elbow 45, Stub End, End Cap, Electrofusion
    // Reducer — matches the source table's own columns, plain names with no
    // degree symbol, same convention as PPR_FITTING's "Elbow 45"/"Elbow 90"),
    // then a Spec level for the two items that actually vary by outlet/clamp
    // (Saddle: with/without bottom clamp x 1/2"(20mm)/3/4"(25mm) outlet —
    // the source table pairs inch and mm for this one; Tapping Saddle:
    // 20/25/32mm outlet, mm only, no inch pairing in the source) — empty for
    // the rest, which LineBuilder already renders as a disabled "Standard"
    // field with nothing to pick. Size is sizeInch, not sizeMM: Electrofusion
    // Reducer was originally its own category for exactly this reason (a
    // reducer is a genuine two-size fitting, e.g. "160 x 140mm", that can't
    // sit on a single sizeMM axis) but merged in here, so every row —
    // including the single-size items — now keys on a descriptive sizeInch
    // string instead: "63 MM / 2"" for a plain size (baked in manually,
    // rather than relying on sizeMM's automatic inch-decoration in
    // LineBuilder's optionLabel, which only fires when sizeMM is itself the
    // active dropdown field), "160 x 140mm" for a reducer. sizeMM is still
    // populated on every non-reducer row (defaultDescription prints it
    // regardless of which field is the picker), so the printed line is
    // unaffected. Verified the size dropdown still sorts correctly under
    // sizeInch's number-extraction sort (sizeNumbers in resolve.ts) — inch is
    // a strictly increasing function of mm across this whole list, so eg.
    // "20 MM / 1/2"" (0.5) sorts before "63 MM / 2"" (2) exactly as it would
    // by raw mm. The source table's smallest two mainline sizes (1/2"/20mm,
    // 3/4"/25mm) are blank for every item except Coupler's 20mm row and
    // aren't fabricated here. "Electrofusion Reducer Tee" is a column header
    // on the source sheet with every price blank — not added; add it once
    // real prices exist rather than guessing at them.
    dropdowns: ["productFamily", "spec", "sizeInch"],
    unitOptions: ["NOS"],
    referenceFields: [],
    descriptionPrefix: "HDPE Electrofusion",
  },

  // --- Spectra (traded brand) ---
  {
    category: "SPECTRA_CPVC_PIPE",
    label: "CPVC Pipe",
    group: "CPVC",
    brand: "SPECTRA",
    // Verified against the Spectra CPVC Pipes price list: Rate is per PIECE (a
    // fixed 3m or 5m length, confirmed by the ratio between each size's 3MTR
    // and 5MTR rate tracking 3:5, and by the "Pc/Bundle" packing column) — not
    // a running-metre rate. SDR class + length picked together as one Spec
    // value (no real source table splits them further), then Size.
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["NOS"],
    referenceFields: [],
  },
  {
    category: "SPECTRA_CPVC_FITTING",
    label: "CPVC Fitting",
    group: "CPVC",
    brand: "SPECTRA",
    // Verified against the Spectra CPVC Fittings price list (Elbow 90/45, Tee,
    // Coupler, End Cap, Union, Tank Connectors, FTA, MTA, Cross Tee, Metal
    // Clamp, the Brass-insert range, Reducer/Reducing Bush/Reducing Tee,
    // Transition Bush, Step Over Bend, Long Bend, Ball Valve, Non-Return/
    // Concealed Valve, End Plug, Teflon Tape, Mixer Holder, Solvent — all one
    // flat trading list, one Item dropdown). Size varies in shape per item
    // (single, e.g. 3/4"/20mm; reducing, e.g. 1"x3/4"/25x20mm; or non-pipe,
    // e.g. Solvent's 59/118/237ml) so it's stored as one descriptive SizeInch
    // string showing both inch and mm together, with SizeMM left at 0 — same
    // pattern as MDPE_SADDLE's item-style rows. Packing is reference-only
    // (never affects pricing).
    //
    // Spec carries Moulded/Fabricated, which the source marks as an "(M)"/"(F)"
    // suffix on the size of Long Bend and Step Over Bend only (its own footnote
    // spells the two out). That used to be glued inside the inch alias —
    // '3/4(M)" (20mm)' — which printed on the quote with the mark in the middle
    // of the size. Empty for every other item, which LineBuilder renders as a
    // disabled field, same as HDPE_EF_FITTING's specless items.
    dropdowns: ["productFamily", "spec", "sizeInch"],
    unitOptions: ["NOS"],
    referenceFields: ["packing"],
    descriptionPrefix: "CPVC",
  },
  {
    category: "SPECTRA_UPVC_PIPE",
    label: "UPVC Pipe",
    group: "UPVC",
    brand: "SPECTRA",
    // Verified against the Spectra UPVC Pipes price list (SCH-40/SCH-80/
    // Plumbing, each in 3MTR and 6MTR): Rate is per PIECE, confirmed by the
    // exact 3MTR:6MTR = 1:2 ratio on every row. Spec+length picked together as
    // one value, then Size. The Plumbing table genuinely only has 3 sizes
    // (1/2",3/4",1") — confirmed with the source, not a cut-off screenshot.
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["NOS"],
    referenceFields: [],
  },
  {
    category: "SPECTRA_UPVC_FITTING",
    label: "UPVC Fitting",
    group: "UPVC",
    brand: "SPECTRA",
    // Verified against the Spectra UPVC Fittings price list — same flat
    // one-Item-dropdown structure as SPECTRA_CPVC_FITTING (Elbow 90/45, Tee,
    // Coupler, End Cap, End Plug, Tank Connectors, Union, Concealed Valve,
    // FTA, MTA, Cross Tee, the Brass-insert range, Solvent, Reducer/Reducing
    // Tee/Reducing Bush, Long Bend, Step Over Bend, Ball Valve, Metal Clamp,
    // Non-Return Valve). Size stored as one descriptive SizeInch string
    // (inch and mm together); Packing reference-only. Spec carries
    // Moulded/Fabricated for Long Bend and Step Over Bend — see
    // SPECTRA_CPVC_FITTING, which has the same "(M)"/"(F)" marking.
    dropdowns: ["productFamily", "spec", "sizeInch"],
    unitOptions: ["NOS"],
    referenceFields: ["packing"],
    descriptionPrefix: "UPVC",
  },
  {
    category: "SPECTRA_SWR_PIPE",
    label: "SWR Pipe",
    group: "SWR",
    brand: "SPECTRA",
    // Verified against the Spectra SWR Pipes (Ring Socket + Pasting Socket)
    // price lists: Rate is per PIECE, confirmed by the exact 3MTR:6MTR = 1:2
    // ratio on every row. Ring Socket comes in Single/Double socket x Type
    // A/B; Pasting Socket only in Plain socket x Type A/B — all folded into
    // one Spec value together with length, then Size (75/90/110/160mm).
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["NOS"],
    referenceFields: [],
  },
  {
    category: "SPECTRA_SWR_FITTING",
    label: "SWR Fitting",
    group: "SWR",
    brand: "SPECTRA",
    // Verified against the Spectra SWR Ring Socket Fittings + Pasting Socket
    // Fittings price lists. Same flat one-Item-dropdown structure as the
    // other *_FITTING categories, but Ring and Pasting are genuinely
    // different product ranges here (not just a joint variant of the same
    // item — e.g. Duo-Rings/Rubber Lubricant only exist for Ring Socket;
    // Nahani/P/S/Multi-Floor/Q Trap, Vent Cowl, Round Jali, Door Cap, Back
    // Flow Valve, PVC Solvent only for Pasting Socket). Which sheet a row came
    // from lives in Spec, as its own Socket pick — it used to be suffixed onto
    // the item name ("Coupler (Ring Socket)"), which listed all 11 shared
    // fittings twice and made the Item dropdown 37 entries long. Every row
    // carries one, including the items unique to a single sheet: a rep quoting
    // a Nahani Trap still needs "Pasting Socket" on the line, and a
    // single-option dropdown auto-selects with nothing to pick.
    dropdowns: ["productFamily", "spec", "sizeInch"],
    unitOptions: ["NOS"],
    referenceFields: ["packing"],
    descriptionPrefix: "SWR",
  },
  {
    category: "SPECTRA_PVC_PIPE",
    label: "PVC Pipe",
    group: "PVC",
    brand: "SPECTRA",
    // Verified against the Spectra "PVC PIPES" class table (Class 1–5,
    // Plumbing, Cold Water SDR11 — Non-ISI has zero populated rows in this
    // table, confirmed with the user). No length/packing column is stated
    // anywhere, so it's Rs./metre (PER_METER), same convention as the
    // original PPF PVC Agri Pipe list. Class picked as one Spec value, then
    // Size (Cold Water only spans 3/4"–4", the range it's actually sold in).
    dropdowns: ["spec", "sizeMM"],
    unitOptions: ["MTR"],
    referenceFields: [],
  },
  {
    category: "SPECTRA_PVC_FITTING",
    label: "PVC Fitting",
    group: "PVC",
    brand: "SPECTRA",
    // Verified against the Spectra PVC Fittings + PVC Fabricated Fittings
    // price lists — same flat one-Item-dropdown structure as the other
    // *_FITTING categories, plus a Class pick. The source names each table by
    // item *and* class together — "ELBOW HW", "ELBOW PN6", "ELBOW PN4",
    // "ELBOW LW", and separately "COUPLER 4KG"/"BEND 6KG"/... under its own
    // PVC FABRICATED FITTINGS banner. Entered verbatim that made 41 items with
    // Elbow appearing four times and Coupler four times, so the class moved
    // into Spec: "HW (Heavy)"/"PN6 (6KG)"/"PN4 (4KG)"/"LW (Light)" for the
    // pressure range, "Moulded" vs "Fabricated 4KG/6KG/10KG" for the two
    // ranges that genuinely collide (a moulded and a fabricated Coupler exist
    // at the same size). Both spellings print on the line — the source's own
    // wording and the KG rating a rep quotes in.
    // Size stored as one descriptive SizeInch string; Packing reference-only.
    dropdowns: ["productFamily", "spec", "sizeInch"],
    unitOptions: ["NOS"],
    referenceFields: ["packing"],
    descriptionPrefix: "PVC",
  },
  // --- PE/PP compression fittings (traded, own catalogue tab) ---
  {
    category: "PE_PP_FITTING",
    label: "PP Compression Fitting",
    group: "PP Fittings",
    brand: "PE_PP",
    // Verified against the "PE/PP Fitting PL" price list: one flat range of
    // compression fittings for PE pipe, each row named by size AS PRINTED —
    // "20mm x 1/2"" for the straight range (Coupler/Elbow 90/Equal Tee/End
    // Cap, where the inch figure is just the pipe's nominal-bore equivalent,
    // nothing is actually threaded), and the same "mm x inch" shape for the
    // genuinely-threaded range (Male/Female Thread Adapter, Elbow/Tee with a
    // threaded male offtake) where one mm size legitimately pairs with more
    // than one thread size (25mm pairs with 1/2", 3/4" and 1") — same
    // item-style pattern as PPR_THREADED. Several thread-size combinations
    // the source prints for one item aren't offered for another at the same
    // mm size (e.g. no 75mm x 2" Elbow-with-offtake) — those combinations
    // are simply absent as rows, never a 0 or blank price. Reducer is its
    // own item, sized "base x outlet" in plain mm like PPR_REDUCING ("20 x
    // 25mm"), not a thread size.
    dropdowns: ["productFamily", "sizeInch"],
    unitOptions: ["NOS"],
    referenceFields: [],
    // Every line reads "PP COMPRESSION COUPLER 20MM X 1/2"", "PP COMPRESSION
    // ELBOW 90 …" — the part names alone ("Coupler", "Elbow 90") say nothing
    // about the system, and collide with the PPR, HDPE and Spectra ranges.
    descriptionPrefix: "PP Compression",
  },
];

const CONFIG_BY_CATEGORY = new Map(CATEGORY_CONFIGS.map((c) => [c.category, c]));

export function getCategoryConfig(category: string): CategoryConfig | undefined {
  return CONFIG_BY_CATEGORY.get(category);
}

export function categoryLabel(category: string): string {
  return CONFIG_BY_CATEGORY.get(category)?.label ?? category;
}

const BRAND_NAME: Record<BrandKey, string> = { PPF: "Prime", SPECTRA: "Spectra", PE_PP: "PP" };

/**
 * A category's label, with its brand added when another brand has a category
 * of the same name — "PVC Pipe (Prime)" vs "PVC Pipe (Spectra)" — for lists
 * that name categories side by side (filter, Discount by category).
 */
export function categoryListLabel(category: string): string {
  // Custom and trading lines all share this category (CUSTOM_SECTION_ID).
  if (category === "CUSTOM") return "Custom / additional items";
  const cfg = CONFIG_BY_CATEGORY.get(category);
  if (!cfg) return category;
  const shared = [...CONFIG_BY_CATEGORY.values()].some(
    (c) =>
      c.category !== cfg.category && c.label === cfg.label && (c.brand ?? "PPF") !== (cfg.brand ?? "PPF")
  );
  return shared ? `${cfg.label} (${BRAND_NAME[cfg.brand ?? "PPF"]})` : cfg.label;
}

export function categoryBrand(category: string): BrandKey {
  return CONFIG_BY_CATEGORY.get(category)?.brand ?? "PPF";
}

/** The Category dropdown's group header for this category — see CategoryConfig.group. */
export function categoryGroup(category: string): string {
  return CONFIG_BY_CATEGORY.get(category)?.group ?? category;
}

/** Field getter that copes with sizeMM being numeric while the rest are strings. */
export function fieldValue(row: PriceRow, field: DropdownField): string {
  return field === "sizeMM" ? String(row.sizeMM) : row[field] ?? "";
}

const REFERENCE_LABELS: Record<ReferenceField, string> = {
  productFamily: "Product type",
  sizeMM: "Nominal Dia",
  sizeInch: "Size",
  spec: "Spec",
  joint: "Joint",
  odMM: "OD",
  standard: "Standard",
  packet: "Packet",
  box: "Box",
  packing: "Packing",
};

// A few categories repurpose a generic field for something more specific.
const REFERENCE_LABEL_OVERRIDES: Record<string, string> = {
  "RUBBER_GASKET:spec": "ID",
  "RUBBER_GASKET:joint": "Thickness",
  "MDPE_SADDLE:joint": "Colour",
  "HDPE_PLB:packet": "Roll length",
  // Post-swap (see the HDPE_PLB category entry above), odMM holds the ID —
  // the generic "OD" label would be exactly backwards for this one category.
  "HDPE_PLB:odMM": "ID",
};

export function referenceLabel(category: string, field: ReferenceField): string {
  return REFERENCE_LABEL_OVERRIDES[`${category}:${field}`] ?? REFERENCE_LABELS[field];
}

/** Read-only display value for a reference field on a matched row. */
export function referenceValue(row: PriceRow, field: ReferenceField): string {
  switch (field) {
    case "sizeMM":
      return row.sizeMM > 0 ? `${row.sizeMM}mm` : "";
    case "odMM":
      return row.odMM ? `${row.odMM}mm` : "";
    // One field for what the source sheets print as a single STD. PACKING
    // column, rather than the two chips ("Packet: 4x4", "Box: 16") it used to
    // be — Box is a piece count, not a number of boxes, and reading the pair
    // side by side is what makes that obvious: "4x4 / 16 per box".
    case "packing": {
      const packet = row.packet?.trim() ?? "";
      const box = row.box?.trim() ?? "";
      if (packet && box) return `${packet} / ${box} per box`;
      if (box) return `${box} per box`;
      return packet;
    }
    default:
      return row[field] ?? "";
  }
}
