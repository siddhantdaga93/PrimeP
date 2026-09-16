// Which catalogue-fetch failures are worth waiting out.
//
// The one that prompted this: "JWT issued at future". The login token is minted
// by Supabase Auth and checked by the project's API server (PostgREST), which
// run on different machines. When the API server's clock is a little behind
// Auth's, a token used the instant it is issued looks like it comes from the
// future and is refused. The catalogue loads the moment sign-in completes, so
// it is exactly the request that hits this — and a single failure used to park
// the whole session on cached prices behind a banner until someone clicked
// Retry. The token becomes valid a few seconds later on its own, so waiting
// and trying again is the complete fix; nothing on the rep's machine is wrong.

export type FetchFailure = "clock" | "expired" | "network" | "other";

export function classifyCatalogueError(message: string): FetchFailure {
  const m = message.toLowerCase();
  // PGRST303 is PostgREST's code for a token whose time claims don't hold yet.
  if (m.includes("issued at future") || m.includes("pgrst303") || m.includes("not yet valid")) {
    return "clock";
  }
  if (m.includes("jwt expired") || m.includes("token is expired")) return "expired";
  if (
    m.includes("failed to fetch") ||
    m.includes("networkerror") ||
    m.includes("load failed") ||
    m.includes("fetch failed") ||
    m.includes("timeout") ||
    m.includes("timed out") ||
    m.includes("gateway")
  ) {
    return "network";
  }
  return "other";
}

/** An RLS or schema error won't fix itself by waiting — surface it at once. */
export const isTransient = (kind: FetchFailure) => kind !== "other";

/**
 * Gaps between attempts. About 12 seconds in all: comfortably longer than the
 * clock gap seen in practice, short enough that a real outage still reaches
 * the banner quickly.
 */
export const CATALOGUE_RETRY_DELAYS_MS = [1500, 3500, 7000] as const;
