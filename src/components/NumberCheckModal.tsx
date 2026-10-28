// Shown when Review (and again at Generate, if something has changed) finds a
// quote number the rep chose themselves that isn't the next free one. The aim is that nobody changes a number
// without knowing what it does to the series, and that a number is never
// used twice.
import type { NumberCheck } from "../lib/quoteNumbering";

type Props = {
  check: Exclude<NumberCheck, { kind: "auto" } | { kind: "ok" }>;
  /** What the rep typed, as it would be filed. */
  typed: string;
  companyLabel: string;
  busy?: boolean;
  /** Take the next free number instead. */
  onUseSuggested: () => void;
  /** Go with the typed one (only offered when it is allowed). */
  onKeep: () => void;
  /** Back to the editor to change it. */
  onChange: () => void;
};

export default function NumberCheckModal({
  check,
  typed,
  companyLabel,
  busy = false,
  onUseSuggested,
  onKeep,
  onChange,
}: Props) {
  const suggested = "suggested" in check ? check.suggested : "";
  const canKeep = check.kind === "skip" || check.kind === "gap";

  let title = "";
  let body: JSX.Element;
  let keepLabel = `Keep ${typed}`;

  switch (check.kind) {
    case "used":
      title = "That number is already used";
      body = (
        <>
          <p>
            <strong>{check.usedBy}</strong> is already a quote. A number is never used twice, so{" "}
            {typed} can't be issued again.
          </p>
          <p>
            The next free number for {companyLabel} is <strong>{suggested}</strong>.
          </p>
        </>
      );
      break;
    case "skip":
      title = check.big ? `This skips ${check.skipped} numbers` : "This isn't the next number";
      keepLabel = check.big ? `Yes, skip ${check.skipped} numbers` : `Keep ${typed}`;
      body = (
        <>
          <p>
            The next number for {companyLabel} is <strong>{suggested}</strong>. You chose{" "}
            <strong>{typed}</strong>.
          </p>
          <p className={check.big ? "number-warning" : undefined}>
            {typed} is {check.skipped === 1 ? "1 number" : `${check.skipped} numbers`} ahead of the next
            one. Numbers in between may stay unused, and once it's issued it can't be undone.
          </p>
        </>
      );
      break;
    case "gap":
      title = "This number is behind the next one";
      body = (
        <>
          <p>
            The next number for {companyLabel} is <strong>{suggested}</strong>. <strong>{typed}</strong>{" "}
            hasn't been used, so it would fill a gap in the series.
          </p>
          <p>The next quote after this one still gets {suggested}.</p>
        </>
      );
      break;
    case "mismatch":
      title = "That number belongs to another company";
      body = (
        <>
          <p>
            <strong>{typed}</strong> starts with a different company's name than this quote's.
          </p>
          <p>
            The next free number for {companyLabel} is <strong>{suggested}</strong>.
          </p>
        </>
      );
      break;
    default:
      title = "That isn't a usable number";
      body = <p>A quote number needs a whole number, such as 390.</p>;
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal modal-number" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {body}
        <div className="modal-actions modal-actions-stack">
          <button className="ghost" onClick={onChange} disabled={busy}>
            Change the number
          </button>
          {canKeep && (
            <button className={check.kind === "skip" && check.big ? "ghost danger-strong" : "ghost"} onClick={onKeep} disabled={busy}>
              {keepLabel}
            </button>
          )}
          {suggested && (
            <button className="primary" onClick={onUseSuggested} disabled={busy} autoFocus>
              {busy ? "Working…" : `Use ${suggested}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
