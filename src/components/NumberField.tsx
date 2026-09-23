import { useState } from "react";

/**
 * A number box you can actually clear and retype.
 *
 * The obvious `value={qty}` + `onChange={Number(e.target.value)}` looks fine
 * until a rep selects the "1" in a quantity cell and hits delete. The field
 * momentarily holds "", `Number("")` is 0, `coerceQty` floors that back up to
 * 1, and React re-renders the "1" straight back into the box — so a quantity of
 * 1 could only ever be appended to (typing 2 gave you 12), never replaced.
 *
 * The fix is to let the *input* hold half-typed text while the committed value
 * stays valid: an empty box is a legitimate thing to be looking at mid-edit, it
 * just isn't a legitimate quantity, so it never reaches the reducer. On blur the
 * box drops its draft and shows whatever the value actually settled on — so it
 * can't be left looking empty.
 */
type Props = {
  value: number;
  /** Called only with a genuine number — never for "" or a lone "-". */
  onCommit: (value: number) => void;
  min?: number;
  /** "any" for prices; 1 for counts. */
  step?: number | "any";
  className?: string;
  /**
   * Show an untouched 0 as an empty box with "0" as placeholder text instead
   * of a solid "0" — same convention the Disc %/Markup % boxes already use,
   * so an unpriced custom line doesn't read as "priced at zero" at a glance.
   * Typing a real 0 still round-trips to this same empty-with-placeholder
   * look on blur, exactly as it does for Disc %/Markup % today.
   */
  placeholderZero?: boolean;
};

export default function NumberField({
  value,
  onCommit,
  min,
  step = 1,
  className = "",
  placeholderZero = false,
}: Props) {
  // null = not being edited, show the real value.
  const [draft, setDraft] = useState<string | null>(null);
  const showAsEmpty = placeholderZero && value === 0;

  return (
    <input
      type="number"
      min={min}
      step={step}
      className={className}
      placeholder={placeholderZero ? "0" : undefined}
      value={draft ?? (showAsEmpty ? "" : String(value))}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        // "" and "-" are mid-typing states, not numbers. Committing them would
        // hand the reducer a 0 to clamp, which is exactly the fight above.
        if (text.trim() === "") return;
        const n = Number(text);
        if (Number.isFinite(n)) onCommit(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
