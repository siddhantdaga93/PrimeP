// Turns fieldFormat.ts into an onChange handler for a plain <input>/<textarea>.
//
// What this adds on top of the pure functions is the two things only the DOM
// knows: the caret, and what the previous keystroke deleted.
import { useRef, type ChangeEvent } from "react";
import { caretAfter, deletionOf, formatTyped, type Deletion, type FieldMode } from "./fieldFormat";

type Handler = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;

/**
 * `const typed = useTypedField();` then, on any field:
 *
 *   <input value={v} onChange={typed("city", "words", v, setV)} />
 *
 * `field` only has to be unique within the component using the hook — it keys
 * the "what did the last keystroke delete" memory, so backspacing a capital in
 * one box can never decide what happens in another.
 */
export function useTypedField() {
  const lastDeleted = useRef<Record<string, Deletion | null>>({});

  return function typed(
    field: string,
    mode: FieldMode,
    current: string,
    onValue: (value: string) => void
  ): Handler {
    return (e) => {
      const el = e.target;
      const raw = el.value;
      const caret = el.selectionStart ?? raw.length;

      const next = formatTyped(mode, current, raw, lastDeleted.current[field] ?? null, caret);
      lastDeleted.current[field] = deletionOf(current, raw, caret);
      onValue(next);

      // When the stored text isn't what was typed, the browser puts the caret at
      // the very end — fine while appending, wrong when editing the middle.
      // Wait for React to write the value, then put it back.
      if (next !== raw) {
        const pos = Math.min(next.length, caretAfter(mode, raw, caret));
        requestAnimationFrame(() => {
          if (document.activeElement === el) el.setSelectionRange(pos, pos);
        });
      }
    };
  };
}
