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
  // Read through the same split, so a name that already carries its title ("MR VISHAL")
  // can't show it twice in a list.
  const { title: inName, rest } = splitLeadingTitle((name ?? "").trim());
  return [titleCaps(inName || title), rest.trim()].filter(Boolean).join(" ");
}

/**
 * A contact name that starts with its own title ("MR VISHAL" typed into the name
 * box while "Mr" is also picked in the title box), split back into the two.
 * Only a title followed by something counts: "MR" alone, or a name that merely
 * begins with those letters ("MRUTHYUNJAYA"), is left exactly as it is.
 */
export function splitLeadingTitle(name: string): { title: "Mr" | "Mrs" | "Ms" | ""; rest: string } {
  const m = /^\s*(MR|MRS|MS)\.?\s+(\S.*)$/i.exec(name);
  if (!m) return { title: "", rest: name };
  const word = m[1].toUpperCase();
  return { title: word === "MR" ? "Mr" : word === "MRS" ? "Mrs" : "Ms", rest: m[2] };
}

/** A customer's contact fields with any title typed into the name moved to the title box. */
export function tidyKindAttn<T extends { kindAttnTitle: string; kindAttnName: string }>(c: T): T {
  const { title, rest } = splitLeadingTitle(c.kindAttnName);
  if (!title) return c;
  return { ...c, kindAttnTitle: title, kindAttnName: rest };
}
