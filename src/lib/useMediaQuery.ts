import { useEffect, useState } from "react";

/** True while `query` matches — e.g. `useMediaQuery("(min-width: 980px)")`.
 * Re-evaluates on resize/orientation change via the media query's own
 * change event, not a resize listener, so it only re-renders when the
 * match actually flips. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : false
  );

  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);

  return matches;
}
