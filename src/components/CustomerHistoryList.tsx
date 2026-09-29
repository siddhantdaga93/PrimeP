// Who changed a customer, and what — at the bottom of the edit form. The
// database logs every add, edit, remove and restore itself (see the
// customers_crm migration), so this only reads.
//
// Collapsed by default: it's there for "who changed this GST number?", not
// something every edit needs to scroll past. A failed load hides it quietly —
// the edit itself works fine without it.
import { useEffect, useState } from "react";
import { describeHistoryEntry, type CustomerHistoryEntry } from "../lib/customerRecord";
import { listCustomerHistory } from "../lib/customersRepo";
import { formatDateTime } from "../lib/format";

export default function CustomerHistoryList({ customerId }: { customerId: string }) {
  const [entries, setEntries] = useState<CustomerHistoryEntry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    listCustomerHistory(customerId)
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch(() => {
        if (!cancelled) setEntries(null);
      });
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  if (!entries || entries.length === 0) return null;

  return (
    <details className="customer-history">
      <summary>History ({entries.length})</summary>
      <ol>
        {entries.map((e) => (
          <li key={e.id}>
            <span className="customer-history-who">
              {e.changedBy || "Someone"} · {formatDateTime(e.changedAt)}
            </span>
            <span className="customer-history-what">{describeHistoryEntry(e)}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
