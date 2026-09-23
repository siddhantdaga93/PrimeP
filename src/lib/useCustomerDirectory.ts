// The shared customer directory, held in memory for the Customer Name
// suggestions and the add-customer duplicate check.
//
// Never in the way of quoting: while it loads, if the table isn't there yet, or
// if the database can't be reached, `customers` is simply empty and the
// suggestions fall back to this browser's past quotes — exactly as before the
// directory existed.
import { useCallback, useEffect, useRef, useState } from "react";
import { listCustomers } from "./customersRepo";
import type { DirectoryCustomer } from "./customerRecord";
import { supabaseConfigured } from "./supabase";

export type DirectoryStatus = "idle" | "loading" | "ready" | "unavailable";

// The other rep may add a customer on their machine; picking it up on the next
// return to the tab after this long is plenty, without a request per focus.
const STALE_AFTER_MS = 10 * 60_000;
// After a failure, try again on focus — but not more than this often.
const RETRY_AFTER_MS = 60_000;

export function useCustomerDirectory(enabled: boolean) {
  const [customers, setCustomers] = useState<DirectoryCustomer[]>([]);
  const [status, setStatus] = useState<DirectoryStatus>("idle");
  const lastAttempt = useRef(0);
  const inFlight = useRef(false);
  // Added here since the last load. A reload that was already on its way when
  // one was added would otherwise come back without it and make it vanish from
  // the suggestions the rep was just told it's in.
  const addedHere = useRef(new Map<string, DirectoryCustomer>());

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
      const list = await listCustomers();
      const ids = new Set(list.map((c) => c.id));
      const missing = [...addedHere.current.values()].filter((c) => !ids.has(c.id));
      setCustomers([...list, ...missing]);
      setStatus("ready");
    } catch {
      // Keep whatever was loaded before: a blip shouldn't empty the list. With
      // nothing loaded yet this is "use past quotes only", said once in the
      // add-customer form rather than as a banner over the editor.
      setStatus((s) => (s === "ready" ? s : "unavailable"));
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled) return;
    const onFocus = () => {
      const wait = status === "ready" ? STALE_AFTER_MS : RETRY_AFTER_MS;
      if (Date.now() - lastAttempt.current >= wait) void refresh();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [enabled, status, refresh]);

  /** Show a just-added customer straight away, without waiting for a reload. */
  const addLocal = useCallback((c: DirectoryCustomer) => {
    addedHere.current.set(c.id, c);
    setCustomers((list) => [...list.filter((x) => x.id !== c.id), c]);
  }, []);

  return { customers, status, refresh, addLocal };
}
