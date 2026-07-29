import { useEffect, useMemo, useReducer, useState } from "react";
import type { Config, LineItem, PriceRow } from "./data/types";
import { loadData, loadSeed, type LoadResult } from "./data/sheet";
import { computeTotals } from "./lib/pricing";
import {
  defaultDescription,
  makeInitialState,
  quoteReducer,
  resolvedFreight,
  resolvedPayment,
  resolvedSignatory,
  validateForGenerate,
} from "./state/quoteReducer";
import {
  getCustomerHistory,
  saveCustomer,
  type SavedCustomer,
} from "./lib/customerHistory";
import { loadDraft, saveDraft, clearDraft, draftHasContent } from "./lib/draft";
import { nextQuoteNumber, commitQuoteNumber } from "./lib/quoteNumber";
import type { BrandKey } from "./data/categoryConfig";
import CustomerBlock from "./components/CustomerBlock";
import BrandTabs from "./components/BrandTabs";
import LineBuilder from "./components/LineBuilder";
import LinesTable from "./components/LinesTable";
import DiscountPanel from "./components/DiscountPanel";
import TermsPanel from "./components/TermsPanel";
import SignatorySelect from "./components/SignatorySelect";
import CompanySelect from "./components/CompanySelect";
import Totals from "./components/Totals";
import ConfirmModal from "./components/ConfirmModal";
import EnquiryPanel, { type EnquiryOutcome } from "./components/EnquiryPanel";
import QuotationPrint, { type ResolvedTerms } from "./components/QuotationPrint";

type Mode = "edit" | "preview" | "enquiry";
type PendingLine = { row: PriceRow; unit: LineItem["unit"]; qty: number };

export default function App() {
  // Seed synchronously so the app renders instantly, then refresh from the Sheet.
  const seed = useMemo(() => loadSeed(), []);
  // Suggested next quote number, shown only as a placeholder — never pre-filled.
  const quoteNumberPlaceholder = useMemo(() => nextQuoteNumber(), []);
  const [prices, setPrices] = useState<PriceRow[]>(seed.prices);
  const [load, setLoad] = useState<LoadResult>({
    prices: seed.prices,
    config: seed.config,
    source: "seed",
  });
  // Initialise from an autosaved draft if one exists, else a fresh quote. Done in
  // the reducer initialiser so autosave stays in sync.
  const [state, dispatch] = useReducer(quoteReducer, seed.config, (cfg) => {
    const base = makeInitialState(cfg);
    const draft = loadDraft();
    return draftHasContent(draft) ? { ...base, ...draft, config: cfg } : base;
  });
  const [mode, setMode] = useState<Mode>("edit");
  const [triedGenerate, setTriedGenerate] = useState(false);
  const [history, setHistory] = useState<SavedCustomer[]>(() =>
    getCustomerHistory()
  );
  const [pendingLine, setPendingLine] = useState<PendingLine | null>(null);
  const [brand, setBrand] = useState<BrandKey>("PPF");

  useEffect(() => {
    let cancelled = false;
    loadData().then((result) => {
      if (cancelled) return;
      setPrices(result.prices);
      setLoad(result);
      dispatch({ type: "SET_CONFIG", config: result.config });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Autosave the in-progress quote on every change (survives refresh / crash).
  useEffect(() => {
    saveDraft({
      customer: state.customer,
      company: state.company,
      quoteNumber: state.quoteNumber,
      sections: state.sections,
      lines: state.lines,
      terms: state.terms,
      signatory: state.signatory,
      discountByCategory: state.discountByCategory,
      additionalDiscountPct: state.additionalDiscountPct,
      notes: state.notes,
    });
  }, [state]);

  const totals = useMemo(
    () => computeTotals(state.lines, state.additionalDiscountPct),
    [state.lines, state.additionalDiscountPct]
  );
  const validation = validateForGenerate(state);

  // Only highlight empty required customer fields once a Generate was attempted.
  const custErrors = triedGenerate
    ? {
        name: !state.customer.name.trim(),
        address: !state.customer.address.trim(),
        pincode: !state.customer.pincode.trim(),
      }
    : undefined;

  function handleGenerate() {
    if (validation.ok) {
      setHistory(saveCustomer(state.customer)); // remember for repeat customers
      commitQuoteNumber(state.quoteNumber); // advance the sequence
      setMode("preview");
    } else {
      setTriedGenerate(true);
    }
  }

  function resetQuote() {
    clearDraft();
    dispatch({ type: "RESET" });
    setTriedGenerate(false);
  }

  function startNewQuote() {
    resetQuote();
    setMode("edit");
  }

  function autofillCustomer(record: SavedCustomer) {
    dispatch({ type: "SET_CUSTOMER_BULK", patch: record });
  }

  // Drop a parsed enquiry into the quote, then hand over to the normal editor so
  // the rep can adjust anything before generating.
  function applyEnquiry(outcome: EnquiryOutcome) {
    if (outcome.company) dispatch({ type: "SET_COMPANY", company: outcome.company });
    if (Object.keys(outcome.customer).length > 0) {
      dispatch({ type: "SET_CUSTOMER_BULK", patch: outcome.customer });
    }
    for (const { row, unit, qty, description } of outcome.lines) {
      dispatch({ type: "ADD_LINE", row, unit, qty, description });
    }
    for (const patch of outcome.customLines) {
      dispatch({ type: "ADD_CUSTOM_LINE", patch });
    }
    setMode("edit");
  }

  // Intercept "Add line" to warn if the exact same catalogue line already exists.
  function requestAddLine(row: PriceRow, unit: LineItem["unit"], qty: number) {
    const desc = defaultDescription(row);
    const dup = state.lines.some(
      (l) =>
        !l.isCustom &&
        l.category === row.category &&
        l.description === desc &&
        l.unit === unit
    );
    if (dup) {
      setPendingLine({ row, unit, qty });
    } else {
      dispatch({ type: "ADD_LINE", row, unit, qty });
    }
  }

  const resolvedTerms: ResolvedTerms = {
    gst: state.terms.gst,
    freight: resolvedFreight(state.terms),
    insurance: state.terms.insurance,
    payment: resolvedPayment(state.terms),
    delivery: state.terms.delivery,
    inspection: state.terms.inspection,
    unload: state.terms.unload,
    validity: state.terms.validity,
  };
  const signatoryName = resolvedSignatory(state.signatory);

  if (mode === "preview") {
    return (
      <div>
        <div className="preview-toolbar no-print">
          <button className="tb-btn" onClick={() => setMode("edit")}>
            ← Back to editor
          </button>
          <button
            className="tb-btn"
            onClick={() => {
              if (confirm("Start a new blank quote? The current one will be cleared."))
                startNewQuote();
            }}
          >
            ＋ New quote
          </button>
          <span className="spacer" />
          <strong>Quotation preview</strong>
          <span className="spacer" />
          <button className="tb-pdf" onClick={() => window.print()}>
            Save as PDF
          </button>
          <button
            className="tb-icon"
            title="Print"
            aria-label="Print"
            onClick={() => window.print()}
          >
            🖨
          </button>
        </div>
        <div className="preview-stage">
          <QuotationPrint
            company={state.company}
            customer={state.customer}
            sections={state.sections}
            lines={state.lines}
            totals={totals}
            terms={resolvedTerms}
            signatoryName={signatoryName}
            quoteNumber={state.quoteNumber}
            notes={state.notes}
            onUpdateLine={(id, patch) => dispatch({ type: "UPDATE_LINE", id, patch })}
            onDeleteLine={(id) => dispatch({ type: "DELETE_LINE", id })}
          />
        </div>
      </div>
    );
  }

  const pendingDesc = pendingLine ? defaultDescription(pendingLine.row) : "";

  if (mode === "enquiry") {
    return (
      <div>
        <header className="app-header no-print">
          <img className="app-logo" src="/prime_logo.png" alt="Prime Pipes & Fittings" />
          <span className="sub">Quotation Generator</span>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="ghost btn-sm" onClick={() => setMode("edit")}>
            ← Back to editor
          </button>
          <button className="ghost btn-sm" onClick={() => setMode("preview")}>
            → Preview
          </button>
          <button className="primary btn-sm" onClick={handleGenerate}>
            Generate quotation →
          </button>
          <button
            className="ghost btn-sm"
            onClick={() => {
              if (confirm("Clear this quote and start over?")) resetQuote();
            }}
          >
            Reset
          </button>
        </header>

        {triedGenerate && !validation.ok && (
          <div className="banner error no-print" style={{ marginTop: 12 }}>
            Please complete: {validation.missing.join(" · ")}
          </div>
        )}

        <div style={{ maxWidth: 900, margin: "16px auto" }}>
          <EnquiryPanel
            prices={prices}
            onApply={applyEnquiry}
            onCancel={() => setMode("edit")}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <header className="app-header no-print">
        <img className="app-logo" src="/prime_logo.png" alt="Prime Pipes & Fittings" />
        <span className="sub">Quotation Generator</span>
        <span className="spacer" style={{ flex: 1 }} />
        <button className="ghost btn-sm" onClick={() => setMode("enquiry")}>
          ✨ From enquiry
        </button>
        <button className="ghost btn-sm" onClick={() => setMode("preview")}>
          → Preview
        </button>
        <button className="primary btn-sm" onClick={handleGenerate}>
          Generate quotation →
        </button>
        <button
          className="ghost btn-sm"
          onClick={() => {
            if (confirm("Clear this quote and start over?")) resetQuote();
          }}
        >
          Reset
        </button>
      </header>

      {triedGenerate && !validation.ok && (
        <div className="banner error no-print" style={{ marginTop: 12 }}>
          Please complete: {validation.missing.join(" · ")}
        </div>
      )}

      <DataBanner load={load} onRetry={() => retry(setPrices, setLoad, dispatch)} />

      <div className="layout">
        <div className="col-main">
          <div className="top-row">
            <CustomerBlock
              customer={state.customer}
              onChange={(field, value) =>
                dispatch({ type: "SET_CUSTOMER", field, value })
              }
              onAutofill={autofillCustomer}
              history={history}
              quoteNumber={state.quoteNumber}
              quoteNumberPlaceholder={quoteNumberPlaceholder}
              onQuoteNumber={(value) => dispatch({ type: "SET_QUOTE_NUMBER", value })}
              errors={custErrors}
            />
            <div className="stack">
              <CompanySelect
                company={state.company}
                onChange={(company) => dispatch({ type: "SET_COMPANY", company })}
              />
              <SignatorySelect
                config={state.config}
                signatory={state.signatory}
                onChange={(patch) => dispatch({ type: "SET_SIGNATORY", patch })}
              />
              <DiscountPanel
                lines={state.lines}
                discountByCategory={state.discountByCategory}
                onCategoryDiscount={(category, pct) =>
                  dispatch({ type: "SET_CATEGORY_DISCOUNT", category, pct })
                }
              />
            </div>
          </div>

          <BrandTabs brand={brand} onChange={setBrand} />

          <LineBuilder
            prices={prices}
            brand={brand}
            onAdd={requestAddLine}
            onAddCustom={() => dispatch({ type: "ADD_CUSTOM_LINE" })}
          />
          <LinesTable
            sections={state.sections}
            lines={state.lines}
            discountByCategory={state.discountByCategory}
            onUpdate={(id, patch) => dispatch({ type: "UPDATE_LINE", id, patch })}
            onDelete={(id) => dispatch({ type: "DELETE_LINE", id })}
            onSectionHeader={(id, header) =>
              dispatch({ type: "SET_SECTION_HEADER", id, header })
            }
            onMove={(id, direction) => dispatch({ type: "MOVE_LINE", id, direction })}
            onSort={(key) => dispatch({ type: "SORT_LINES", key })}
          />
        </div>

        <div className="col-side">
          <Totals
            totals={totals}
            onAdditionalDiscount={(pct) =>
              dispatch({ type: "SET_ADDITIONAL_DISCOUNT", pct })
            }
          />
          <TermsPanel
            config={state.config}
            terms={state.terms}
            onChange={(patch) => dispatch({ type: "SET_TERMS", patch })}
            notes={state.notes}
            onNotesChange={(value) => dispatch({ type: "SET_NOTES", value })}
          />
        </div>
      </div>

      {pendingLine && (
        <ConfirmModal
          title="Duplicate line"
          message={`“${pendingDesc}” is already in this quote. Add it again anyway?`}
          confirmLabel="Add anyway"
          cancelLabel="Cancel"
          onConfirm={() => {
            dispatch({
              type: "ADD_LINE",
              row: pendingLine.row,
              unit: pendingLine.unit,
              qty: pendingLine.qty,
            });
            setPendingLine(null);
          }}
          onCancel={() => setPendingLine(null)}
        />
      )}
    </div>
  );
}

function retry(
  setPrices: (p: PriceRow[]) => void,
  setLoad: (l: LoadResult) => void,
  dispatch: React.Dispatch<{ type: "SET_CONFIG"; config: Config }>
) {
  loadData().then((result) => {
    setPrices(result.prices);
    setLoad(result);
    dispatch({ type: "SET_CONFIG", config: result.config });
  });
}

function DataBanner({ load, onRetry }: { load: LoadResult; onRetry: () => void }) {
  if (load.source === "cache") {
    const when = load.cachedAt ? new Date(load.cachedAt).toLocaleDateString() : "";
    return (
      <div className="banner warn no-print" style={{ marginTop: 12 }}>
        Using cached prices from {when}. Live price sheet is unreachable.{" "}
        <button className="ghost" style={{ padding: "2px 8px" }} onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  // Seed with an error means the live fetch failed and there was no cache.
  if (load.source === "seed" && load.error) {
    return (
      <div className="banner warn no-print" style={{ marginTop: 12 }}>
        Couldn’t reach the live price sheet — using the built-in price list.{" "}
        <button className="ghost" style={{ padding: "2px 8px" }} onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  return null;
}
