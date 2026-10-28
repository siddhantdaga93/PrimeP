// Shown when the Company is changed on a quote that already has a number: a
// saved quote, or a revision. Its number and company are final, so instead of
// changing it in place the rep is offered a copy under the other company.
type Props = {
  number: string;
  fromLabel: string;
  toLabel: string;
  /** Why the company is held still — see companyLockedReason. */
  reason: string;
  onCopy: () => void;
  onKeep: () => void;
};

export default function CompanyCopyModal({ number, fromLabel, toLabel, reason, onCopy, onKeep }: Props) {
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal modal-number" onClick={(e) => e.stopPropagation()}>
        <h3>Issue this under {toLabel}?</h3>
        <p>
          {reason} <strong>{number || "This quote"}</strong> stays exactly as it is, under {fromLabel}.
        </p>
        <p>
          Make a copy instead. It gets the next {toLabel} number, and everything on screen comes with
          it, including any changes you have made so far. The terms and conditions switch to the new company's.
        </p>
        <div className="modal-actions modal-actions-stack">
          <button className="ghost" onClick={onKeep} autoFocus>
            Keep {fromLabel}
          </button>
          <button className="primary" onClick={onCopy}>
            Make a copy under {toLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
