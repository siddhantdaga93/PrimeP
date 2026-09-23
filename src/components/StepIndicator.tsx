// "1 Edit · 2 Review · 3 Done" — where a rep is in making a quote. Shown on
// the editor and the review/done screen; not on a saved quote opened from Past
// quotes, which isn't being made.
import type { Step } from "../lib/quoteFlow";

const STEPS: { key: Step; label: string }[] = [
  { key: "edit", label: "Edit" },
  { key: "review", label: "Review" },
  { key: "done", label: "Done" },
];

export default function StepIndicator({
  current,
  dark = false,
}: {
  current: Step;
  /** On the dark preview toolbar rather than the white app header. */
  dark?: boolean;
}) {
  const at = STEPS.findIndex((s) => s.key === current);
  return (
    <ol className={"steps no-print" + (dark ? " steps-dark" : "")} aria-label="Progress">
      {STEPS.map((s, i) => (
        <li
          key={s.key}
          className={i === at ? "is-current" : i < at ? "is-past" : ""}
          aria-current={i === at ? "step" : undefined}
        >
          <span className="step-num">{i < at ? "✓" : i + 1}</span>
          <span className="step-label">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}
