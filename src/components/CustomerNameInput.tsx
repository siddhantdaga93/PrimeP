// The Customer Name box, with suggestions from the customer list underneath.
//
// Replaces a plain <datalist>, which could only show names — so two customers
// of the same name in different cities looked identical — and whose look and
// matching (prefix-only in some browsers) we couldn't control. Here each
// suggestion shows its city and GST, and picking one fills the whole card.
//
// Nothing is highlighted until the rep moves into the list (↓). The name box is
// free text — most of the time the rep is typing a customer, not searching for
// one — and picking fills every other field of the card, so a reflexive Enter
// must never do that on its own.
import { useEffect, useId, useMemo, useState, type ChangeEvent } from "react";
import type { SavedCustomer } from "../lib/customerHistory";
import {
  compactName,
  indexCustomers,
  searchCustomers,
  type CustomerCandidate,
} from "../lib/customerSearch";

type Props = {
  id: string;
  value: string;
  onInputChange: (e: ChangeEvent<HTMLInputElement>) => void;
  candidates: CustomerCandidate[];
  onPick: (customer: SavedCustomer) => void;
  invalid?: boolean;
  placeholder?: string;
};

export default function CustomerNameInput({
  id,
  value,
  onInputChange,
  candidates,
  onPick,
  invalid,
  placeholder,
}: Props) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [picked, setPicked] = useState<CustomerCandidate | null>(null);

  const index = useMemo(() => indexCustomers(candidates, (c) => c.customer), [candidates]);
  const { matches, total } = useMemo(() => searchCustomers(index, value), [index, value]);
  const showMenu = open && matches.length > 0;

  useEffect(() => setActive(-1), [value]);

  function pick(c: CustomerCandidate) {
    onPick(c.customer);
    setPicked(c);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      if (matches.length === 0) return;
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
      } else {
        setActive((i) => Math.min(i + 1, matches.length - 1));
      }
    } else if (e.key === "ArrowUp" && showMenu) {
      e.preventDefault();
      // Up from the first row goes back to "nothing chosen" — the typed text.
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === "Enter" && showMenu && active >= 0) {
      e.preventDefault();
      pick(matches[active].item);
    } else if (e.key === "Escape" && showMenu) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  }

  // Still showing the customer that was picked (any typing clears this).
  const stillPicked = picked !== null && compactName(picked.customer.name) === compactName(value);

  return (
    <div className="name-combo">
      <label className="field" htmlFor={id}>
        <span className="cap">Customer Name</span>
      </label>
      <div className="name-combo-anchor">
        <input
          id={id}
          value={value}
          onChange={(e) => {
            onInputChange(e);
            setPicked(null);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          // The menu swallows its own mousedowns (below), so a blur is only
          // ever the rep leaving the field — clicking elsewhere or tabbing on.
          onBlur={() => setOpen(false)}
          placeholder={placeholder}
          className={invalid ? "invalid" : ""}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showMenu}
          aria-controls={listId}
          aria-activedescendant={showMenu && active >= 0 ? `${listId}-${active}` : undefined}
        />
        {showMenu && (
          <div
            className="name-combo-menu"
            // Keeps focus in the input, so clicking a row picks it rather than
            // blurring the input and closing the menu first.
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="line-search-menu-head">Customers</div>
            <div role="listbox" id={listId} aria-label="Matching customers">
              {matches.map((m, i) => {
                const c = m.item.customer;
                const detail = [c.city, c.gst || c.mobile].filter((v) => v.trim()).join(" · ");
                return (
                  <div
                    key={m.item.key}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    className={"name-combo-item" + (i === active ? " is-active" : "")}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(m.item)}
                  >
                    <div className="name-combo-name">
                      <Highlighted text={c.name} ranges={m.ranges} />
                    </div>
                    <div className="name-combo-detail">
                      {detail || "No city or GST on file"}
                      {m.item.source === "history" && (
                        <span className="name-combo-tag" title="Quoted from this computer before — not in the customer database">
                          past quote
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="name-combo-foot">
              <span>
                {total > matches.length
                  ? `Showing ${matches.length} of ${total} — keep typing to narrow it down`
                  : `${total} ${total === 1 ? "match" : "matches"}`}
              </span>
              <span className="name-combo-keys">↑↓ choose · Enter fill · Esc close</span>
            </div>
          </div>
        )}
      </div>
      {stillPicked && (
        <span className="name-combo-note">
          ✓ Filled from {picked.source === "directory" ? "the customer database" : "a past quote"} — check
          the details below
        </span>
      )}
    </div>
  );
}

/** `text` with the given [start, end) ranges in bold. */
function Highlighted({ text, ranges }: { text: string; ranges: [number, number][] }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([a, b], i) => {
    if (a > at) parts.push(text.slice(at, a));
    parts.push(<strong key={i}>{text.slice(a, b)}</strong>);
    at = b;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}
