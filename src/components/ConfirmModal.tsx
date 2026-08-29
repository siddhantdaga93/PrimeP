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
}: Props) {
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
        <div className="modal-actions">
          <button className="ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button className="primary" onClick={onConfirm} disabled={busy} autoFocus>
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
