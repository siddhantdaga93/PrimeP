// Every quote the team has issued. Searchable, and any of them opens back into
// the editor — there's one shared account precisely so reps can pick up each
// other's work.
import { useEffect, useMemo, useState } from "react";
import {
  listQuotes,
  setQuoteStatus,
  deleteQuote,
  loadQuote,
  LIST_LIMIT,
  type QuoteStatus,
  type QuoteSummary,
} from "../lib/quotesRepo";
import { COMPANY_OPTIONS } from "../lib/companies";
import { money } from "../lib/format";
import { quoteDocument, downloadFileName, type QuoteDocument } from "../lib/quoteDocument";
import QuotePrintBatch from "./QuotePrintBatch";
import ConfirmModal from "./ConfirmModal";
import {
  PAGE_SIZE,
  GAP,
  clampPage,
  pageCount,
  pageSlice,
  pageRangeLabel,
  pageNumbers,
} from "../lib/paginate";
import {
  applyQuoteFilters,
  activeFilterCount,
  distinctCustomers,
  NO_FILTERS,
  PERIOD_OPTIONS,
  SORT_OPTIONS,
  type QuoteFilters,
  type DatePeriod,
  type SortKey,
} from "../lib/quoteFilters";

type Props = {
  onOpen: (id: string) => void;
  /** Id currently being opened, so that row can show progress and not be double-clicked. */
  openingId?: string | null;
  /** For the rep filter pills — same list the login screen and rep picker use. */
  signatories: string[];
  /** Whoever is signed in on this device — the filter defaults to just their quotes. */
  currentRep: string;
};

// Lifecycle order, not alphabetical — this is the order the dropdown offers.
const STATUSES: QuoteStatus[] = ["draft", "sent", "bidding", "won", "lost"];

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function companyLabel(key: string): string {
  return COMPANY_OPTIONS.find((c) => c.key === key)?.label ?? key;
}

/**
 * Prev / page numbers / Next.
 *
 * Numbered rather than "load more": a rep looking for a quote from two months
 * ago wants to jump, and — unlike an infinite scroll — the list stays a fixed
 * height, so the row under the cursor doesn't move while it loads.
 */
function Pager({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav className="pager no-print" aria-label="Pages">
      <button
        className="pager-btn"
        onClick={() => onPage(page - 1)}
        disabled={page === 1}
        aria-label="Previous page"
      >
        ‹<span className="pager-word"> Prev</span>
      </button>
      <div className="pager-nums">
        {pageNumbers(page, totalPages).map((token, i) =>
          token === GAP ? (
            // Decorative: the pages it stands for are reachable through the
            // numbers either side, so there's nothing here to announce.
            <span key={`gap-${i}`} className="pager-gap" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={token}
              className={token === page ? "pager-btn is-current" : "pager-btn"}
              onClick={() => onPage(token)}
              aria-label={`Page ${token}`}
              aria-current={token === page ? "page" : undefined}
            >
              {token}
            </button>
          )
        )}
      </div>
      <button
        className="pager-btn"
        onClick={() => onPage(page + 1)}
        disabled={page === totalPages}
        aria-label="Next page"
      >
        <span className="pager-word">Next </span>›
      </button>
    </nav>
  );
}

export default function QuotesList({
  onOpen,
  openingId = null,
  signatories,
  currentRep,
}: Props) {
  const [rows, setRows] = useState<QuoteSummary[]>([]);
  const [search, setSearch] = useState("");
  // Rep defaults to whoever's signed in — with the archive shared across the
  // whole team, "everyone's quotes" is the wrong default the moment there's
  // more than a handful; a rep almost always wants their own first.
  const [filters, setFilters] = useState<QuoteFilters>(() => ({
    ...NO_FILTERS,
    rep: signatories.includes(currentRep) ? currentRep : "",
  }));
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  /** Ticked quotes, by id. Survives filtering, but only what's on screen downloads. */
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [preparing, setPreparing] = useState(false);
  const [batch, setBatch] = useState<{ docs: QuoteDocument[]; title: string } | null>(null);
  /** Set while the delete-confirmation modal is up for this row. */
  const [confirmDelete, setConfirmDelete] = useState<QuoteSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  /** Change one filter, leaving the rest alone. */
  function setFilter<K extends keyof QuoteFilters>(key: K, value: QuoteFilters[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    // Whatever page 4 held, it isn't what the rep just asked to see.
    setPage(1);
  }

  /** Clear every filter but the sort order, which isn't one. */
  function clearFilters() {
    setFilters({ ...NO_FILTERS, sort: filters.sort });
    setPage(1);
  }

  async function refresh(term = search) {
    setLoading(true);
    setError("");
    setPage(1);
    try {
      setRows(await listQuotes(term));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Search hits the database (it can match beyond the loaded page); everything
  // else is local, since it only narrows what's already on screen.
  const visible = useMemo(() => applyQuoteFilters(rows, filters), [rows, filters]);
  // Built from the unfiltered rows so choosing a customer never empties the
  // dropdown that chose them.
  const customers = useMemo(() => distinctCustomers(rows), [rows]);
  const activeCount = activeFilterCount(filters);

  // What Download acts on: ticked AND visible. A quote ticked and then hidden by
  // a filter would otherwise land in the PDF without the rep being able to see
  // that it's selected.
  const chosen = useMemo(() => visible.filter((r) => selected.has(r.id)), [visible, selected]);

  // Paging is worked out during the render rather than stored, so a page that
  // stops existing — the rep deleted the last row on it, or narrowed a filter —
  // can never leave a blank table behind.
  const totalPages = pageCount(visible.length, PAGE_SIZE);
  const safePage = clampPage(page, visible.length, PAGE_SIZE);
  const pageRows = useMemo(() => pageSlice(visible, safePage, PAGE_SIZE), [visible, safePage]);

  // The header tick-box acts on this page only — it can't claim to select
  // what isn't on screen. Ticks themselves survive paging, so a rep can
  // gather a batch across several pages; the Download button counts them all.
  const pageChosen = pageRows.filter((r) => selected.has(r.id));
  const allPageChosen = pageRows.length > 0 && pageChosen.length === pageRows.length;
  const chosenOffPage = chosen.length - pageChosen.length;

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
      for (const r of pageRows) {
        if (allPageChosen) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  }

  async function download() {
    if (chosen.length === 0) return;
    setPreparing(true);
    setError("");
    try {
      // The list only holds summaries; the lines and terms have to be fetched.
      const loaded = await Promise.all(chosen.map((r) => loadQuote(r.id)));
      setBatch({
        docs: loaded.map((l) => quoteDocument(l.quote)),
        title: downloadFileName(chosen),
      });
    } catch (err) {
      setError(
        `Couldn't prepare the download: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setPreparing(false);
    }
  }

  async function changeStatus(id: string, status: QuoteStatus) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    try {
      await setQuoteStatus(id, status);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      void refresh();
    }
  }

  /**
   * Deleting isn't the normal way a quote's life ends — lost, cancelled and
   * superseded quotes all just sit in the archive with a status, which is why
   * Revise files a new record rather than overwriting the old one. This is
   * for a genuine mistake (a test entry, a duplicate save), so it asks for
   * more than a reflex click: a real modal instead of the browser's own
   * confirm() — which most people dismiss on muscle memory — and the quote
   * number typed back in, copied off the row it names, before Delete
   * unlocks.
   */
  async function remove(row: QuoteSummary) {
    setDeleting(true);
    setError("");
    try {
      await deleteQuote(row.id);
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      setConfirmDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      // Leave the modal up — a rep who just typed the number out shouldn't
      // have to find the row and start over because of a network blip.
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="card quotes-card">
      <div className="lines-table-head">
        <div>
          <h2 style={{ margin: 0 }}>Past quotes</h2>
          {!loading && (
            <div className="quotes-count">
              {rows.length === 0
                ? "Nothing saved yet"
                : totalPages > 1
                  ? `Showing ${pageRangeLabel(safePage, visible.length, PAGE_SIZE)}`
                  : `${visible.length} of ${rows.length} quote${rows.length === 1 ? "" : "s"}`}
            </div>
          )}
        </div>
        <div className="quotes-filters">
          <div className="search-wrap">
            <span className="search-icon">⌕</span>
            <input
              className="quotes-search"
              placeholder="Search customer or quote no…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void refresh();
              }}
            />
          </div>
          <button className="ghost" onClick={() => void refresh()}>
            Search
          </button>
          <button
            className="primary quotes-download"
            onClick={() => void download()}
            disabled={chosen.length === 0 || preparing || batch !== null}
            title={
              chosen.length === 0
                ? "Tick quotes in the list to download them"
                : chosenOffPage > 0
                  ? `Includes ${chosenOffPage} ticked on other pages. Opens the print dialog — choose Save as PDF`
                  : "Opens the print dialog — choose Save as PDF"
            }
          >
            {preparing
              ? "Preparing…"
              : chosen.length === 0
                ? "⬇ Download"
                : `⬇ Download ${chosen.length}`}
          </button>
        </div>
      </div>

      {/* One toolbar, two rows: who (rep pills — the filter almost every rep
          changes, worth the horizontal space as real buttons) and what (the
          rest, as compact chips). Grouped in a single tinted panel rather than
          two independently-bordered sections, so it reads as one control
          surface instead of two unrelated strips stacked with dead space
          between them. */}
      <div className="quotes-toolbar">
        <div className="toolbar-row">
          <button
            className={filters.rep === "" ? "primary" : "ghost"}
            onClick={() => setFilter("rep", "")}
          >
            All
          </button>
          {signatories.map((name) => (
            <button
              key={name}
              className={filters.rep === name ? "primary" : "ghost"}
              onClick={() => setFilter("rep", name)}
            >
              {name}
            </button>
          ))}
        </div>

        <div className="toolbar-row toolbar-row-chips">
          <label className="filter-chip">
            <span className="filter-chip-label">Company</span>
            <select
              value={filters.company}
              onChange={(e) => setFilter("company", e.target.value)}
            >
              <option value="">All</option>
              {COMPANY_OPTIONS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-chip">
            <span className="filter-chip-label">Customer</span>
            <select
              value={filters.customer}
              onChange={(e) => setFilter("customer", e.target.value)}
            >
              <option value="">All ({customers.length})</option>
              {customers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-chip">
            <span className="filter-chip-label">Status</span>
            <select
              value={filters.status}
              onChange={(e) => setFilter("status", e.target.value)}
            >
              <option value="">All</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-chip">
            <span className="filter-chip-label">Date</span>
            <select
              value={filters.period}
              onChange={(e) => setFilter("period", e.target.value as DatePeriod)}
            >
              {PERIOD_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-chip">
            <span className="filter-chip-label">Sort</span>
            <select
              value={filters.sort}
              onChange={(e) => setFilter("sort", e.target.value as SortKey)}
            >
              {SORT_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          {/* Only offered when something is actually hidden — otherwise it's a
              control that visibly does nothing. */}
          {activeCount > 0 && (
            <button className="clear-chip" onClick={clearFilters}>
              ✕ Clear {activeCount}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="banner error" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      {/* A full load means there are older quotes this screen can't see. Say so
          — the filters only narrow what's loaded, so without this the archive
          would appear to simply stop. */}
      {!loading && rows.length >= LIST_LIMIT && (
        <div className="banner" style={{ marginBottom: 12 }}>
          Showing the {LIST_LIMIT} most recent quotes. Older ones are still saved — search
          by customer or quote number to find them.
        </div>
      )}

      {loading ? (
        <div className="empty-hint">Loading…</div>
      ) : visible.length === 0 ? (
        <div className="empty-hint">
          <div className="empty-icon">📁</div>
          {rows.length === 0 ? (
            "No quotes saved yet. Generate one and it'll appear here."
          ) : (
            <>
              None of the {rows.length} loaded quote{rows.length === 1 ? "" : "s"} match
              these filters.
              {/* The way out, offered where the rep is actually looking rather
                  than back up in the bar they've scrolled past. */}
              {activeCount > 0 && (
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
          <table className="lines-table quotes-table">
            <thead>
              <tr>
                <th className="quote-pick">
                  <input
                    type="checkbox"
                    aria-label="Select all quotes on this page"
                    checked={allPageChosen}
                    ref={(el) => {
                      if (el) el.indeterminate = pageChosen.length > 0 && !allPageChosen;
                    }}
                    onChange={toggleAllOnPage}
                  />
                </th>
                <th>Quote no.</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Company</th>
                <th className="num" style={{ width: 110 }}>
                  Total (₹)
                </th>
                <th>By</th>
                <th>Status</th>
                <th className="quote-actions" aria-label="Actions"></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => (
                <tr key={row.id} className={selected.has(row.id) ? "is-selected" : undefined}>
                  <td className="quote-pick">
                    <input
                      type="checkbox"
                      aria-label={`Select ${row.quoteNumber || "quote"}`}
                      checked={selected.has(row.id)}
                      onChange={() => toggle(row.id)}
                    />
                  </td>
                  <td className="quote-no">{row.quoteNumber || "—"}</td>
                  <td>{formatDate(row.createdAt)}</td>
                  <td>
                    {row.customerName || <span className="muted">—</span>}
                    {row.customerCity && <div className="parse-reason">{row.customerCity}</div>}
                  </td>
                  <td>{companyLabel(row.company)}</td>
                  <td className="num">{money(row.grandTotal)}</td>
                  <td>{row.createdBy || <span className="muted">—</span>}</td>
                  <td>
                    <select
                      className={`status-select status-${row.status}`}
                      value={row.status}
                      onChange={(e) => void changeStatus(row.id, e.target.value as QuoteStatus)}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s[0].toUpperCase() + s.slice(1)}
                        </option>
                      ))}
                    </select>
                  </td>
                  {/* Just Open here. Edit, Revise and Duplicate live on the opened
                      quote, where the rep can see what they're acting on. The
                      flex layout sits on an inner div, not the <td>: a flex
                      <td> stops being a table cell, so it didn't stretch to the
                      row's height and its border drifted out of line. */}
                  <td className="quote-actions">
                    <div className="quote-actions-inner">
                      <button
                        className="quote-open"
                        onClick={() => onOpen(row.id)}
                        disabled={openingId !== null}
                      >
                        {openingId === row.id ? "Opening…" : "Open"}
                      </button>
                      <button
                        className="quote-delete"
                        title="Delete quote"
                        aria-label="Delete quote"
                        onClick={() => setConfirmDelete(row)}
                      >
                        🗑
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={safePage} totalPages={totalPages} onPage={setPage} />
        </div>
      )}

      {batch && (
        <QuotePrintBatch docs={batch.docs} title={batch.title} onDone={() => setBatch(null)} />
      )}

      {confirmDelete && (
        <ConfirmModal
          title="Delete this quote?"
          message={`${confirmDelete.quoteNumber || "This quote"} — ${
            confirmDelete.customerName || "no customer"
          } will be permanently deleted. This can't be undone, and it can't be recovered from Past quotes afterwards.`}
          confirmLabel="Delete permanently"
          cancelLabel="Cancel"
          busy={deleting}
          busyLabel="Deleting…"
          // A blank Quote No. happens (an early draft, an unnumbered import) —
          // there's nothing on the row worth typing back exactly in that case,
          // so it falls back to a fixed word rather than something error-prone
          // like the full customer name.
          typeToConfirm={confirmDelete.quoteNumber.trim() || "DELETE"}
          onConfirm={() => void remove(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      {/* No "back" button here on purpose — it lives in the header, in the same
          spot on every screen, so it doesn't move around as the list grows. */}
    </div>
  );
}
