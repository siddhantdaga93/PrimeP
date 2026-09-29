import { useEffect, useMemo, useState } from "react";
import type { PriceRow, LineItem, LineUnit } from "../data/types";
import {
  categoryBrand,
  categoryGroup,
  categoryLabel,
  fieldValue,
  getCategoryConfig,
  referenceLabel,
  referenceValue,
  type BrandKey,
  type DropdownField,
} from "../data/categoryConfig";
import { netBasic, coerceQty } from "../lib/pricing";
import { money } from "../lib/format";
import { compareLabelsNaturally, compareSizesInOrder } from "../lib/resolve";

type Props = {
  prices: PriceRow[];
  brand: BrandKey;
  onAdd: (row: PriceRow, unit: LineItem["unit"], qty: number) => void;
  onAddCustom: () => void;
};

const STD = "(standard)";

// Every category needs 1-4 dropdown fields (verified against categoryConfig.ts;
// PPR is the one category needing all 4, since it adds a Colour pick to its
// existing Product type/Size/Spec). Always reserving all 4 slots — blank until
// a category fills them — means the card is always Category + 4 slots + Unit +
// Qty = 7 cells, whatever category is chosen. Without this, the card's height
// (and everything below it) changed size every time a different category was
// picked, e.g. jumping from one row to two.
const MAX_DROPDOWN_SLOTS = 4;

const DEFAULT_FIELD_LABELS: Record<DropdownField, string> = {
  productFamily: "Product type",
  sizeMM: "Size",
  sizeInch: "Size",
  spec: "Spec / class",
  joint: "Type",
};

// A few categories need a friendlier label than the generic per-field default.
const FIELD_LABEL_OVERRIDES: Record<string, string> = {
  "PP_COMP_FITTING:sizeInch": "Item",
  "MDPE_SADDLE:productFamily": "Item",
  "MDPE_SADDLE:spec": "Type",
  "MDPE_SADDLE:sizeInch": "Size",
  "CASING:sizeMM": "Nominal Dia (DN)",
  "CASING:spec": "Class",
  "ASTM:sizeInch": "Size (inch)",
  "ASTM:spec": "SCH",
  "DWC_DRAIN:sizeMM": "ID",
  "DWC_ELEC:sizeMM": "ID",
  "PPH:spec": "Spec / class",
  "SPECTRA_CPVC_FITTING:productFamily": "Item",
  "SPECTRA_UPVC_FITTING:productFamily": "Item",
  "SPECTRA_SWR_FITTING:productFamily": "Item",
  "SPECTRA_PVC_FITTING:productFamily": "Item",
  // Each Spectra fitting range splits its items on something different, and
  // the generic "Spec / class" fits none of them well enough for a rep
  // skimming the row: PVC is a pressure class, SWR is which of the two sheets
  // (and therefore which pipe) the fitting belongs to, CPVC/UPVC is whether
  // it's moulded or fabricated.
  "SPECTRA_PVC_FITTING:spec": "Class",
  "SPECTRA_SWR_FITTING:spec": "Socket",
  "SPECTRA_CPVC_FITTING:spec": "Type",
  "SPECTRA_UPVC_FITTING:spec": "Type",
  "PPR:joint": "Colour",
  "PPR_FITTING:joint": "Colour",
  "PPR_THREADED:joint": "Colour",
  "PPR_REDUCING:joint": "Colour",
  "PPR_SADDLE:joint": "Colour",
  "HDPE_PLB:sizeMM": "OD",
  "HDPE_PLB:spec": "Rope",
  "HDPE_PLB:joint": "Colour",
  "GI_FLANGE:spec": "Thickness",
};

function fieldLabel(category: string, field: DropdownField): string {
  return FIELD_LABEL_OVERRIDES[`${category}:${field}`] ?? DEFAULT_FIELD_LABELS[field];
}

function distinct<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

// Whenever a sizeMM option's rows also carry a (single, consistent) inch size,
// show it alongside — e.g. "20 MM / 1/2"" — so the rep doesn't have to guess.
//
// The same decoration applies when sizeInch is itself the active dropdown
// field (HDPE_EF_FITTING, after Electrofusion Reducer folded in: a reducer
// genuinely needs sizeInch as its size axis, e.g. "160 x 140mm", so the
// whole category picks by sizeInch — but its single-size items, e.g. a plain
// Coupler, still carry a real sizeMM and shouldn't lose the "63 MM / ..."
// framing just because sizeMM isn't the picker here). Deliberately keyed off
// the matched rows actually having a *consistent, nonzero* sizeMM, so a
// reducer's compound sizeInch (sizeMM always 0) falls through to the plain
// value untouched — this can't affect any pre-existing sizeInch-keyed
// category (MDPE_SADDLE, PPR_REDUCING, the Spectra reducing fittings, ...),
// since none of them ever populate sizeMM on a sizeInch-keyed row.
function optionLabel(field: DropdownField, value: string, rowsAtThisLevel: PriceRow[]): string {
  if (field === "sizeMM") {
    // sizeMM = 0 means there's no size to pick at all (e.g. PPR_FITTING's
    // "Welding Machine", which sits in a sizeMM-keyed category solely
    // because everything else in it is) — "0 MM" would read as a real size.
    if (value === "0") return STD;
    const inches = distinct(
      rowsAtThisLevel.filter((r) => String(r.sizeMM) === value && r.sizeInch).map((r) => r.sizeInch)
    );
    const suffix = inches.length === 1 ? ` / ${inches[0]}` : "";
    return `${value} MM${suffix}`;
  }
  if (field === "sizeInch") {
    const mms = distinct(
      rowsAtThisLevel.filter((r) => r.sizeInch === value && r.sizeMM > 0).map((r) => r.sizeMM)
    );
    if (mms.length === 1) return `${mms[0]} MM / ${value}`;
  }
  return value || STD;
}

export default function LineBuilder({ prices, brand, onAdd, onAddCustom }: Props) {
  const [category, setCategory] = useState("");
  const [selections, setSelections] = useState<Partial<Record<DropdownField, string>>>(
    {}
  );
  const [unit, setUnit] = useState<LineUnit>("MTR");
  const [qty, setQty] = useState("1");

  const config = category ? getCategoryConfig(category) : undefined;
  const dropdowns = useMemo(() => config?.dropdowns ?? [], [config]);

  // Grouped under an <optgroup> per product-line/material family (see
  // CategoryConfig.group) rather than one flat list — with ~19 PPF categories
  // alone, a flat alphabetical-by-label list already clustered same-family
  // entries together (every "PPR ..." next to each other) but still made a
  // rep scan past every PPR entry to find, say, "PPH Pipe" sitting right in
  // the middle of them. Groups and the categories within each are both
  // alphabetical — by group name, and by the label the rep actually reads
  // (not the internal code) respectively.
  const categoryGroups = useMemo(() => {
    const cats = distinct(prices.map((p) => p.category)).filter(
      (c) => categoryBrand(c) === brand
    );
    const byGroup = new Map<string, string[]>();
    for (const c of cats) {
      const group = categoryGroup(c);
      const list = byGroup.get(group);
      if (list) list.push(c);
      else byGroup.set(group, [c]);
    }
    return Array.from(byGroup.entries())
      .map(([group, groupCats]) => ({
        group,
        categories: groupCats.sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b))),
      }))
      .sort((a, b) => a.group.localeCompare(b.group));
  }, [prices, brand]);

  // Switching catalogues clears any in-progress selection from the other one
  // (already-added lines are untouched — this only resets the picker).
  useEffect(() => {
    setCategory("");
    setSelections({});
    setUnit("MTR");
    setQty("1");
  }, [brand]);

  // For each declared dropdown field, the options available given category + every
  // prior field's current selection (cascading, same mechanism for every category).
  // `rows` is the candidate set at that level (before this field's own selection is
  // applied) — used to decorate sizeMM options with their inch equivalent, if any.
  const dropdownOptions = useMemo(() => {
    if (!category)
      return [] as { field: DropdownField; options: string[]; rows: PriceRow[] }[];
    const results: { field: DropdownField; options: string[]; rows: PriceRow[] }[] = [];
    let filtered = prices.filter((p) => p.category === category);
    for (const field of dropdowns) {
      let opts = distinct(filtered.map((p) => fieldValue(p, field)));
      if (field === "productFamily" || field === "spec") {
        // Alphabetical by default, every category — catalogue order (the order
        // a price sheet's columns happened to be entered in) isn't something a
        // rep can predict, so it just costs them time hunting for an item.
        // compareLabelsNaturally (resolve.ts) treats embedded numbers by
        // value, not by character, so "PN9" sorts before "PN10" and "SDR11"
        // before "SDR13.5" instead of the other way around.
        opts = opts.sort(compareLabelsNaturally);
      } else if (field === "sizeMM") {
        opts = opts.sort((a, b) => Number(a) - Number(b));
      } else if (field === "sizeInch") {
        // Every sizeInch dropdown sorts by the size AS WRITTEN, left to right,
        // number by number — always ascending. A single size ('1-1/4"') just
        // reads its own value. A compound "BASE x OUTLET" size (PPR Reducing
        // Fitting's "75 x 20mm", PPR Weld Saddle's "63mm x 1/2\"", PP
        // Compression Fitting's "20mm x 1/2\"" — every one of them
        // bigger-pipe-first) reads the pipe size first, the number a rep is
        // actually starting from, then the outlet size as the tiebreaker
        // ("40 x 20mm" before "40 x 25mm"). The previous rule
        // (sizeNumbers()[0], the SMALLEST number anywhere in the string)
        // happened to agree for a plain size, but for a compound one it
        // silently picked the smaller half of the pair instead — grouping
        // every fitting by outlet size, so a 75mm and a 110mm reducer only
        // ever sat together by coincidence of sharing a 20mm outlet, and a
        // not-yet-split combined size ("75 x 20/25/32mm") read as fraction
        // 20/25 = 0.8 and jumped to the very top of the list.
        // compareSizesInOrder() (resolve.ts) never reorders — it's the fix.
        opts = opts.sort(compareSizesInOrder);
      }
      results.push({ field, options: opts, rows: filtered });
      const val = selections[field];
      // undefined = not chosen yet; "" is a real choice (see the disabled-check
      // comment below) and must still narrow the next field's candidate rows.
      if (val !== undefined) filtered = filtered.filter((p) => fieldValue(p, field) === val);
    }
    return results;
  }, [prices, category, dropdowns, selections]);

  // Once every dropdown has a value, this narrows to exactly one price row.
  const matched = useMemo(() => {
    if (!category) return undefined;
    let filtered = prices.filter((p) => p.category === category);
    for (const field of dropdowns) {
      const val = selections[field];
      if (val !== undefined) filtered = filtered.filter((p) => fieldValue(p, field) === val);
    }
    return filtered.length === 1 ? filtered[0] : undefined;
  }, [prices, category, dropdowns, selections]);

  // Auto-select the only option at each level so the sales team doesn't have to
  // open a dropdown that has a single choice — cascades one level per render.
  useEffect(() => {
    for (const { field, options } of dropdownOptions) {
      const current = selections[field];
      // undefined means "not yet chosen" — not falsy. A field whose only
      // legitimate value IS "" (e.g. Coupler/Elbow 90/Elbow 45/Stub End/End
      // Cap/Electrofusion Reducer all have a single, empty spec) auto-selects
      // to "" below, and a falsy check here would then see that "" and think
      // it still needs choosing — looping on the same set-state forever and,
      // worse, `return`-ing before ever reaching the field after it.
      if (current === undefined) {
        if (options.length === 1) {
          setSelections((prev) => ({ ...prev, [field]: options[0] }));
        } else if (field === "joint" && options.includes("Green")) {
          // Colour is the one dropdown with a house-standard default (PPR and
          // PPR Fitting are Green unless a rep specifically wants Blue) rather
          // than a single legitimate option — pre-fill it but leave the
          // select enabled, unlike the single-option case above.
          setSelections((prev) => ({ ...prev, [field]: "Green" }));
        }
        return;
      }
    }
  }, [dropdownOptions, selections]);

  function chooseCategory(c: string) {
    setCategory(c);
    setSelections({});
    const cfg = getCategoryConfig(c);
    setUnit((cfg?.unitOptions[0] as LineUnit) ?? "MTR");
    setQty("1");
  }

  // Choosing a field clears every field after it (cascade reset).
  function chooseField(index: number, value: string) {
    setSelections((prev) => {
      const next: Partial<Record<DropdownField, string>> = {};
      for (let i = 0; i < index; i++) next[dropdowns[i]] = prev[dropdowns[i]];
      next[dropdowns[index]] = value;
      return next;
    });
  }

  const unitOptions = config?.unitOptions ?? [];
  const unitNeedsChoice = unitOptions.length > 1;

  const previewQty = coerceQty(Number(qty));
  const previewLineTotal = matched
    ? netBasic(matched.listPricePerUnit, unit, 0, matched.priceUnitBasis, matched.category) *
      previewQty
    : 0;

  const ready = matched != null;

  function add() {
    if (!matched) return;
    onAdd(matched, unit, coerceQty(Number(qty)));
    // Keep the category selected rather than clearing it — a quote's lines
    // tend to run several items deep in the same category (a rep working
    // through "PPR Reducing Fitting" adds one size after another), so
    // re-picking it from the top every time just costs clicks. Only the
    // item-specific picks (size/spec/colour) and qty reset, same as a fresh
    // category choice would (see chooseCategory).
    setSelections({});
    const cfg = getCategoryConfig(category);
    setUnit((cfg?.unitOptions[0] as LineUnit) ?? "MTR");
    setQty("1");
  }

  return (
    <div className="card">
      <h2>Add line item</h2>
      {/* Category/Unit/Qty are always together on this row, whatever category is
          picked. The category's own spec/size dropdowns (0-3 of them) go on the
          reserved row below instead of being interleaved here — interleaving
          them was what pushed Unit/Qty down a row for every category, and left
          them stranded away from Category whenever a category needed fewer
          than 3. */}
      <div className="grid3">
        <label className="field">
          Category
          <select value={category} onChange={(e) => chooseCategory(e.target.value)}>
            <option value="">— select —</option>
            {categoryGroups.map(({ group, categories: groupCategories }) => (
              <optgroup key={group} label={group}>
                {groupCategories.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <label className="field">
          Unit
          <select
            value={unit}
            onChange={(e) => setUnit(e.target.value as LineUnit)}
            disabled={!unitNeedsChoice}
          >
            {unitNeedsChoice ? (
              unitOptions.map((u) => (
                <option key={u} value={u}>
                  {u === "LENGTH" ? "LENGTH" : u}
                </option>
              ))
            ) : (
              <option value={unit}>{unit || "—"}</option>
            )}
          </select>
        </label>

        <label className="field">
          Qty
          <input
            type="number"
            min={1}
            step={1}
            className="qty"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            style={{ width: "100%", textAlign: "left" }}
          />
        </label>
      </div>

      {/* Reserved whether or not the current category needs it — keeps the
          card's total height constant (this row's height never changes)
          instead of the card growing/shrinking as different categories are
          picked. */}
      <div className="grid4" style={{ marginTop: 12 }}>
        {Array.from({ length: MAX_DROPDOWN_SLOTS }, (_, index) => {
          const field = dropdowns[index];
          if (!field) {
            // visibility: hidden (not display: none) so this still occupies its
            // real label+select space — otherwise "no category yet" and "a
            // category needing only 1-2 dropdowns" would reserve different
            // amounts of height and the card would still resize between them.
            return (
              <label className="field" aria-hidden style={{ visibility: "hidden" }} key={`empty-${index}`}>
                &nbsp;
                <select disabled>
                  <option>—</option>
                </select>
              </label>
            );
          }

          const { options, rows } = dropdownOptions[index] ?? { options: [], rows: [] };
          const needsChoice = options.length > 1;
          const value = selections[field] ?? "";
          // undefined = not yet chosen. A prior field's value can legitimately BE "" (see the
          // auto-select effect above) — that must count as chosen, or this field stays
          // disabled forever even though there's nothing left for the rep to pick there.
          const disabled = index > 0 && selections[dropdowns[index - 1]] === undefined;
          return (
            <label className="field" key={field}>
              {fieldLabel(category, field)}
              <select
                value={value}
                onChange={(e) => chooseField(index, e.target.value)}
                disabled={disabled || !needsChoice}
              >
                {needsChoice ? (
                  <>
                    <option value="">— select —</option>
                    {options.map((o) => (
                      <option key={o} value={o}>
                        {optionLabel(field, o, rows)}
                      </option>
                    ))}
                  </>
                ) : (
                  <option value={value}>{optionLabel(field, value, rows)}</option>
                )}
              </select>
            </label>
          );
        })}
      </div>

      <div className="live-preview" style={{ marginTop: 12 }}>
        {matched ? (
          <>
            <span>
              List price: <strong>{money(matched.listPricePerUnit)}</strong> / {matched.unit}
            </span>
            {config?.referenceFields.map((field) => {
              const value = referenceValue(matched, field);
              if (!value) return null;
              return (
                <span key={field}>
                  {referenceLabel(category, field)}: <strong>{value}</strong>
                </span>
              );
            })}
            <span>
              Line total @ 0% discount: <strong>{money(previewLineTotal)}</strong>
            </span>
          </>
        ) : (
          <span style={{ color: "var(--muted)" }}>
            {category
              ? "Select the remaining fields to see the price."
              : "Select a category to begin."}
          </span>
        )}
      </div>

      <div className="btn-row" style={{ marginTop: 12, justifyContent: "flex-end" }}>
        <button className="ghost" onClick={onAddCustom}>
          + Add custom line
        </button>
        <button className="primary" onClick={add} disabled={!ready}>
          + Add line
        </button>
      </div>
    </div>
  );
}
