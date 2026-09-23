// "Add customer…" from the account menu: a new entry for the shared customer
// database, in three steps — fill in, check, done.
//
// The check step is the point. Whatever goes in here is copied into every
// quote anyone makes for that customer from then on, so it's shown back line
// by line, exactly as it will be stored (capitals, cleaned-up mobile and GST),
// and nothing is written until "Add to database" is pressed on that screen.
import { useEffect, useMemo, useRef, useState } from "react";
import type { SavedCustomer } from "../lib/customerHistory";
import {
  EMPTY_NEW_CUSTOMER,
  newCustomerProblems,
  normalizeNewCustomer,
  sameNameElsewhere,
  type DirectoryCustomer,
  type NewCustomerProblems,
} from "../lib/customerRecord";
import { addCustomer } from "../lib/customersRepo";
import type { DirectoryStatus } from "../lib/useCustomerDirectory";
import { isValidPincode, lookupPincode } from "../lib/pincode";
import { useTypedField } from "../lib/useTypedField";

type Props = {
  rep: string;
  /** The directory as loaded — for the duplicate checks before saving. */
  existing: DirectoryCustomer[];
  directoryStatus: DirectoryStatus;
  onAdded: (customer: DirectoryCustomer) => void;
  onClose: () => void;
};

type Step = "form" | "confirm" | "done";

export default function AddCustomerModal({ rep, existing, directoryStatus, onAdded, onClose }: Props) {
  const typed = useTypedField();
  const [step, setStep] = useState<Step>("form");
  const [draft, setDraft] = useState<SavedCustomer>(EMPTY_NEW_CUSTOMER);
  const [problems, setProblems] = useState<NewCustomerProblems>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [added, setAdded] = useState<DirectoryCustomer | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const set = (field: keyof SavedCustomer) => (value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    // A field's complaint goes as soon as it's being fixed — and "already in
    // the database" is about name *and* city, so changing either clears it.
    const clears = field === "city" ? "name" : field;
    setProblems((p) => (clears in p ? { ...p, [clears]: undefined } : p));
  };

  // What will actually be stored — shown on the check screen, and saved.
  const record = useMemo(() => normalizeNewCustomer(draft), [draft]);
  const elsewhere = useMemo(() => sameNameElsewhere(existing, record), [existing, record]);

  // City and State from the pincode, as in the editor — but only into boxes
  // that are empty or still hold the previous lookup's answer, never over
  // something the rep typed themselves.
  const lastLookup = useRef({ city: "", state: "" });
  useEffect(() => {
    const pin = draft.pincode.trim();
    if (!isValidPincode(pin)) return;
    let cancelled = false;
    lookupPincode(pin).then((found) => {
      if (cancelled || !found) return;
      const city = found.city.toUpperCase();
      const state = found.state.toUpperCase();
      setDraft((d) => ({
        ...d,
        city: !d.city.trim() || d.city === lastLookup.current.city ? city : d.city,
        state: !d.state.trim() || d.state === lastLookup.current.state ? state : d.state,
      }));
      lastLookup.current = { city, state };
    });
    return () => {
      cancelled = true;
    };
  }, [draft.pincode]);

  // Esc closes, except mid-save (the write can't be called back).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, onClose]);

  // The check screen starts reading from its heading. Deliberately not the
  // "Add to database" button: Enter on the form, then Enter again, must not add
  // a customer nobody has actually looked over.
  useEffect(() => {
    if (step === "confirm") headingRef.current?.focus();
  }, [step]);

  function review() {
    const found = newCustomerProblems(record, existing);
    setProblems(found);
    if (Object.values(found).some(Boolean)) return;
    setSaveError("");
    setStep("confirm");
  }

  async function save() {
    setSaving(true);
    setSaveError("");
    try {
      const stored = await addCustomer(record, rep);
      onAdded(stored);
      setAdded(stored);
      setStep("done");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  function addAnother() {
    setDraft(EMPTY_NEW_CUSTOMER);
    setProblems({});
    setAdded(null);
    lastLookup.current = { city: "", state: "" };
    setStep("form");
  }

  const problem = (field: keyof NewCustomerProblems) =>
    problems[field] ? <span className="field-hint">{problems[field]}</span> : null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="add-customer-title">
      {/* No close on an overlay click: a stray click beside the form would
          throw away everything typed into it. Cancel and Esc are deliberate. */}
      <div className="modal modal-wide add-customer">
        {step === "form" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              review();
            }}
            noValidate
          >
            <h3 id="add-customer-title">Add customer</h3>
            <p className="add-customer-lead">
              Adds this customer to the shared list, so any rep can pick them in Customer Name.
            </p>
            {directoryStatus === "unavailable" && (
              <div className="banner warn add-customer-banner">
                The customer database can't be reached right now, so this can't be checked for
                duplicates — and saving may not work until it's back.
              </div>
            )}

            <div className="grid2">
              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span className="cap">
                  Customer Name <span className="req">*</span>
                </span>
                <input
                  value={draft.name}
                  onChange={typed("name", "upper", draft.name, set("name"))}
                  placeholder="e.g. ABC TRADERS (without M/S)"
                  className={problems.name ? "invalid" : ""}
                  autoFocus
                  autoComplete="off"
                />
                {problem("name")}
              </label>

              <div className="kind-attn-row" style={{ gridColumn: "1 / -1" }}>
                <label className="field" style={{ width: 90 }}>
                  <span className="cap">
                    Kind Attn <span className="optional">(optional)</span>
                  </span>
                  <select value={draft.kindAttnTitle} onChange={(e) => set("kindAttnTitle")(e.target.value)}>
                    <option value="">—</option>
                    <option value="Mr">Mr</option>
                    <option value="Mrs">Mrs</option>
                    <option value="Ms">Ms</option>
                  </select>
                </label>
                <label className="field" style={{ flex: 1 }}>
                  <span className="cap">&nbsp;</span>
                  <input
                    value={draft.kindAttnName}
                    onChange={typed("kindAttnName", "upper", draft.kindAttnName, set("kindAttnName"))}
                    placeholder="e.g. NIKHILESH"
                    aria-label="Kind Attn name"
                  />
                </label>
              </div>

              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span className="cap">Address</span>
                <textarea
                  value={draft.address}
                  onChange={typed("address", "upper", draft.address, set("address"))}
                  placeholder="e.g. 12, MG ROAD"
                  rows={2}
                />
              </label>

              {/* Same order as the editor's Customer card; typing the pincode
                  fills City and State. */}
              <div className="grid3" style={{ gridColumn: "1 / -1" }}>
                <label className="field">
                  <span className="cap">City</span>
                  <input value={draft.city} onChange={typed("city", "upper", draft.city, set("city"))} />
                </label>
                <label className="field">
                  <span className="cap">State</span>
                  <input value={draft.state} onChange={typed("state", "upper", draft.state, set("state"))} />
                </label>
                <label className="field">
                  <span className="cap">Pincode</span>
                  <input
                    inputMode="numeric"
                    placeholder="6 digits"
                    value={draft.pincode}
                    onChange={typed("pincode", "pincode", draft.pincode, set("pincode"))}
                    className={problems.pincode ? "invalid" : ""}
                  />
                  {problem("pincode")}
                </label>
              </div>
              <label className="field">
                <span className="cap">
                  Mobile <span className="optional">(optional)</span>
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="10 digits"
                  value={draft.mobile}
                  onChange={typed("mobile", "mobile", draft.mobile, set("mobile"))}
                  className={problems.mobile ? "invalid" : ""}
                />
                {problem("mobile")}
              </label>
              <label className="field">
                <span className="cap">
                  GST <span className="optional">(optional)</span>
                </span>
                <input
                  placeholder="e.g. 29ABCDE1234F1Z5"
                  value={draft.gst}
                  onChange={typed("gst", "gst", draft.gst, set("gst"))}
                  className={problems.gst ? "invalid" : ""}
                />
                {problem("gst")}
              </label>
            </div>

            <div className="modal-actions add-customer-actions">
              <button type="button" className="ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="primary">
                Review details →
              </button>
            </div>
          </form>
        )}

        {step === "confirm" && (
          <>
            <h3 id="add-customer-title" ref={headingRef} tabIndex={-1}>
              Check the details
            </h3>
            <p className="add-customer-lead">This is exactly what will be saved. Nothing is added until you confirm.</p>

            {elsewhere.length > 0 && (
              <div className="banner warn add-customer-banner">
                <strong>{record.name}</strong> is already in the database in{" "}
                {elsewhere.map((c) => c.city || "no city").join(", ")}. Only add this if it's a
                different branch or firm — otherwise go back and change it.
              </div>
            )}

            <dl className="confirm-list">
              <ConfirmRow label="Customer Name" value={record.name} />
              <ConfirmRow
                label="Kind Attn"
                value={[record.kindAttnTitle, record.kindAttnName].filter(Boolean).join(" ")}
              />
              <ConfirmRow label="Address" value={record.address} />
              <ConfirmRow label="City" value={record.city} />
              <ConfirmRow label="State" value={record.state} />
              <ConfirmRow label="Pincode" value={record.pincode} />
              <ConfirmRow label="Mobile" value={record.mobile} />
              <ConfirmRow label="GST" value={record.gst} />
              <ConfirmRow label="Added by" value={rep} />
            </dl>

            {saveError && (
              <div className="banner error add-customer-banner" role="alert">
                {saveError}
              </div>
            )}

            <div className="modal-actions add-customer-actions">
              <button className="ghost" onClick={() => setStep("form")} disabled={saving}>
                ← Back
              </button>
              <button className="primary" onClick={() => void save()} disabled={saving}>
                {saving ? "Adding…" : saveError ? "Try again" : "Add to database"}
              </button>
            </div>
          </>
        )}

        {step === "done" && added && (
          <>
            <h3 id="add-customer-title" ref={headingRef} tabIndex={-1}>
              Customer added
            </h3>
            <div className="banner ok add-customer-banner" role="status">
              ✓ <strong>{added.name}</strong>
              {added.city ? `, ${added.city}` : ""} is now in the customer database. Every rep can
              pick it by typing its name in Customer Name.
            </div>
            <div className="modal-actions add-customer-actions">
              <button className="ghost" onClick={addAnother}>
                Add another
              </button>
              <button className="primary" onClick={onClose} autoFocus>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ConfirmRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="confirm-row">
      <dt>{label}</dt>
      <dd className={value ? "" : "is-empty"}>{value || "—"}</dd>
    </div>
  );
}
