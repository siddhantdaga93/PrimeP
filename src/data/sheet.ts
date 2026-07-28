// Price + config source — spec §4.
// Strategy: the provided CSVs are bundled as built-in seed data so the app always
// works offline. If VITE_SHEET_ID is set, we fetch live data from the published
// Google Sheet and override; on any failure we fall back to the localStorage cache,
// then to the bundled seed. A Sheet outage can never block the app from opening.

import Papa from "papaparse";
import type { Config, PriceRow, BaseUnit, PriceUnitBasis } from "./types";
import { DEFAULT_CONFIG_FALLBACK } from "../lib/constants";

// Bundled seed CSVs (imported as raw text by Vite).
import pricesSeedCsv from "./prices.seed.csv?raw";
import configSeedCsv from "./config.seed.csv?raw";

const SHEET_ID = (import.meta.env.VITE_SHEET_ID ?? "").trim();
const CACHE_KEY = "priceCacheV1";

export type LoadResult = {
  prices: PriceRow[];
  config: Config;
  // Where the price data came from, for the UI banner.
  source: "sheet" | "cache" | "seed";
  cachedAt?: string; // ISO date, present when source === "cache"
  error?: string; // set when the live fetch failed
};

function gvizUrl(sheet: string): string {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${sheet}`;
}

// --- CSV helpers ---------------------------------------------------------

/** Normalise a header name: lower-case, strip all whitespace. */
function normHeader(h: string): string {
  return h.toLowerCase().replace(/\s+/g, "");
}

/** Parse a possibly comma-grouped numeric string ("1,277" -> 1277). "" / "NA" -> NaN. */
function parseNum(raw: unknown): number {
  if (raw == null) return NaN;
  const s = String(raw).trim().replace(/,/g, "");
  if (s === "" || /^na$/i.test(s)) return NaN;
  return Number(s);
}

function str(raw: unknown): string {
  return raw == null ? "" : String(raw).trim();
}

/** Build a case/space-insensitive accessor over a parsed CSV row. */
function fieldGetter(row: Record<string, unknown>) {
  const map = new Map<string, unknown>();
  for (const key of Object.keys(row)) map.set(normHeader(key), row[key]);
  return (name: string) => map.get(normHeader(name));
}

export function parsePriceCsv(csvText: string): PriceRow[] {
  const parsed = Papa.parse<Record<string, unknown>>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  const VALID_BASES: PriceUnitBasis[] = [
    "PER_METER",
    "PER_LENGTH_6M",
    "PER_LENGTH_10FT",
    "PER_PIECE",
  ];

  const rows: PriceRow[] = [];
  for (const raw of parsed.data) {
    const get = fieldGetter(raw);
    // "ListPrice" is the schema v2 column name; keep the v1 name as a fallback so an
    // older/unpublished live Sheet still parses.
    const price = parseNum(get("ListPrice") ?? get("ListPricePerUnit"));
    // Skip rows with empty/0/NA price — spec §4.3 / §9.3.
    if (!Number.isFinite(price) || price <= 0) continue;

    const category = str(get("Category"));
    if (!category) continue;

    const unitRaw = str(get("Unit")).toUpperCase();
    const unit: BaseUnit =
      unitRaw === "NOS" || unitRaw === "LTR" ? (unitRaw as BaseUnit) : "MTR";

    // PriceUnitBasis — schema v2 §2. Infer a sane default if a row/sheet predates it.
    const basisRaw = str(get("PriceUnitBasis")).toUpperCase();
    const priceUnitBasis: PriceUnitBasis = (VALID_BASES as string[]).includes(basisRaw)
      ? (basisRaw as PriceUnitBasis)
      : unit === "NOS" || unit === "LTR"
        ? "PER_PIECE"
        : "PER_METER";

    const odRaw = parseNum(get("ODmm"));
    const odMM = Number.isFinite(odRaw) && odRaw > 0 ? odRaw : undefined;

    rows.push({
      category,
      productFamily: str(get("ProductFamily")),
      sizeMM: parseNum(get("SizeMM")) || 0,
      odMM,
      sizeInch: str(get("SizeInch")),
      spec: str(get("Spec")),
      joint: str(get("Joint")),
      standard: str(get("Standard")),
      unit,
      priceUnitBasis,
      listPricePerUnit: price,
      source: str(get("Source")),
      packet: str(get("Packet")),
      box: str(get("Box")),
    });
  }
  return rows;
}

export function parseConfigCsv(csvText: string): Config {
  const parsed = Papa.parse<Record<string, unknown>>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  const signatories: string[] = [];
  const freightOptions: string[] = [];
  const paymentOptions: string[] = [];
  let termGst: string = DEFAULT_CONFIG_FALLBACK.termGst;
  let termInsurance: string = DEFAULT_CONFIG_FALLBACK.termInsurance;
  let termDelivery: string = DEFAULT_CONFIG_FALLBACK.termDelivery;
  let termInspection: string = DEFAULT_CONFIG_FALLBACK.termInspection;
  let termUnload: string = DEFAULT_CONFIG_FALLBACK.termUnload;

  for (const raw of parsed.data) {
    const get = fieldGetter(raw);
    const key = str(get("Key")).toLowerCase();
    const value = str(get("Value"));
    if (!key || !value) continue;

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

// --- Cache ---------------------------------------------------------------

function readCache(): { prices: PriceRow[]; cachedAt: string } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { prices: PriceRow[]; cachedAt: string };
    if (!Array.isArray(parsed.prices) || parsed.prices.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(prices: PriceRow[]): void {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ prices, cachedAt: new Date().toISOString() })
    );
  } catch {
    /* ignore quota / private-mode errors */
  }
}

// --- Public loader -------------------------------------------------------

/** Seed-only load (synchronous). Always available; used as the ultimate fallback. */
export function loadSeed(): { prices: PriceRow[]; config: Config } {
  return {
    prices: parsePriceCsv(pricesSeedCsv),
    config: parseConfigCsv(configSeedCsv),
  };
}

async function fetchCsv(sheet: string): Promise<string> {
  const res = await fetch(gvizUrl(sheet));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/**
 * Load prices + config. Config always comes from the bundled seed unless a Sheet is
 * configured (it changes rarely). Prices prefer live Sheet -> cache -> seed.
 */
export async function loadData(): Promise<LoadResult> {
  const seed = loadSeed();

  if (!SHEET_ID) {
    // No Sheet configured — bundled data is the source of truth.
    return { prices: seed.prices, config: seed.config, source: "seed" };
  }

  try {
    const [pricesCsv, configCsv] = await Promise.all([
      fetchCsv("Prices"),
      fetchCsv("Config"),
    ]);
    const prices = parsePriceCsv(pricesCsv);
    if (prices.length === 0) throw new Error("Sheet returned no usable price rows");
    const config = parseConfigCsv(configCsv);
    writeCache(prices);
    return { prices, config, source: "sheet" };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const cached = readCache();
    if (cached) {
      return {
        prices: cached.prices,
        config: seed.config,
        source: "cache",
        cachedAt: cached.cachedAt,
        error: message,
      };
    }
    // No cache — fall back to bundled seed so the app still opens.
    return { prices: seed.prices, config: seed.config, source: "seed", error: message };
  }
}
