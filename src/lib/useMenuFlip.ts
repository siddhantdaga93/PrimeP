// A dropdown menu opens under its trigger, left-aligned. A trigger near the
// right edge of the screen (a phone, or the last chip in a row) would push
// the menu off-screen, so once it's open this checks and, if it would
// overflow, aligns it to the trigger's right edge instead.
import { useLayoutEffect, useState, type RefObject } from "react";

const MARGIN = 8;

export function useMenuFlip(open: boolean, menuRef: RefObject<HTMLElement>): boolean {
  const [flip, setFlip] = useState(false);
  useLayoutEffect(() => {
    if (!open) {
      setFlip(false);
      return;
    }
    const rect = menuRef.current?.getBoundingClientRect();
    if (rect && rect.right > window.innerWidth - MARGIN) setFlip(true);
  }, [open, menuRef]);
  return flip;
}
