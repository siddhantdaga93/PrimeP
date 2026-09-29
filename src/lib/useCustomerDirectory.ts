// The shared customer directory, held in memory for the Customers screen, the
// Customer Name suggestions and the duplicate checks.
//
// Never in the way of quoting: while it loads, if the table isn't there yet, or
// if the database can't be reached, the list is simply empty and the
// suggestions fall back to this browser's past quotes — exactly as before the
// directory existed.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listCustomers } from "./customersRepo";
import { isRemoved, mergeWrittenHere, type DirectoryCustomer } from "./customerRecord";
import { supabaseConfigured } from "./supabase";

export type DirectoryStatus = "idle" | "loading" | "ready" | "unavailable";

/**
 * "online" loads from the database; "offline" serves the copy saved on this
 * computer at the last successful load (Supabase unreachable); "off" = signed out.
 */
export type DirectoryMode = "off" | "online" | "offline";

const CACHE_KEY = "customerDirectoryCacheV1";

/** Kept so Customer Name suggestions still work while working offline. */
function writeCache(list: DirectoryCustomer[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(list));
  } catch {
    /* full / private mode — offline suggestions just fall back to this browser's history */
  }
}

function readCache(): DirectoryCustomer[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((c): c is DirectoryCustomer => Boolean(c && typeof c === "object" && typeof c.id === "string"))
      : [];
  } catch {
    return [];
  }
}

// Another rep may change a customer on their machine; picking it up on the
// next return to the tab after this long is plenty, without a request per focus.
const STALE_AFTER_MS = 10 * 60_000;
// After a failure, try again on focus — but not more than this often.
const RETRY_AFTER_MS = 60_000;

export function useCustomerDirectory(mode: DirectoryMode) {
  const enabled = mode === "online";
  const [all, setAll] = useState<DirectoryCustomer[]>([]);
  const [status, setStatus] = useState<DirectoryStatus>("idle");
  const lastAttempt = useRef(0);
  const inFlight = useRef(false);
  const writtenHere = useRef(new Map<string, DirectoryCustomer>());

  const refresh = useCallback(async () => {
    if (!supabaseConfigured) {
      setStatus("unavailable");
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    lastAttempt.current = Date.now();
    setStatus((s) => (s === "ready" ? s : "loading"));
    try {
      const list = mergeWrittenHere(await listCustomers(), writtenHere.current);
      setAll(list);
      setStatus("ready");
      writeCache(list);
    } catch {
      // Keep whatever was loaded before: a blip shouldn't empty the list.
      setStatus((s) => (s === "ready" ? s : "unavailable"));
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  // Offline: whatever this computer last loaded, if nothing is in memory yet.
  useEffect(() => {
    if (mode !== "offline") return;
    setAll((list) => (list.length > 0 ? list : readCache()));
  }, [mode]);

  useEffect(() => {
    if (!enabled) return;
    const onFocus = () => {
      const wait = status === "ready" ? STALE_AFTER_MS : RETRY_AFTER_MS;
      if (Date.now() - lastAttempt.current >= wait) void refresh();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [enabled, status, refresh]);

  /** Show a customer just added, edited, removed or restored here, straight away. */
  const upsertLocal = useCallback((c: DirectoryCustomer) => {
    writtenHere.current.set(c.id, c);
    setAll((list) => {
      const i = list.findIndex((x) => x.id === c.id);
      if (i === -1) return [...list, c];
      const next = list.slice();
      next[i] = c;
      return next;
    });
  }, []);

  /** Only customers that haven't been removed — what the editor suggests. */
  const active = useMemo(() => all.filter((c) => !isRemoved(c)), [all]);

  return { all, active, status, refresh, upsertLocal };
}
