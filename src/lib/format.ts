// Formatting helpers — spec §1.

const inr = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Money with grouping + 2 decimals, no currency symbol (matches the printed template). */
export function money(n: number): string {
  if (!Number.isFinite(n)) return "0.00";
  return inr.format(n);
}

/** Same as money() but prefixed with the rupee symbol for on-screen UI. */
export function rupees(n: number): string {
  return "₹" + money(n);
}

/** A stored timestamp as "30 Sep 2026"; blank if it can't be read. */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/** A stored timestamp as "30 Sep 2026, 4:15 pm"; blank if it can't be read. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  return `${formatDate(iso)}, ${time.toLowerCase()}`;
}

/** Today's date as dd.mm.yyyy. */
export function todayDDMMYYYY(d: Date = new Date()): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}
