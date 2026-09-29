// The shared customer list: search, filter, add, edit, remove, restore — laid
// out like Past quotes so it reads as the same app. Everyone can do everything.
//
// The list itself lives in useCustomerDirectory (App.tsx), shared with the
// editor's Customer Name suggestions, so a change here shows up there at once.
import { useEffect, useMemo, useState } from "react";
import FilterSelect from "./FilterSelect";
import ConfirmModal from "./ConfirmModal";
import Pager from "./Pager";
import CustomerFormModal from "./CustomerFormModal";
import { formatDate } from "../lib/format";
import { PAGE_SIZE, clampPage, pageCount, pageRangeLabel, pageSlice } from "../lib/paginate";
import {
  CUSTOMER_SORT_OPTIONS,
  NO_CUSTOMER_FILTERS,
  activeCustomerFilterCount,
  applyCustomerFilters,
  distinctAddedBy,
  distinctCities,
  distinctStates,
  type CustomerFilters,
  type CustomerSortKey,
} from "../lib/customerFilters";
import { NO_NAME, displayName, isRemoved, type DirectoryCustomer } from "../lib/customerRecord";
import { CustomerConflictError, removeCustomer, restoreCustomer } from "../lib/customersRepo";
import type { DirectoryStatus } from "../lib/useCustomerDirectory";

type Props = {
  /** Every customer, removed ones included. */
  customers: DirectoryCustomer[];
  status: DirectoryStatus;
  rep: string;
  onRefresh: () => Promise<void>;
  /** A customer added, edited, removed or restored here. */
  onUpsert: (customer: DirectoryCustomer) => void;
  /** Start a fresh quote with this customer's details filled in. */
  onNewQuote: (customer: DirectoryCustomer) => void;
};

/** How long a just-saved row stays highlighted. */
const HIGHLIGHT_MS = 4000;

export default function CustomersList({ customers, status, rep, onRefresh, onUpsert, onNewQuote }: Props) {
  const [filters, setFilters] = useState<CustomerFilters>(NO_CUSTOMER_FILTERS);
  const [page, setPage] = useState(1);
  /** The customer open in the form: a record to edit, "new" to add, null for none. */
  const [editing, setEditing] = useState<DirectoryCustomer | "new" | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<DirectoryCustomer | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [highlightId, setHighlightId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightId) return;
    const t = window.setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(t);
  }, [highlightId]);

  function setFilter<K extends keyof CustomerFilters>(key: K, value: CustomerFilters[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  }

  /** Clear every filter but the sort and which view is showing. */
  function clearFilters() {
    setFilters((prev) => ({ ...NO_CUSTOMER_FILTERS, sort: prev.sort, showRemoved: prev.showRemoved }));
    setPage(1);
  }

  // The dropdowns' choices come from the view being looked at, so picking a
  // city never offers one that only removed customers had.
  const inView = useMemo(
    () => customers.filter((c) => isRemoved(c) === filters.showRemoved),
    [customers, filters.showRemoved]
  );
  const activeTotal = useMemo(() => customers.filter((c) => !isRemoved(c)).length, [customers]);
  const removedTotal = customers.length - activeTotal;
  const cities = useMemo(() => distinctCities(inView), [inView]);
  const states = useMemo(() => distinctStates(inView), [inView]);
  const addedBy = useMemo(() => distinctAddedBy(inView), [inView]);

  const visible = useMemo(() => applyCustomerFilters(customers, filters), [customers, filters]);
  const filterCount = activeCustomerFilterCount(filters);

  const totalPages = pageCount(visible.length, PAGE_SIZE);
  const safePage = clampPage(page, visible.length, PAGE_SIZE);
  const pageRows = useMemo(() => pageSlice(visible, safePage, PAGE_SIZE), [visible, safePage]);

  // A just-saved customer may sort onto another page (a nameless one goes
  // last) — go to it, so the highlighted row is actually on screen.
  useEffect(() => {
    if (!highlightId) return;
    const i = visible.findIndex((c) => c.id === highlightId);
    if (i >= 0) setPage(Math.floor(i / PAGE_SIZE) + 1);
    // Only when a new row is highlighted — not on every later filter change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightId]);

  function showSaved(c: DirectoryCustomer, text: string) {
    onUpsert(c);
    setError("");
    setNotice(text);
    setHighlightId(c.id);
  }

  async function handleConflict(message: string) {
    setEditing(null);
    setConfirmRemove(null);
    setNotice("");
    setError(message);
    await onRefresh();
  }

  async function remove(c: DirectoryCustomer) {
    setBusyId(c.id);
    setError("");
    // Clear the last success too, or clearing the error would flash it back up.
    setNotice("");
    try {
      const stored = await removeCustomer(c, rep);
      setConfirmRemove(null);
      showSaved(stored, `✓ ${displayName(stored)} removed. It can be restored from Show removed for 6 months.`);
    } catch (err) {
      if (err instanceof CustomerConflictError) return void handleConflict(err.message);
      // Leave the confirm up so a network blip doesn't lose the rep's place.
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function restore(c: DirectoryCustomer) {
    setBusyId(c.id);
    setError("");
    // Clear the last success too, or clearing the error would flash it back up.
    setNotice("");
    try {
      const stored = await restoreCustomer(c, rep);
      showSaved(stored, `✓ ${displayName(stored)} restored — back in the list and in Customer Name suggestions.`);
    } catch (err) {
      if (err instanceof CustomerConflictError) return void handleConflict(err.message);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  const loading = customers.length === 0 && (status === "idle" || status === "loading");

  return (
    <div className="card quotes-card customers-card">
      <div className="lines-table-head">
        <div>
          <h2 style={{ margin: 0 }}>{filters.showRemoved ? "Removed customers" : "Customers"}</h2>
          {!loading && (
            <div className="quotes-count">
              {inView.length === 0
                ? filters.showRemoved
                  ? "Nothing removed"
                  : "No customers yet"
                : totalPages > 1
                  ? `Showing ${pageRangeLabel(safePage, visible.length, PAGE_SIZE)}`
                  : `${visible.length} of ${inView.length} customer${inView.length === 1 ? "" : "s"}`}
            </div>
          )}
        </div>
        <div className="quotes-filters">
          <div className="search-wrap">
            <span className="search-icon">⌕</span>
            <input
              className="quotes-search"
              placeholder="Search name, city, mobile, GST…"
              value={filters.search}
              onChange={(e) => setFilter("search", e.target.value)}
              aria-label="Search customers"
            />
          </div>
          <button className="primary" onClick={() => setEditing("new")}>
            + Add customer
          </button>
        </div>
      </div>

      <div className="quotes-toolbar">
        <div className="toolbar-row toolbar-row-chips">
          <FilterSelect
            label="City"
            ariaLabel="Filter by city"
            value={filters.city}
            onChange={(v) => setFilter("city", v)}
            options={[{ value: "", label: "All" }, ...cities.map((c) => ({ value: c, label: c }))]}
            triggerClassName="filter-chip"
            searchable
            searchPlaceholder="Search cities…"
          />
          <FilterSelect
            label="State"
            ariaLabel="Filter by state"
            value={filters.state}
            onChange={(v) => setFilter("state", v)}
            options={[{ value: "", label: "All" }, ...states.map((s) => ({ value: s, label: s }))]}
            triggerClassName="filter-chip"
          />
          <FilterSelect
            label="Added by"
            ariaLabel="Filter by who added"
            value={filters.addedBy}
            onChange={(v) => setFilter("addedBy", v)}
            options={[{ value: "", label: "Anyone" }, ...addedBy.map((a) => ({ value: a, label: a }))]}
            triggerClassName="filter-chip"
          />
          <FilterSelect
            label="Sort"
            ariaLabel="Sort customers"
            value={filters.sort}
            onChange={(v) => setFilter("sort", v as CustomerSortKey)}
            options={CUSTOMER_SORT_OPTIONS}
            triggerClassName="filter-chip"
          />
          <button
            className={filters.showRemoved ? "filter-chip removed-toggle is-on" : "filter-chip removed-toggle"}
            onClick={() => setFilter("showRemoved", !filters.showRemoved)}
            aria-pressed={filters.showRemoved}
          >
            {filters.showRemoved ? "← Back to customers" : `Show removed${removedTotal ? ` (${removedTotal})` : ""}`}
          </button>
          {filterCount > 0 && (
            <button className="clear-chip" onClick={clearFilters}>
              ✕ Clear {filterCount}
            </button>
          )}
        </div>
      </div>

      {status === "unavailable" && (
        <div className="banner warn" style={{ marginBottom: 12 }}>
          The customer list can't be reached right now.{" "}
          <button className="link-btn" onClick={() => void onRefresh()}>
            Try again
          </button>
        </div>
      )}
      {error && (
        <div className="banner error" style={{ marginBottom: 12 }} role="alert">
          {error}
        </div>
      )}
      {notice && !error && (
        <div className="banner ok" style={{ marginBottom: 12 }} role="status">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="empty-hint">Loading…</div>
      ) : visible.length === 0 ? (
        <div className="empty-hint">
          <div className="empty-icon">📇</div>
          {inView.length === 0 ? (
            filters.showRemoved ? (
              "Nothing has been removed in the last 6 months."
            ) : (
              "No customers yet — add one with + Add customer, and they'll show up here as the team adds them."
            )
          ) : (
            <>
              None of the {inView.length} customer{inView.length === 1 ? "" : "s"} match these filters.
              {filterCount > 0 && (
                <div style={{ marginTop: 10 }}>
                  <button className="clear-chip" onClick={clearFilters}>
                    ✕ Clear filters
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="lines-table quotes-table customers-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>City / State</th>
                <th>Mobile / Email</th>
                <th>GST</th>
                <th>{filters.showRemoved ? "Removed" : "Added"}</th>
                <th className="quote-actions" aria-label="Actions"></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((c) => (
                <tr key={c.id} className={c.id === highlightId ? "is-selected" : undefined}>
                  <td>
                    {c.name ? c.name : <span className="muted">{NO_NAME}</span>}
                    {c.notes && (
                      <span className="customer-notes-mark" title={c.notes} aria-label="Has notes">
                        {" "}
                        📝
                      </span>
                    )}
                    {(c.kindAttnTitle || c.kindAttnName) && (
                      <div className="parse-reason">
                        Kind Attn: {[c.kindAttnTitle, c.kindAttnName].filter(Boolean).join(" ")}
                      </div>
                    )}
                  </td>
                  <td>
                    {c.city || <span className="muted">—</span>}
                    {c.state && <div className="parse-reason">{c.state}</div>}
                  </td>
                  <td>
                    {c.mobile || <span className="muted">—</span>}
                    {c.email && <div className="parse-reason">{c.email}</div>}
                  </td>
                  <td className="customer-gst">{c.gst || <span className="muted">—</span>}</td>
                  <td>
                    {filters.showRemoved ? (
                      <>
                        {c.removedBy || <span className="muted">—</span>}
                        <div className="parse-reason">{formatDate(c.removedAt ?? "")}</div>
                      </>
                    ) : (
                      <>
                        {c.createdBy || <span className="muted">—</span>}
                        <div className="parse-reason">{formatDate(c.createdAt)}</div>
                        {c.updatedBy && (
                          <div className="parse-reason">
                            edited by {c.updatedBy}, {formatDate(c.updatedAt)}
                          </div>
                        )}
                      </>
                    )}
                  </td>
                  <td className="quote-actions">
                    <div className="quote-actions-inner">
                      {filters.showRemoved ? (
                        <button
                          className="quote-open"
                          onClick={() => void restore(c)}
                          disabled={busyId !== null}
                        >
                          {busyId === c.id ? "Restoring…" : "Restore"}
                        </button>
                      ) : (
                        <>
                          <button
                            className="quote-open"
                            onClick={() => onNewQuote(c)}
                            title="Start a new quote with this customer's details filled in"
                          >
                            New quote
                          </button>
                          <button
                            className="quote-delete"
                            title="Edit customer"
                            aria-label={`Edit ${displayName(c)}`}
                            onClick={() => setEditing(c)}
                          >
                            ✏️
                          </button>
                          <button
                            className="quote-delete"
                            title="Remove customer"
                            aria-label={`Remove ${displayName(c)}`}
                            onClick={() => setConfirmRemove(c)}
                          >
                            🗑
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={safePage} totalPages={totalPages} onPage={setPage} />
        </div>
      )}

      {editing && (
        <CustomerFormModal
          customer={editing === "new" ? undefined : editing}
          rep={rep}
          existing={customers}
          directoryStatus={status}
          onSaved={(c, how) => {
            setEditing(null);
            showSaved(c, `✓ ${displayName(c)} ${how}.`);
          }}
          onConflict={(message) => void handleConflict(message)}
          onClose={() => setEditing(null)}
        />
      )}

      {confirmRemove && (
        <ConfirmModal
          title={`Remove ${displayName(confirmRemove)}?`}
          message={
            "It disappears from this list and from Customer Name suggestions. " +
            "Past quotes aren't affected. You can restore it from Show removed for 6 months, " +
            "after which it's deleted for good."
          }
          confirmLabel="Remove"
          cancelLabel="Cancel"
          busy={busyId === confirmRemove.id}
          busyLabel="Removing…"
          onConfirm={() => void remove(confirmRemove)}
          onCancel={() => setConfirmRemove(null)}
        />
      )}
    </div>
  );
}
