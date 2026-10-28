// Shown when the Company is changed on a quote that already has a number: a
// saved quote, or a revision. Its number and company are final, so instead of
// changing it in place the rep is offered a copy under the other company.
type Props = {
  number: string;
  fromLabel: string;
  toLabel: string;
  onCopy: () => void;
  onKeep: () => void;
};

export default function CompanyCopyModal({ number, fromLabel, toLabel, onCopy, onKeep }: Props) {
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal modal-number" onClick={(e) => e.stopPropagation()}>
        <h3>Change the company?</h3>
        <p>
          <strong>{number || "This quote"}</strong> keeps its number and stays under {fromLabel}. To
          use {toLabel}, make a copy with a new number.
        </p>
        <div className="modal-actions modal-actions-stack">
          <button className="ghost" onClick={onKeep} autoFocus>
            Keep {fromLabel}
          </button>
          <button className="primary" onClick={onCopy}>
            Make a copy
          </button>
        </div>
      </div>
    </div>
  );
}
