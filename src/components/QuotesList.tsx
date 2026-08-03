// Every quote the team has issued. Searchable, and any of them opens back into
// the editor — there's one shared account precisely so reps can pick up each
// other's work.
import { useEffect, useMemo, useState } from "react";
import {
  listQuotes,
  setQuoteStatus,
  deleteQuote,
  type QuoteStatus,
  type QuoteSummary,
} from "../lib/quotesRepo";
import { COMPANY_OPTIONS } from "../lib/companies";
import { money } from "../lib/format";

type Props = {
  onOpen: (id: string) => void;
  /** Id currently being opened, so that row can show progress and not be double-clicked. */
  openingId?: string | null;
  /** For the rep filter pills — same list the login screen and rep picker use. */
  signatories: string[];
  /** Whoever is signed in on this device — the filter defaults to just their quotes. */
  currentRep: string;
};

const ALL_REPS = "__all__";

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

export default function QuotesList({
  onOpen,
  openingId = null,
  signatories,
  currentRep,
}: Props) {
  const [rows, setRows] = useState<QuoteSummary[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | QuoteStatus>("all");
  // Defaults to whoever's signed in — with the archive shared across the whole
  // team, "everyone's quotes" is the wrong default the moment there's more than
  // a handful; a rep almost always wants their own first.
  const [repFilter, setRepFilter] = useState(
    signatories.includes(currentRep) ? currentRep : ALL_REPS
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh(term = search) {
    setLoading(true);
    setError("");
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

  // Search hits the database (it can match beyond the loaded page); status and
  // rep are local, since they're just narrowing what's already on screen.
  const visible = useMemo(() => {
    let out = rows;
    if (statusFilter !== "all") out = out.filter((r) => r.status === statusFilter);
    if (repFilter !== ALL_REPS) out = out.filter((r) => r.createdBy === repFilter);
    return out;
  }, [rows, statusFilter, repFilter]);

  async function changeStatus(id: string, status: QuoteStatus) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    try {
      await setQuoteStatus(id, status);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      void refresh();
    }
  }

  async function remove(row: QuoteSummary) {
    const label = `${row.quoteNumber} — ${row.customerName || "no customer"}`;
    if (!confirm(`Delete ${label}? This can't be undone.`)) return;
    try {
      await deleteQuote(row.id);
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="card quotes-card">
      <div className="rep-filter-row">
        <button
          className={repFilter === ALL_REPS ? "primary" : "ghost"}
          onClick={() => setRepFilter(ALL_REPS)}
        >
          All
        </button>
        {signatories.map((name) => (
          <button
            key={name}
            className={repFilter === name ? "primary" : "ghost"}
            onClick={() => setRepFilter(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="lines-table-head">
        <div>
          <h2 style={{ margin: 0 }}>Past quotes</h2>
          {!loading && (
            <div className="quotes-count">
              {rows.length === 0
                ? "Nothing saved yet"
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
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | QuoteStatus)}
          >
            <option value="all">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
          <button className="ghost" onClick={() => void refresh()}>
            Search
          </button>
        </div>
      </div>

      {error && (
        <div className="banner error" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="empty-hint">Loading…</div>
      ) : visible.length === 0 ? (
        <div className="empty-hint">
          <div className="empty-icon">📁</div>
          {rows.length === 0
            ? "No quotes saved yet. Generate one and it'll appear here."
            : "No quotes match that filter."}
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="lines-table quotes-table">
            <thead>
              <tr>
                <th>Quote no.</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Company</th>
                <th className="num" style={{ width: 110 }}>
                  Total (₹)
                </th>
                <th>By</th>
                <th>Status</th>
                <th style={{ width: 90 }}></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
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
                  <td className="quote-actions">
                    <button
                      className="ghost btn-sm"
                      onClick={() => onOpen(row.id)}
                      disabled={openingId !== null}
                    >
                      {openingId === row.id ? "Opening…" : "Open"}
                    </button>
                    <button
                      className="danger"
                      title="Delete quote"
                      onClick={() => void remove(row)}
                    >
                      🗑
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* No "back" button here on purpose — it lives in the header, in the same
          spot on every screen, so it doesn't move around as the list grows. */}
    </div>
  );
}
