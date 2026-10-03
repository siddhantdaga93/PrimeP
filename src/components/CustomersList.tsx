// The shared customer list: search, filter, add, edit, remove, restore — laid
// out like Past quotes so it reads as the same app. Everyone can do everything.
//
// Actions work on ticked rows from a bar above the table, like Past quotes'
// Download — so several customers can be removed or restored at once. Edit
// and New quote need exactly one; clicking a customer's name opens it too.
//
// The list itself lives in useCustomerDirectory (App.tsx), shared with the
// editor's Customer Name suggestions, so a change here shows up there at once.
import { useEffect, useMemo, useState } from "react";
import FilterSelect from "./FilterSelect";
import MultiSelectFilter from "./MultiSelectFilter";
import ConfirmModal from "./ConfirmModal";
import Pager from "./Pager";
import CustomerFormModal from "./CustomerFormModal";
import { formatDate } from "../lib/format";
import { kindAttnText } from "../lib/kindAttn";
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
import {
  NO_NAME,
  bulkOutcome,
  displayName,
  isRemoved,
  type BulkAction,
  type DirectoryCustomer,
} from "../lib/customerRecord";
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

/** A blank cell reads as a dash, not as a missing column. */
const dash = <span className="muted">—</span>;

export default function CustomersList({ customers, status, rep, onRefresh, onUpsert, onNewQuote }: Props) {
  const [filters, setFilters] = useState<CustomerFilters>(NO_CUSTOMER_FILTERS);
  const [page, setPage] = useState(1);
  /** The customer open in the form: a record to edit, "new" to add, null for none. */
  const [editing, setEditing] = useState<DirectoryCustomer | "new" | null>(null);
  /** Ticked rows, by id. Survive paging; only what's visible is acted on. */
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirmRemove, setConfirmRemove] = useState<DirectoryCustomer[] | null>(null);
  const [busy, setBusy] = useState(false);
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
    // Switching between the list and Show removed changes which actions make
    // sense — a tick carried across would act on rows no longer on screen.
    if (key === "showRemoved") setSelected(new Set());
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
  const removedTotal = useMemo(() => customers.filter((c) => isRemoved(c)).length, [customers]);
  const cities = useMemo(() => distinctCities(inView), [inView]);
  const states = useMemo(() => distinctStates(inView), [inView]);
  const addedBy = useMemo(() => distinctAddedBy(inView), [inView]);

  const visible = useMemo(() => applyCustomerFilters(customers, filters), [customers, filters]);
  const filterCount = activeCustomerFilterCount(filters);

  const totalPages = pageCount(visible.length, PAGE_SIZE);
  const safePage = clampPage(page, visible.length, PAGE_SIZE);
  const pageRows = useMemo(() => pageSlice(visible, safePage, PAGE_SIZE), [visible, safePage]);

  // What the action bar acts on: ticked AND visible — a tick hidden by a
  // filter would otherwise be removed without the rep seeing it's selected.
  const chosen = useMemo(() => visible.filter((c) => selected.has(c.id)), [visible, selected]);
  const pageChosen = pageRows.filter((c) => selected.has(c.id));
  const allPageChosen = pageRows.length > 0 && pageChosen.length === pageRows.length;
  const chosenOffPage = chosen.length - pageChosen.length;
  const one = chosen.length === 1 ? chosen[0] : null;

  // A just-saved customer may sort onto another page (a nameless one goes
  // last) — go to it, so the highlighted row is actually on screen.
  useEffect(() => {
    if (!highlightId) return;
    const i = visible.findIndex((c) => c.id === highlightId);
    if (i >= 0) setPage(Math.floor(i / PAGE_SIZE) + 1);
    // Only when a new row is highlighted — not on every later filter change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightId]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllOnPage() {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of pageRows) {
        if (allPageChosen) next.delete(c.id);
        else next.add(c.id);
      }
      return next;
    });
  }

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

  /**
   * Remove or restore every chosen customer. Each is its own guarded write,
   * so one that someone else has just changed fails on its own without
   * blocking the rest — the message names it (see bulkOutcome).
   */
  async function runBulk(action: BulkAction, targets: DirectoryCustomer[]) {
    setBusy(true);
    setError("");
    // Clear the last success too, or clearing the error would flash it back up.
    setNotice("");
    const done: string[] = [];
    const failed: { name: string; message: string }[] = [];
    let conflict = false;
    for (const c of targets) {
      try {
        const stored = action === "remove" ? await removeCustomer(c, rep) : await restoreCustomer(c, rep);
        onUpsert(stored);
        done.push(displayName(stored));
      } catch (err) {
        if (err instanceof CustomerConflictError) conflict = true;
        failed.push({ name: displayName(c), message: err instanceof Error ? err.message : String(err) });
      }
    }
    const outcome = bulkOutcome(action, done, failed);
    setNotice(outcome.notice);
    setError(outcome.error);
    setBusy(false);
    // Done — or failed for a reason worth a second try from a fresh list.
    if (done.length > 0 || conflict) {
      setConfirmRemove(null);
      setSelected(new Set());
    }
    if (conflict) await onRefresh();
  }

  const loading = customers.length === 0 && (status === "idle" || status === "loading");
  const n = chosen.length;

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
          {!filters.showRemoved && (
            <button className="primary" onClick={() => setEditing("new")}>
              + Add customer
            </button>
          )}
        </div>
      </div>

      <div className="quotes-toolbar">
        <div className="toolbar-row toolbar-row-chips">
          <MultiSelectFilter
            label="City"
            ariaLabel="Filter by city"
            values={filters.city}
            onChange={(v) => setFilter("city", v)}
            options={cities.map((c) => ({ value: c, label: c }))}
            searchable
            searchPlaceholder="Search cities…"
          />
          <MultiSelectFilter
            label="State"
            ariaLabel="Filter by state"
            values={filters.state}
            onChange={(v) => setFilter("state", v)}
            options={states.map((s) => ({ value: s, label: s }))}
          />
          <MultiSelectFilter
            label="Added by"
            ariaLabel="Filter by who added"
            values={filters.addedBy}
            onChange={(v) => setFilter("addedBy", v)}
            options={addedBy.map((a) => ({ value: a, label: a }))}
          />
          <FilterSelect
            label="Sort"
            ariaLabel="Sort customers"
            value={filters.sort}
            onChange={(v) => setFilter("sort", v as CustomerSortKey)}
            options={CUSTOMER_SORT_OPTIONS}
            triggerClassName="filter-chip"
          />
          {filterCount > 0 && (
            <button className="clear-chip" onClick={clearFilters}>
              ✕ Clear ({filterCount})
            </button>
          )}
          {/* Not a filter, and rarely wanted: a small, quiet control at the far
              end, away from the chips, so it isn't opened by accident. Nothing
              to show when nothing has been removed. */}
          {(filters.showRemoved || removedTotal > 0) && (
            <button
              className="removed-link"
              onClick={() => setFilter("showRemoved", !filters.showRemoved)}
              title={
                filters.showRemoved
                  ? "Go back to the customer list"
                  : "Customers that were removed. They are kept for 6 months."
              }
            >
              {filters.showRemoved ? "← Back to customers" : `🗑 Removed (${removedTotal})`}
            </button>
          )}
        </div>
      </div>

      {filters.showRemoved && (
        <div className="removed-banner" role="status">
          <strong>You're looking at removed customers.</strong>
          <span>They are kept for 6 months, then deleted for good. Tick one to restore it.</span>
        </div>
      )}

      {/* What to do with the ticked rows. Always shown, so the actions are
          discoverable before anything is ticked. */}
      {!loading && inView.length > 0 && (
        <div className={n > 0 ? "selection-bar has-selection" : "selection-bar"}>
          <span className="selection-count">
            {n === 0
              ? "Tick customers to act on them"
              : n === 1
                ? `1 selected: ${displayName(chosen[0])}`
                : `(${n}) selected`}
            {chosenOffPage > 0 && `, ${chosenOffPage} on other pages`}
          </span>
          <div className="selection-actions">
            {filters.showRemoved ? (
              <button className="btn-sm" disabled={n === 0 || busy} onClick={() => void runBulk("restore", chosen)}>
                {busy ? "Restoring…" : n > 1 ? `Restore (${n})` : "Restore"}
              </button>
            ) : (
              <>
                <button
                  className="btn-sm"
                  disabled={!one || busy}
                  onClick={() => one && onNewQuote(one)}
                  title={one ? "Start a new quote with this customer's details filled in" : "Tick one customer"}
                >
                  New quote
                </button>
                <button
                  className="btn-sm"
                  disabled={!one || busy}
                  onClick={() => one && setEditing(one)}
                  title={one ? undefined : "Tick one customer"}
                >
                  ✏️ Edit
                </button>
                <button
                  className="btn-sm selection-remove"
                  disabled={n === 0 || busy}
                  onClick={() => setConfirmRemove(chosen)}
                >
                  🗑 {n > 1 ? `Remove (${n})` : "Remove"}
                </button>
              </>
            )}
            {n > 0 && (
              <button className="link-btn" onClick={() => setSelected(new Set())} disabled={busy}>
                Clear selection
              </button>
            )}
          </div>
        </div>
      )}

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
        <div className="customers-table-wrap">
          <table className="lines-table quotes-table customers-table">
            <thead>
              <tr>
                <th className="quote-pick col-pick">
                  <input
                    type="checkbox"
                    aria-label="Select all customers on this page"
                    checked={allPageChosen}
                    ref={(el) => {
                      if (el) el.indeterminate = pageChosen.length > 0 && !allPageChosen;
                    }}
                    onChange={toggleAllOnPage}
                  />
                </th>
                <th className="num col-no">No.</th>
                <th className="col-name">Customer</th>
                <th className="col-attn">Kind Attn</th>
                <th className="col-city">City</th>
                <th className="col-state">State</th>
                <th className="col-mobile">Mobile</th>
                <th className="col-email">Email</th>
                <th className="col-gst">GST</th>
                <th className="col-person">Added by</th>
                <th className="col-date">Added on</th>
                <th className="col-person">{filters.showRemoved ? "Removed by" : "Edited by"}</th>
                <th className="col-date">{filters.showRemoved ? "Removed on" : "Edited on"}</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((c) => {
                const byWhom = filters.showRemoved ? c.removedBy : c.updatedBy;
                const onWhen = filters.showRemoved ? (c.removedAt ?? "") : c.updatedBy ? c.updatedAt : "";
                const rowClass = [
                  selected.has(c.id) ? "is-selected" : "",
                  c.id === highlightId ? "is-highlighted" : "",
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <tr key={c.id} className={rowClass || undefined}>
                    <td className="quote-pick col-pick">
                      <input
                        type="checkbox"
                        aria-label={`Select ${displayName(c)}`}
                        checked={selected.has(c.id)}
                        onChange={() => toggle(c.id)}
                      />
                    </td>
                    <td className="num col-no">{c.customerNo ?? dash}</td>
                    <td className="col-name">
                      <div className="name-cell">
                        {filters.showRemoved ? (
                          <span className="cell-clip" title={c.name}>
                            {c.name || <span className="muted">{NO_NAME}</span>}
                          </span>
                        ) : (
                          <button
                            className="customer-name-link"
                            onClick={() => setEditing(c)}
                            title={c.name ? `${c.name} — open to view or edit` : "Open to view or edit"}
                          >
                            {c.name || <span className="muted">{NO_NAME}</span>}
                          </button>
                        )}
                        {c.notes && (
                          <span className="customer-notes-mark" title={c.notes} aria-label="Has notes">
                            📝
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="col-attn">
                      {kindAttnText(c.kindAttnTitle, c.kindAttnName) || dash}
                    </td>
                    <td className="col-city">{c.city || dash}</td>
                    <td className="col-state">{c.state || dash}</td>
                    <td className="col-mobile">{c.mobile || dash}</td>
                    <td className="col-email">
                      {c.email ? (
                        <span className="cell-clip" title={c.email}>
                          {c.email}
                        </span>
                      ) : (
                        dash
                      )}
                    </td>
                    <td className="col-gst">{c.gst || dash}</td>
                    <td className="col-person">{c.createdBy || dash}</td>
                    <td className="col-date">{formatDate(c.createdAt) || dash}</td>
                    <td className="col-person">{byWhom || dash}</td>
                    <td className="col-date">{formatDate(onWhen) || dash}</td>
                  </tr>
                );
              })}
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
            setSelected(new Set());
            showSaved(c, `✓ ${displayName(c)} ${how}.`);
          }}
          onConflict={(message) => void handleConflict(message)}
          onClose={() => setEditing(null)}
        />
      )}

      {confirmRemove && (
        <ConfirmModal
          title={
            confirmRemove.length === 1
              ? `Remove ${displayName(confirmRemove[0])}?`
              : `Remove ${confirmRemove.length} customers?`
          }
          message={
            (confirmRemove.length > 1 ? `${namesList(confirmRemove)}. ` : "") +
            (confirmRemove.length === 1 ? "It disappears" : "They disappear") +
            " from this list and from Customer Name suggestions. Past quotes aren't affected. " +
            "Restore it from Removed within 6 months; after that it's deleted for good."
          }
          confirmLabel={confirmRemove.length === 1 ? "Remove" : `Remove (${confirmRemove.length})`}
          cancelLabel="Cancel"
          busy={busy}
          busyLabel="Removing…"
          onConfirm={() => void runBulk("remove", confirmRemove)}
          onCancel={() => setConfirmRemove(null)}
        />
      )}
    </div>
  );
}

/** "A, B, C and 4 more" — enough to recognise what's about to go. */
function namesList(list: DirectoryCustomer[]): string {
  const SHOWN = 5;
  const names = list.slice(0, SHOWN).map(displayName);
  const rest = list.length - names.length;
  return rest > 0 ? `${names.join(", ")} and ${rest} more` : names.join(", ");
}
