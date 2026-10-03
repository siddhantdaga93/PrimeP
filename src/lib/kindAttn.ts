// How a contact person is written, in one place.
//
// The title is stored as "Mr" / "Mrs" / "Ms" (older data and the database use
// that spelling), but everything the app shows is capitals, like the rest of a
// quote. Every screen goes through here rather than joining the two fields
// itself, so the next one added can't show "Mr" by accident.

/** "Mr" -> "MR". Blank stays blank. */
export function titleCaps(title: string | null | undefined): string {
  return (title ?? "").trim().toUpperCase();
}

/** "MR G S GANALINGAMURTHY", or just the name, or just the title when that is all there is. */
export function kindAttnText(
  title: string | null | undefined,
  name: string | null | undefined
): string {
  return [titleCaps(title), (name ?? "").trim()].filter(Boolean).join(" ");
}
