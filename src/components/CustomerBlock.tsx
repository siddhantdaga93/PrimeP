import { useMemo, useState } from "react";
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

type Props = {
  customer: Customer;
  onChange: (field: keyof Customer, value: string) => void;
  onAutofill: (record: SavedCustomer) => void;
  history: SavedCustomer[];
  /** The shared customer database — empty while loading or if it can't be reached. */
  directory?: DirectoryCustomer[];
  quoteNumber: string;
  quoteNumberPlaceholder: string;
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
  quoteNumberLockedNote,
  onQuoteNumber,
  errors,
}: Props) {
  // The suggestion is a real number ("PPF/467/2026-27") once the database has
  // answered; before that it's just a bare counter that would flash and change.
  const nextIsReal = quoteNumberPlaceholder.includes("/");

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
              <option value="Mr">Mr</option>
              <option value="Mrs">Mrs</option>
              <option value="Ms">Ms</option>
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
          <label className="field">
            <span className="cap">Quote No.</span>
            <input
              value={
                quoteNumberLockedNote
                  ? quoteNumberPlaceholder
                  : quoteNumber || (nextIsReal ? quoteNumberPlaceholder : "")
              }
              onChange={(e) => {
                const v = e.target.value;
                // Typing back the suggested number is the same as leaving it
                // to be assigned: Generate then asks for the number free at
                // that moment, so two reps can't collide on it.
                onQuoteNumber(v.trim() === quoteNumberPlaceholder ? "" : v);
              }}
              // Selects the whole number on entry, so typing replaces it; click
              // into the middle to change just a part.
              onFocus={(e) => e.currentTarget.select()}
              readOnly={Boolean(quoteNumberLockedNote)}
              placeholder={`Next: ${quoteNumberPlaceholder}`}
            />
            {quoteNumberLockedNote ? (
              <span className="field-note">{quoteNumberLockedNote}</span>
            ) : quoteNumber === "" && nextIsReal ? (
              <span className="field-note muted-note">Automatic — click to change it.</span>
            ) : quoteNumber !== "" && nextIsReal ? (
              <span className="field-note muted-note">Your own number — clear it for automatic.</span>
            ) : null}
          </label>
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
