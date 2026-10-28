import { useMemo, useRef, useState } from "react";
import type { Customer } from "../state/quoteReducer";
import { dateProblem, gstProblem, mobileProblem, pincodeProblem } from "../lib/fieldFormat";
import { useTypedField } from "../lib/useTypedField";
import {
  type SavedCustomer,
  distinctValues,
  findCustomerByName,
} from "../lib/customerHistory";
import { customerCandidates } from "../lib/customerSearch";
import { customerFields, type DirectoryCustomer } from "../lib/customerRecord";
import CustomerNameInput from "./CustomerNameInput";
import type { CompanyKey } from "../lib/companies";
import {
  buildQuoteNumber,
  COMPANY_PREFIX,
  currentFy,
  numberMatchesCompany,
  parseQuoteNumber,
} from "../lib/quoteNumbering";

type Props = {
  customer: Customer;
  onChange: (field: keyof Customer, value: string) => void;
  onAutofill: (record: SavedCustomer) => void;
  history: SavedCustomer[];
  /** The shared customer database — empty while loading or if it can't be reached. */
  directory?: DirectoryCustomer[];
  quoteNumber: string;
  quoteNumberPlaceholder: string;
  /** The company on screen: it decides the number's prefix. */
  company: CompanyKey;
  /**
   * Set once the quote's number is final (generated, queued, or a revision).
   * The number then shows as plain read-only text with this as its reason.
   */
  quoteNumberFinalNote?: string;
  /**
   * Working offline: the number is set on Generate from this computer's own
   * series, so it can't be typed — a typed one can't be checked for clashes.
   */
  quoteNumberLockedNote?: string;
  onQuoteNumber: (value: string) => void;
  errors?: Partial<Record<keyof Customer, boolean>>;
};

export default function CustomerBlock({
  customer,
  onChange,
  onAutofill,
  history = [],
  directory = [],
  quoteNumber,
  quoteNumberPlaceholder,
  company,
  quoteNumberFinalNote,
  quoteNumberLockedNote,
  onQuoteNumber,
  errors,
}: Props) {
  // The suggestion is a real number ("PPF/467/2026-27") once the database has
  // answered; before that it's just a bare counter that would flash and change.
  // It must also belong to the company on screen: right after a company change
  // the old company's suggestion is still here until the new one arrives.
  const nextIsReal = quoteNumberPlaceholder.includes("/") && numberMatchesCompany(quoteNumberPlaceholder, company);

  // The structured Quote No. field: the sequence the database suggests, the
  // year it belongs to, and whether the rep has typed a different sequence.
  const suggested = nextIsReal ? parseQuoteNumber(quoteNumberPlaceholder) : null;
  const suggestedSeq = suggested?.seq ?? null;
  const suggestedFy = suggested?.fy ?? currentFy();
  const chosen = quoteNumber ? parseQuoteNumber(quoteNumber) : null;
  const chosenDigits = chosen?.seq != null ? String(chosen.seq) : "";
  // What the box shows: what the rep is typing, else the number they chose,
  // else the next free number. A draft keeps a half-cleared box from snapping
  // back to the suggestion before they've typed the new digits.
  const [draft, setDraft] = useState<string | null>(null);
  const digitsRef = useRef<HTMLInputElement>(null);
  const shownDigits =
    draft ?? (chosenDigits !== "" ? chosenDigits : suggestedSeq !== null ? String(suggestedSeq) : "");

  const typed = useTypedField();

  // Formatting problems (a half-typed pincode, a 9-digit mobile) are only shown
  // once the rep has left the field, or tried to Generate — never while they're
  // still mid-way through typing it.
  const [touched, setTouched] = useState<Partial<Record<keyof Customer, boolean>>>({});
  const touch = (field: keyof Customer) => () =>
    setTouched((t) => (t[field] ? t : { ...t, [field]: true }));
  const problems = {
    pincode: pincodeProblem(customer.pincode),
    mobile: mobileProblem(customer.mobile),
    gst: gstProblem(customer.gst),
    date: dateProblem(customer.date),
  };
  const problemFor = (field: keyof typeof problems) =>
    touched[field] || errors?.[field] ? problems[field] : null;
  const pincodeProblemShown = problemFor("pincode");
  const mobileProblemShown = problemFor("mobile");
  const gstProblemShown = problemFor("gst");
  const dateProblemShown = problemFor("date");

  // When the typed/selected name exactly matches a saved customer, offer to fill
  // the rest (only if those fields are still empty — never clobber typed data).
  function handleNameChange(value: string) {
    onChange("name", value);
    const match = findCustomerByName(history, value);
    if (
      match &&
      !customer.address.trim() &&
      !customer.city.trim() &&
      !customer.mobile.trim() &&
      !customer.gst.trim()
    ) {
      onAutofill(match);
    }
  }

  // What Customer Name suggests: the shared database, plus customers quoted
  // from this browser before that aren't in it (see customerCandidates).
  const candidates = useMemo(() => customerCandidates(directory, history), [directory, history]);

  return (
    <div className="card">
      <h2>Customer</h2>

      {/* Autocomplete sources built from previously-saved customers. */}
      <datalist id="dl-cities">
        {distinctValues(history, "city").map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="dl-states">
        {distinctValues(history, "state").map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="dl-pincodes">
        {distinctValues(history, "pincode").map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>

      <div className="grid2">
        <div style={{ gridColumn: "1 / -1" }}>
          <CustomerNameInput
            id="customer-name"
            value={customer.name}
            onInputChange={typed("name", "upper", customer.name, handleNameChange)}
            candidates={candidates}
            // A deliberate pick replaces the whole card, blanks included —
            // picking a second customer mustn't leave the first one's mobile.
            onPick={(c) => onAutofill(customerFields(c))}
            placeholder="Type 2+ letters to search, or a new name (M/S added automatically)"
            invalid={errors?.name}
          />
        </div>

        <div className="kind-attn-row" style={{ gridColumn: "1 / -1" }}>
          <label className="field" style={{ width: 90 }}>
            <span className="cap">
              Kind Attn <span className="optional">(optional)</span>
            </span>
            <select
              value={customer.kindAttnTitle}
              onChange={(e) => onChange("kindAttnTitle", e.target.value)}
            >
              <option value="">—</option>
              <option value="Mr">MR</option>
              <option value="Mrs">MRS</option>
              <option value="Ms">MS</option>
            </select>
          </label>
          <label className="field" style={{ flex: 1 }}>
            <span className="cap">&nbsp;</span>
            <input
              value={customer.kindAttnName}
              onChange={typed("kindAttnName", "upper", customer.kindAttnName, (v) =>
                onChange("kindAttnName", v)
              )}
              placeholder="e.g. Nikhilesh"
            />
          </label>
        </div>

        <label className="field" style={{ gridColumn: "1 / -1" }}>
          <span className="cap">Address</span>
          <textarea
            value={customer.address}
            onChange={typed("address", "upper", customer.address, (v) => onChange("address", v))}
            placeholder="e.g. 12, MG Road"
            rows={2}
            className={errors?.address ? "invalid" : ""}
          />
        </label>
        <div className="grid4" style={{ gridColumn: "1 / -1" }}>
          <label className="field">
            <span className="cap">City</span>
            <input
              list="dl-cities"
              value={customer.city}
              onChange={typed("city", "upper", customer.city, (v) => onChange("city", v))}
            />
          </label>
          <label className="field">
            <span className="cap">State</span>
            <input
              list="dl-states"
              value={customer.state}
              onChange={typed("state", "upper", customer.state, (v) => onChange("state", v))}
            />
          </label>
          {/* Not marked "(optional)" on purpose — it's the normal thing to fill
              in, it just no longer blocks Generate when it's missing. */}
          <label className="field">
            <span className="cap">Pincode</span>
            <input
              list="dl-pincodes"
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="6 digits"
              value={customer.pincode}
              onChange={typed("pincode", "pincode", customer.pincode, (v) => onChange("pincode", v))}
              onBlur={touch("pincode")}
              className={pincodeProblemShown ? "invalid" : ""}
            />
            {pincodeProblemShown && <span className="field-hint">{pincodeProblemShown}</span>}
          </label>
          <label className="field">
            <span className="cap">
              Mobile <span className="optional">(optional)</span>
            </span>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="10 digits"
              value={customer.mobile}
              onChange={typed("mobile", "mobile", customer.mobile, (v) => onChange("mobile", v))}
              onBlur={touch("mobile")}
              className={mobileProblemShown ? "invalid" : ""}
            />
            {mobileProblemShown && <span className="field-hint">{mobileProblemShown}</span>}
          </label>
        </div>
        <div className="grid3" style={{ gridColumn: "1 / -1" }}>
          <label className="field">
            <span className="cap">
              Customer GST <span className="optional">(optional)</span>
            </span>
            <input
              placeholder="e.g. 29ABCDE1234F1Z5"
              value={customer.gst}
              onChange={typed("gst", "gst", customer.gst, (v) => onChange("gst", v))}
              onBlur={touch("gst")}
              className={gstProblemShown ? "invalid" : ""}
            />
            {gstProblemShown && <span className="field-hint">{gstProblemShown}</span>}
          </label>
          <div className="field">
            <span className="cap">Quote No.</span>
            {quoteNumberFinalNote ? (
              // Generated: the number is final. Plain text, and the reason why.
              <>
                <input className="number-final" value={quoteNumber} readOnly aria-readonly="true" />
                <span className="field-info">{quoteNumberFinalNote}</span>
              </>
            ) : quoteNumberLockedNote ? (
              // Working offline: this computer's own series, set on Generate.
              <>
                <input value={quoteNumberPlaceholder} readOnly placeholder={`Next: ${quoteNumberPlaceholder}`} />
                <span className="field-note">{quoteNumberLockedNote}</span>
              </>
            ) : (
              // A new quote: the company and the year are fixed text; only the
              // sequence can be changed, and it comes filled in with the next
              // free number. Clicking anywhere in the field types into it.
              <div className="number-parts" onClick={() => digitsRef.current?.focus()}>
                <span>{COMPANY_PREFIX[company]} /</span>
                <input
                  ref={digitsRef}
                  inputMode="numeric"
                  aria-label="Quote sequence number"
                  value={shownDigits}
                  size={Math.max(shownDigits.length, 2)}
                  placeholder="…"
                  onChange={(e) => {
                    const d = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setDraft(d);
                    // Empty, or the suggestion itself, means "take the next
                    // free number when Generate is pressed".
                    if (d === "" || (suggestedSeq !== null && Number(d) === suggestedSeq)) {
                      onQuoteNumber("");
                    } else {
                      onQuoteNumber(buildQuoteNumber(company, Number(d), suggestedFy));
                    }
                  }}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={() => setDraft(null)}
                />
                <span>/ {suggestedFy}</span>
              </div>
            )}
          </div>
          <label className="field">
            <span className="cap">Date</span>
            <input
              inputMode="numeric"
              value={customer.date}
              onChange={typed("date", "date", customer.date, (v) => onChange("date", v))}
              onBlur={touch("date")}
              placeholder="dd.mm.yyyy"
              className={dateProblemShown ? "invalid" : ""}
            />
            {dateProblemShown && <span className="field-hint">{dateProblemShown}</span>}
          </label>
        </div>
      </div>
    </div>
  );
}
