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

/** Today's date as dd.mm.yyyy. */
export function todayDDMMYYYY(d: Date = new Date()): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}
