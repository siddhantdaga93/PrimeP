// Loading the catalogue from Supabase, with the existing fallbacks kept intact.
//
// Order: Supabase -> localStorage cache -> bundled CSV. The bundled CSV is the
// reason the app opens instantly and keeps working offline or during a Supabase
// outage, so it stays even though the database is now the source of truth.
//
// Supabase reads require a signed-in session (RLS). Signed out, this returns the
// bundled data, which is correct: the login screen is showing anyway.
import type { Config, PriceRow, BaseUnit, PriceUnitBasis } from "./types";
import { loadSeed } from "./sheet";
import { supabase, supabaseConfigured } from "../lib/supabase";
import { DEFAULT_CONFIG_FALLBACK } from "../lib/constants";
import { CATALOGUE_RETRY_DELAYS_MS, classifyCatalogueError, isTransient } from "../lib/catalogueRetry";

export type CatalogueSource = "supabase" | "cache" | "seed";

export type CatalogueResult = {
  prices: PriceRow[];
  config: Config;
  source: CatalogueSource;
  cachedAt?: string;
  error?: string;
};

const CACHE_KEY = "catalogueCacheV1";

// PostgREST caps a response at 1,000 rows by default and the catalogue is
// larger, so pages are fetched explicitly rather than silently truncated.
const PAGE_SIZE = 1000;

type ProductRow = {
  category: string;
  product_family: string;
  size_mm: number | string;
  od_mm: number | string | null;
  size_inch: string;
  spec: string;
  joint: string;
  standard: string;
  unit: string;
  price_unit_basis: string;
  list_price: number | string;
  packet: string | null;
  box: string | null;
  source: string | null;
};

function toPriceRow(r: ProductRow): PriceRow {
  const od = r.od_mm == null ? NaN : Number(r.od_mm);
  return {
    category: r.category,
    productFamily: r.product_family,
    sizeMM: Number(r.size_mm) || 0,
    odMM: Number.isFinite(od) && od > 0 ? od : undefined,
    sizeInch: r.size_inch ?? "",
    spec: r.spec ?? "",
    joint: r.joint ?? "",
    standard: r.standard ?? "",
    unit: r.unit as BaseUnit,
    priceUnitBasis: r.price_unit_basis as PriceUnitBasis,
    listPricePerUnit: Number(r.list_price),
    source: r.source ?? "",
    packet: r.packet ?? "",
    box: r.box ?? "",
  };
}

function configFromRows(rows: { key: string; value: string }[]): Config {
  const signatories: string[] = [];
  const freightOptions: string[] = [];
  const paymentOptions: string[] = [];
  // Widened to string: DEFAULT_CONFIG_FALLBACK is `as const`, so these would
  // otherwise be literal types that nothing from the database can be assigned to.
  let termGst: string = DEFAULT_CONFIG_FALLBACK.termGst;
  let termInsurance: string = DEFAULT_CONFIG_FALLBACK.termInsurance;
  let termDelivery: string = DEFAULT_CONFIG_FALLBACK.termDelivery;
  let termInspection: string = DEFAULT_CONFIG_FALLBACK.termInspection;
  let termUnload: string = DEFAULT_CONFIG_FALLBACK.termUnload;

  for (const { key, value } of rows) {
    switch (key) {
      case "signatory":
        signatories.push(value);
        break;
      case "freight":
        freightOptions.push(value);
        break;
      case "payment":
        paymentOptions.push(value);
        break;
      case "term_gst":
        termGst = value;
        break;
      case "term_insurance":
        termInsurance = value;
        break;
      case "term_delivery":
        termDelivery = value;
        break;
      case "term_inspection":
        termInspection = value;
        break;
      case "term_unload":
        termUnload = value;
        break;
    }
  }

  return {
    signatories,
    freightOptions,
    paymentOptions,
    termGst,
    termInsurance,
    termDelivery,
    termInspection,
    termUnload,
  };
}

type CachedCatalogue = { prices: PriceRow[]; config: Config | null; cachedAt: string };

function looksLikeConfig(x: unknown): x is Config {
  const c = x as Config | null;
  return Boolean(c && typeof c === "object" && Array.isArray(c.signatories) && c.signatories.length > 0);
}

function readCache(): CachedCatalogue | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { prices: PriceRow[]; config?: unknown; cachedAt: string };
    if (!Array.isArray(parsed.prices) || parsed.prices.length === 0) return null;
    // Caches written before the config was kept have prices only.
    return {
      prices: parsed.prices,
      config: looksLikeConfig(parsed.config) ? parsed.config : null,
      cachedAt: parsed.cachedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Prices *and* settings (signatories, freight/payment options, terms), so a rep
 * working offline gets the same dropdowns and terms as online — not the
 * bundled copy's, which lag behind whatever was changed in the database.
 */
function writeCache(prices: PriceRow[], config: Config): void {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ prices, config, cachedAt: new Date().toISOString() })
    );
  } catch {
    /* quota or private mode — the app still works from the live fetch */
  }
}

/**
 * Fetch the catalogue, retrying briefly on an empty result.
 *
 * Straight after sign-in the session exists but the access token hasn't always
 * reached PostgREST yet. RLS then answers with *no rows* rather than an error,
 * which is indistinguishable from an empty catalogue — so the first load after
 * logging in would quietly fall back to the bundled CSV and serve stale prices
 * behind a banner most people wouldn't read. A couple of short retries covers
 * the gap; a genuinely empty table still ends up on the seed, which is right.
 */
async function fetchProductsWithRetry(attempts = 3): Promise<PriceRow[]> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const prices = await fetchAllProducts();
    if (prices.length > 0) return prices;
    if (attempt < attempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
  return [];
}

async function fetchAllProducts(): Promise<PriceRow[]> {
  const client = supabase!;
  const out: PriceRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from("products")
      .select("*")
      .eq("is_active", true)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as ProductRow[];
    out.push(...page.map(toPriceRow));
    if (page.length < PAGE_SIZE) break;
  }
  return out;
}

async function fetchLive(): Promise<{ prices: PriceRow[]; config: Config }> {
  const [prices, configRes] = await Promise.all([
    fetchProductsWithRetry(),
    supabase!.from("app_config").select("key,value").order("key").order("sort_order"),
  ]);
  if (prices.length === 0) throw new Error("No products returned");
  if (configRes.error) throw new Error(configRes.error.message);
  return { prices, config: configFromRows(configRes.data ?? []) };
}

/**
 * Ride out failures that clear on their own — above all "JWT issued at future"
 * straight after sign-in (see catalogueRetry.ts) — before falling back to the
 * cache. Anything waiting can't fix is rethrown on the first attempt.
 */
async function fetchLiveWithRetry(): Promise<{ prices: PriceRow[]; config: Config }> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fetchLive();
    } catch (err) {
      const kind = classifyCatalogueError(err instanceof Error ? err.message : String(err));
      if (!isTransient(kind) || attempt >= CATALOGUE_RETRY_DELAYS_MS.length) throw err;
      // eslint-disable-next-line no-console
      console.warn(`[catalogue] ${kind} error, retrying:`, err);
      if (kind === "expired") await supabase!.auth.refreshSession().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, CATALOGUE_RETRY_DELAYS_MS[attempt]));
    }
  }
}

/** Supabase -> cache -> bundled CSV. Never throws; the app always gets a catalogue. */
export async function loadCatalogue(): Promise<CatalogueResult> {
  const seed = loadSeed();

  if (!supabaseConfigured || !supabase) {
    return { prices: seed.prices, config: seed.config, source: "seed" };
  }

  try {
    // Inside the try on purpose: getSession() touches the network when it needs
    // to refresh an expired token, so a blip here used to escape this function's
    // "never throws" contract as an unhandled rejection — no banner, and the
    // stale seed prices silently in use.
    //
    // RLS means a signed-out read returns nothing, which would look like an empty
    // catalogue rather than an error. Don't even try until there's a session.
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      return { prices: seed.prices, config: seed.config, source: "seed" };
    }

    const live = await fetchLiveWithRetry();
    // An empty config table shouldn't wipe the signatory list.
    const config = live.config.signatories.length > 0 ? live.config : seed.config;
    writeCache(live.prices, config);
    return { prices: live.prices, config, source: "supabase" };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // The banner used to show a generic "unreachable" line with no way to see
    // why — logged here so the real cause (auth vs. network vs. RLS) is always
    // one DevTools console open away instead of a guess.
    // eslint-disable-next-line no-console
    console.error("[catalogue] live fetch failed, falling back:", err);
    const cached = readCache();
    if (cached) {
      return {
        prices: cached.prices,
        config: cached.config ?? seed.config,
        source: "cache",
        cachedAt: cached.cachedAt,
        error: message,
      };
    }
    return { prices: seed.prices, config: seed.config, source: "seed", error: message };
  }
}

/**
 * The catalogue as last stored on this computer, without touching the network
 * — for working offline, where every request would only wait and fail.
 */
export function loadCachedCatalogue(): CatalogueResult {
  const seed = loadSeed();
  const cached = readCache();
  if (cached) {
    return {
      prices: cached.prices,
      config: cached.config ?? seed.config,
      source: "cache",
      cachedAt: cached.cachedAt,
    };
  }
  return { prices: seed.prices, config: seed.config, source: "seed" };
}
