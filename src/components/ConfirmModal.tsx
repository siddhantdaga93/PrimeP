import { useState } from "react";

type Props = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /**
   * True while `onConfirm`'s action is in flight. Both buttons disable and the
   * confirm button shows `busyLabel` instead — so a rep can't double-click
   * "Sign out" into two concurrent sign-out attempts, and isn't left staring
   * at a modal that visibly did nothing the instant they clicked.
   */
  busy?: boolean;
  busyLabel?: string;
  /**
   * For something a rep should never do on reflex — deleting a quote, say.
   * When set, the confirm button stays disabled until this exact text is
   * typed into a field the modal provides, so a habitual double-click through
   * "OK, OK" (the standard way anyone dismisses a confirm dialog) can't fire
   * it by accident. Compared exactly, no trimming: a quote number is meant to
   * be copied off the row it's deleting, not approximated.
   */
  typeToConfirm?: string;
};

export default function ConfirmModal({
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
  busyLabel = "Working…",
  typeToConfirm,
}: Props) {
  const [typed, setTyped] = useState("");
  const locked = typeToConfirm !== undefined && typed !== typeToConfirm;

  return (
    <div
      className="modal-overlay"
      onClick={busy ? undefined : onCancel}
      role="dialog"
      aria-modal="true"
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <p>{message}</p>
        {typeToConfirm !== undefined && (
          <label className="field" style={{ marginBottom: 16 }}>
            <span className="cap">
              Type <strong>{typeToConfirm}</strong> to confirm
            </span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              disabled={busy}
              autoFocus
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        )}
        <div className="modal-actions">
          <button className="ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            className="primary"
            onClick={onConfirm}
            disabled={busy || locked}
            autoFocus={typeToConfirm === undefined}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
