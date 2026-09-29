// The check before a customer is saved: the whole record, exactly as it will
// be stored, in a small modal on top of the form. Confirm saves; Cancel just
// closes this and leaves the form as it was.
//
// When editing, every field is still shown so the rep sees the whole customer,
// with the changed ones marked and the old value struck through beside the new.
import { useEffect, useRef } from "react";
import {
  CUSTOMER_ROWS,
  changedFields,
  displayName,
  type CustomerRecord,
  type DirectoryCustomer,
} from "../lib/customerRecord";

type Props = {
  mode: "add" | "edit";
  /** What will be written — already tidied. */
  record: CustomerRecord;
  /** Edit only: the customer as it stands, for marking what changed. */
  before?: CustomerRecord;
  /** Same name in other cities — worth a second look before saving, not a block. */
  elsewhere: DirectoryCustomer[];
  rep: string;
  saving: boolean;
  saveError: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function CustomerConfirmModal({
  mode,
  record,
  before,
  elsewhere,
  rep,
  saving,
  saveError,
  onConfirm,
  onCancel,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const changes = before ? changedFields(before, record) : [];
  const changed = new Map(changes.map((c) => [c.key, c]));
  const nothingChanged = mode === "edit" && changes.length === 0;

  // Reading starts at the heading, deliberately not at Confirm: Enter to save
  // the form and Enter again must not save a customer nobody has looked over.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // Esc closes this modal only — the form underneath stays open (see
  // CustomerFormModal, which ignores Esc while this is up).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, onCancel]);

  return (
    <div
      className="modal-overlay modal-overlay-top"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-confirm-title"
    >
      <div className="modal modal-wide add-customer customer-confirm">
        <h3 id="customer-confirm-title" ref={headingRef} tabIndex={-1}>
          {mode === "add" ? "Add this customer?" : `Save changes to ${displayName(record)}?`}
        </h3>
        <p className="add-customer-lead">
          {nothingChanged
            ? "Nothing has changed — there's nothing to save."
            : mode === "add"
              ? "This is exactly what will be saved."
              : `${changes.length} field${changes.length === 1 ? "" : "s"} changed, marked below. Everything else stays as it is.`}
        </p>

        {elsewhere.length > 0 && (
          <div className="banner warn add-customer-banner">
            <strong>{record.name}</strong> is also in the list in{" "}
            {elsewhere.map((c) => c.city || "no city").join(", ")}. Only save this if it's a
            different branch or firm.
          </div>
        )}

        <dl className="confirm-list">
          {CUSTOMER_ROWS.map((row) => {
            const value = row.value(record);
            const change = changed.get(row.key);
            return (
              <div key={row.key} className={change ? "confirm-row is-changed" : "confirm-row"}>
                <dt>{row.label}</dt>
                <dd className={value ? "" : "is-empty"}>
                  {change && (
                    <>
                      <s className="confirm-was">{change.from || "—"}</s>{" "}
                    </>
                  )}
                  {value || "—"}
                </dd>
              </div>
            );
          })}
          <div className="confirm-row">
            <dt>{mode === "add" ? "Added by" : "Edited by"}</dt>
            <dd>{rep || "—"}</dd>
          </div>
        </dl>

        {saveError && (
          <div className="banner error add-customer-banner confirm-error" role="alert">
            {saveError}
          </div>
        )}

        <div className="modal-actions add-customer-actions">
          <button className="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button className="primary" onClick={onConfirm} disabled={saving || nothingChanged}>
            {saving ? "Saving…" : saveError ? "Try again" : mode === "add" ? "Add customer" : "Save changes"}
          </button>
        </div>
      </div>
    </div>
  );
}
