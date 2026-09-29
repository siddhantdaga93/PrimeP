import { GAP, pageNumbers } from "../lib/paginate";

/**
 * Prev / page numbers / Next.
 *
 * Numbered rather than "load more": a rep looking for a quote from two months
 * ago wants to jump, and — unlike an infinite scroll — the list stays a fixed
 * height, so the row under the cursor doesn't move while it loads.
 */
export default function Pager({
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
