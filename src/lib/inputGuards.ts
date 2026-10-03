// Behaviour shared by every box in the app, installed once (main.tsx) so no
// screen has to remember to opt in and any box added later behaves the same way.
//
// 1. A number box only changes when you type in it. The mouse wheel, the little
//    spinner arrows and the Up/Down keys can no longer nudge a figure: a rep
//    scrolling the page over a Disc % or price they had just entered used to
//    change it without noticing.
//
// 2. Spreadsheet keys inside any table. A rep entering prices down a column
//    shouldn't need the mouse or a Tab per cell:
//      Up / Down      same column, previous / next row that has a box there
//      Enter          same as Down (Shift+Enter: Up), like a spreadsheet
//      Left / Right   previous / next box in the row, once the caret is at the
//                     edge of what was typed (or nothing has been typed yet)
//    Tab keeps working as it always did. A box can opt out with data-no-grid.

const BOX =
  "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button])" +
  ":not([type=submit]):not([type=file]):not([disabled]):not([readonly]):not([data-no-grid])";

type Box = HTMLInputElement;

function isNumberBox(el: unknown): boolean {
  return el instanceof HTMLInputElement && el.type === "number";
}

function usable(el: Box): boolean {
  return el.offsetParent !== null && !el.closest("[hidden]");
}

/** The first typeable box in a cell, if it has one. */
function boxIn(cell: Element | undefined): Box | null {
  const el = cell?.querySelector<Box>(BOX);
  return el && usable(el) ? el : null;
}

/** Previous (-1) or next (+1) row in the same column that has a box there. */
function verticalTarget(from: Box, step: -1 | 1): Box | null {
  const cell = from.closest("td,th") as HTMLTableCellElement | null;
  const table = cell?.closest("table");
  const row = cell?.parentElement as HTMLTableRowElement | null;
  if (!cell || !table || !row) return null;
  const rows = Array.from(table.rows);
  for (let i = rows.indexOf(row) + step; i >= 0 && i < rows.length; i += step) {
    const found = boxIn(rows[i].cells[cell.cellIndex]);
    if (found) return found;
  }
  return null;
}

/** Previous (-1) or next (+1) box along the same row. */
function horizontalTarget(from: Box, step: -1 | 1): Box | null {
  const cell = from.closest("td,th") as HTMLTableCellElement | null;
  const row = cell?.parentElement as HTMLTableRowElement | null;
  if (!cell || !row) return null;
  for (let i = cell.cellIndex + step; i >= 0 && i < row.cells.length; i += step) {
    const found = boxIn(row.cells[i]);
    if (found) return found;
  }
  return null;
}

function go(to: Box | null): boolean {
  if (!to) return false;
  to.focus();
  // Selected, so typing replaces the figure, as it does when you arrive in a
  // spreadsheet cell.
  try {
    to.select();
  } catch {
    /* some input types can't select; focus alone is fine */
  }
  return true;
}

export function installInputGuards(doc: Document = document): () => void {
  // Boxes the rep has typed in since they were focused. Until then Left/Right
  // move between boxes (the whole figure is selected, there is no caret to
  // move); after typing they edit the text as usual.
  const typed = new WeakSet<Box>();

  const onWheel = (e: WheelEvent) => {
    const active = doc.activeElement;
    // Only a focused number box reacts to the wheel, and only with the pointer
    // over it. Letting go of focus is what stops it changing; the page still
    // scrolls as normal.
    if (active instanceof HTMLInputElement && isNumberBox(active) && e.target === active) active.blur();
  };

  const onInput = (e: Event) => {
    if (e.target instanceof HTMLInputElement) typed.add(e.target);
  };
  const onFocusIn = (e: FocusEvent) => {
    if (e.target instanceof HTMLInputElement) typed.delete(e.target);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement)) return;
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";

    // Never let Up/Down step a number: that is a value changing without typing.
    if (isNumberBox(el) && vertical) e.preventDefault();

    if (el.hasAttribute("data-no-grid") || el.getAttribute("role") === "combobox") return;
    if (!el.closest("table") || !el.matches(BOX)) return;

    let target: Box | null = null;
    if (vertical) {
      target = verticalTarget(el, e.key === "ArrowUp" ? -1 : 1);
      e.preventDefault(); // also stops a text box's caret jumping to the ends
    } else if (e.key === "Enter") {
      target = verticalTarget(el, e.shiftKey ? -1 : 1);
      e.preventDefault(); // and keeps Enter from submitting anything
    } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.shiftKey) {
      const dir = e.key === "ArrowLeft" ? -1 : 1;
      const caretAtEdge =
        !isNumberBox(el) &&
        el.selectionStart === el.selectionEnd &&
        el.selectionStart === (dir === -1 ? 0 : el.value.length);
      if (!typed.has(el) || caretAtEdge) {
        target = horizontalTarget(el, dir);
        if (target) e.preventDefault();
      }
    }
    go(target);
  };

  doc.addEventListener("wheel", onWheel, { capture: true, passive: true });
  doc.addEventListener("input", onInput, true);
  doc.addEventListener("focusin", onFocusIn, true);
  doc.addEventListener("keydown", onKeyDown, true);
  return () => {
    doc.removeEventListener("wheel", onWheel, true);
    doc.removeEventListener("input", onInput, true);
    doc.removeEventListener("focusin", onFocusIn, true);
    doc.removeEventListener("keydown", onKeyDown, true);
  };
}
