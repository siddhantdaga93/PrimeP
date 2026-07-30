// "Who's using this computer?" — the app's only control over the rep identity
// that becomes a quote's created_by and its printed authorised signatory.
//
// Two modes. Voluntary (from the account menu) is dismissable. Forced is not:
// it appears when the stored rep name is missing or no longer in the signatory
// list, which otherwise dead-ends the rep at a Generate they cannot complete.
import { useEffect, useState } from "react";

type Props = {
  signatories: string[];
  currentRep: string;
  /** Forced mode: no cancel, no overlay dismiss, explains why it's here. */
  forced?: boolean;
  onSave: (name: string) => void;
  onCancel?: () => void;
};

export default function RepPicker({
  signatories,
  currentRep,
  forced = false,
  onSave,
  onCancel,
}: Props) {
  const [choice, setChoice] = useState(
    signatories.includes(currentRep) ? currentRep : ""
  );

  useEffect(() => {
    if (forced || !onCancel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [forced, onCancel]);

  return (
    <div
      className="modal-overlay"
      onClick={forced ? undefined : onCancel}
      role="dialog"
      aria-modal="true"
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{forced ? "Who's using this computer?" : "Switch rep"}</h3>
        <p>
          {forced
            ? "We couldn't tell who you are, so quotes can't be signed yet. Pick your name to carry on."
            : "Quotes you generate from now on will be recorded and signed under this name."}
        </p>

        <label className="field" style={{ marginTop: 4 }}>
          <span className="cap">You are</span>
          <select
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
            autoFocus
          >
            <option value="">— choose your name —</option>
            {signatories.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <div className="modal-actions" style={{ marginTop: 16 }}>
          {!forced && onCancel && (
            <button className="ghost" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button
            className="primary"
            disabled={!choice}
            onClick={() => onSave(choice)}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
