// Adding or editing one customer in the shared list. Save opens a small check
// (CustomerConfirmModal) on top; nothing is written until that's confirmed.
//
// Nothing here is required — not even the name — but a completely empty form
// can't be saved, and half-written pincode/mobile/GST/email are sent back to
// be finished (see customerProblems).
import { useEffect, useMemo, useRef, useState } from "react";
import {
  EMPTY_CUSTOMER,
  customerProblems,
  displayName,
  hasProblems,
  isRemoved,
  normalizeCustomer,
  recordOf,
  sameNameElsewhere,
  type CustomerProblems,
  type CustomerRecord,
  type DirectoryCustomer,
} from "../lib/customerRecord";
import { CustomerConflictError, addCustomer, updateCustomer } from "../lib/customersRepo";
import type { DirectoryStatus } from "../lib/useCustomerDirectory";
import { isValidPincode, lookupPincode } from "../lib/pincode";
import { useTypedField } from "../lib/useTypedField";
import { formatDate, formatDateTime } from "../lib/format";
import CustomerConfirmModal from "./CustomerConfirmModal";
import CustomerHistoryList from "./CustomerHistoryList";

type Props = {
  /** Edit this customer; omitted to add a new one. */
  customer?: DirectoryCustomer;
  rep: string;
  /** The whole list as loaded — for the duplicate checks. */
  existing: DirectoryCustomer[];
  directoryStatus: DirectoryStatus;
  onSaved: (customer: DirectoryCustomer, how: "added" | "updated") => void;
  /** Someone else changed it first: the list reloads and says so. */
  onConflict: (message: string) => void;
  onClose: () => void;
};

export default function CustomerFormModal({
  customer,
  rep,
  existing,
  directoryStatus,
  onSaved,
  onConflict,
  onClose,
}: Props) {
  const mode = customer ? "edit" : "add";
  const typed = useTypedField();
  const [draft, setDraft] = useState<CustomerRecord>(() => (customer ? recordOf(customer) : EMPTY_CUSTOMER));
  const [problems, setProblems] = useState<CustomerProblems>({});
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const set = (field: keyof CustomerRecord) => (value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    // A complaint goes as soon as it's being fixed — "already in the list" is
    // about name *and* city, so changing either clears it, and filling in
    // anything at all clears "empty".
    const clears = (field === "city" ? "name" : field) as keyof CustomerProblems;
    setProblems((p) => {
      const next = { ...p };
      delete next.form;
      delete next[clears];
      return next;
    });
  };

  // What will actually be stored — shown in the check, and saved.
  const record = useMemo(() => normalizeCustomer(draft), [draft]);
  const before = useMemo(() => (customer ? recordOf(customer) : undefined), [customer]);
  const elsewhere = useMemo(
    () =>
      sameNameElsewhere(
        existing.filter((c) => c.id !== customer?.id && !isRemoved(c)),
        record
      ),
    [existing, customer, record]
  );

  // City and State from the pincode, as in the editor — but only into boxes
  // that are empty or still hold the previous lookup's answer, never over
  // something the rep typed themselves. Not on opening an edit: the stored
  // city stays as it was until the pincode is actually changed.
  const lastLookup = useRef({ city: "", state: "" });
  const initialPincode = useRef(draft.pincode);
  useEffect(() => {
    const pin = draft.pincode.trim();
    if (!isValidPincode(pin) || pin === initialPincode.current) return;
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

  // Esc closes the form — but not mid-save, and not while the check is up
  // (Esc there closes just the check).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving && !confirming) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, confirming, onClose]);

  function review() {
    const found = customerProblems(record, existing, customer?.id);
    setProblems(found);
    if (hasProblems(found)) return;
    setSaveError("");
    setConfirming(true);
  }

  async function save() {
    setSaving(true);
    setSaveError("");
    try {
      const stored = customer ? await updateCustomer(customer, record, rep) : await addCustomer(record, rep);
      onSaved(stored, customer ? "updated" : "added");
    } catch (err) {
      if (err instanceof CustomerConflictError) {
        onConflict(err.message);
        return;
      }
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const problem = (field: keyof CustomerProblems) =>
    problems[field] ? <span className="field-hint">{problems[field]}</span> : null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="customer-form-title">
      {/* No close on an overlay click: a stray click beside the form would
          throw away everything typed into it. Cancel and Esc are deliberate. */}
      <div className="modal modal-wide add-customer">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            review();
          }}
          noValidate
        >
          <h3 id="customer-form-title">{customer ? `Edit ${displayName(customer)}` : "Add customer"}</h3>
          {customer ? (
            <p className="add-customer-lead customer-meta">
              {customer.customerNo !== null && `Customer no. ${customer.customerNo} · `}
              Added
              {customer.createdBy ? ` by ${customer.createdBy}` : ""}
              {customer.createdAt ? ` on ${formatDate(customer.createdAt)}` : ""}
              {customer.updatedBy &&
                ` · Last edited by ${customer.updatedBy} on ${formatDateTime(customer.updatedAt)}`}
            </p>
          ) : (
            <p className="add-customer-lead">
              Adds this customer to the shared list, so any rep can pick them in Customer Name.
              Nothing is required — fill in what you have.
            </p>
          )}
          {directoryStatus === "unavailable" && (
            <div className="banner warn add-customer-banner">
              The customer list can't be reached right now, so this can't be checked for
              duplicates — and saving may not work until it's back.
            </div>
          )}
          {problems.form && (
            <div className="banner warn add-customer-banner" role="alert">
              {problems.form}
            </div>
          )}

          <div className="grid2">
            <label className="field" style={{ gridColumn: "1 / -1" }}>
              <span className="cap">Customer Name</span>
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
                <span className="cap">Kind Attn</span>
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
              <span className="cap">Mobile</span>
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
              <span className="cap">GST</span>
              <input
                placeholder="e.g. 29ABCDE1234F1Z5"
                value={draft.gst}
                onChange={typed("gst", "gst", draft.gst, set("gst"))}
                className={problems.gst ? "invalid" : ""}
              />
              {problem("gst")}
            </label>
          </div>

          {/* The team's own record: kept with the customer, never copied into a
              quote or printed. */}
          <div className="customer-private">
            <div className="customer-private-cap">For the team only — not printed on quotes</div>
            <div className="grid2">
              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span className="cap">Email</span>
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  placeholder="e.g. purchase@abctraders.com"
                  value={draft.email}
                  onChange={(e) => set("email")(e.target.value)}
                  className={problems.email ? "invalid" : ""}
                />
                {problem("email")}
              </label>
              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span className="cap">Notes</span>
                <textarea
                  value={draft.notes}
                  onChange={(e) => set("notes")(e.target.value)}
                  placeholder="e.g. Prefers Blue PPR. Ask for Ravi in purchase."
                  rows={3}
                />
              </label>
            </div>
          </div>

          {customer && (
            <p className="add-customer-lead customer-edit-note">
              Changes apply to new quotes. Past quotes keep the details they were issued with.
            </p>
          )}

          <div className="modal-actions add-customer-actions">
            <button type="button" className="ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary">
              Save
            </button>
          </div>

          {customer && <CustomerHistoryList customerId={customer.id} />}
        </form>
      </div>

      {confirming && (
        <CustomerConfirmModal
          mode={mode}
          record={record}
          before={before}
          elsewhere={elsewhere}
          rep={rep}
          saving={saving}
          saveError={saveError}
          onConfirm={() => void save()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
