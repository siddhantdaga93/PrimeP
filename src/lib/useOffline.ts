// Offline mode, as the app sees it: are we working without Supabase, what's
// waiting to upload, and getting it uploaded once Supabase answers again.
//
// Two ways in:
//  - Signed in offline: the login couldn't reach the server and the password
//    matched this computer's fingerprint. There's no Supabase session; the
//    typed password is kept in memory (this tab only, never stored) so the app
//    can sign in properly the moment the server is back.
//  - Went offline mid-session: a save couldn't reach the server and the rep
//    chose to save on this computer. The session is still there.
//
// Everything here runs by itself — no one has to press anything for waiting
// quotes to upload, and nothing needs looking after.
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, supabaseKey, supabaseUrl } from "./supabase";
import { isUnreachable, probeServer, withTimeout } from "./connectivity";
import {
  markOutboxAttention,
  putOutboxItem,
  readOutbox,
  removeOutboxItem,
  subscribeOutbox,
  type OutboxItem,
} from "./outbox";
import { uploadOutbox } from "./uploadOutbox";
import { quoteNumbersStartingWith, registerDevice, saveQuote, type SaveQuoteResult } from "./quotesRepo";
import { loadDevice, saveDeviceCode } from "./offlineNumber";
import { makeFingerprint, saveFingerprint } from "./passwordFingerprint";

export type SyncNotice =
  | { kind: "none" }
  | { kind: "uploading"; count: number }
  | { kind: "uploaded"; count: number }
  /** The server's back but the password kept for this tab no longer works. */
  | { kind: "needs-sign-in" };

/** How often to ask "is the server back?" while offline. */
const PROBE_EVERY_MS = 30_000;
const UPLOADED_NOTICE_MS = 8_000;

type LockManagerLike = {
  request(
    name: string,
    options: { ifAvailable: boolean },
    cb: (lock: unknown) => Promise<void>
  ): Promise<void>;
};

export function useOffline({
  hasSession,
  rep,
  onUploaded,
}: {
  hasSession: boolean;
  rep: string;
  /** A waiting quote reached Past quotes — lets the editor adopt its new id. */
  onUploaded: (item: OutboxItem, saved: SaveQuoteResult) => void;
}) {
  const [offline, setOffline] = useState(false);
  const [offlineAuth, setOfflineAuth] = useState(false);
  const [outbox, setOutbox] = useState<OutboxItem[]>(() => readOutbox());
  const [notice, setNotice] = useState<SyncNotice>({ kind: "none" });

  const creds = useRef<{ email: string; password: string } | null>(null);
  const hasSessionRef = useRef(hasSession);
  hasSessionRef.current = hasSession;
  const onUploadedRef = useRef(onUploaded);
  onUploadedRef.current = onUploaded;
  const noticeRef = useRef(notice);
  noticeRef.current = notice;
  const uploading = useRef(false);
  const registering = useRef(false);

  // Changes from this tab and from any other tab on this computer.
  useEffect(() => subscribeOutbox(() => setOutbox(readOutbox())), []);

  const signInOffline = useCallback((email: string, password: string) => {
    creds.current = { email, password };
    setOfflineAuth(true);
    setOffline(true);
    setNotice({ kind: "none" });
  }, []);

  const goOffline = useCallback(() => setOffline(true), []);

  /** Signing out: forget the in-memory password; waiting quotes stay. */
  const reset = useCallback(() => {
    creds.current = null;
    setOfflineAuth(false);
    setOffline(false);
    setNotice({ kind: "none" });
  }, []);

  // A real session replaces an offline sign-in.
  useEffect(() => {
    if (hasSession) setOfflineAuth(false);
  }, [hasSession]);

  // --- coming back online --------------------------------------------------

  const tryReconnect = useCallback(async () => {
    if (!(await probeServer(supabaseUrl, supabaseKey))) return;
    if (!hasSessionRef.current) {
      const c = creds.current;
      // Asked already and the password didn't work: don't keep hammering the
      // sign-in with it every 30 seconds.
      if (!c || !supabase || noticeRef.current.kind === "needs-sign-in") {
        setNotice({ kind: "needs-sign-in" });
        return;
      }
      const client = supabase;
      let error: unknown;
      try {
        ({ error } = await withTimeout(() => client.auth.signInWithPassword(c), 15_000));
      } catch {
        return; // still no answer — stay offline, try again next time
      }
      if (error) {
        if (!isUnreachable(error)) setNotice({ kind: "needs-sign-in" });
        return;
      }
      void makeFingerprint(c.email, c.password)
        .then(saveFingerprint)
        .catch(() => undefined);
      creds.current = null;
    }
    setOffline(false);
  }, []);

  useEffect(() => {
    if (!offline) return;
    const tick = () => void tryReconnect();
    const first = window.setTimeout(tick, 5_000);
    const timer = window.setInterval(tick, PROBE_EVERY_MS);
    window.addEventListener("online", tick);
    window.addEventListener("focus", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("online", tick);
      window.removeEventListener("focus", tick);
    };
  }, [offline, tryReconnect]);

  // --- uploading -----------------------------------------------------------

  const runUpload = useCallback(async () => {
    if (uploading.current) return;
    uploading.current = true;
    const run = async () => {
      const items = readOutbox().filter((i) => !i.attention);
      if (items.length === 0) return;
      setNotice({ kind: "uploading", count: items.length });
      const summary = await uploadOutbox(items, {
        save: (item) =>
          saveQuote({
            id: item.kind === "update" ? item.quoteId ?? undefined : undefined,
            createdBy: item.createdBy,
            expectedUpdatedAt: item.kind === "update" ? item.expectedUpdatedAt : null,
            quote: item.quote,
            clientRef: item.kind === "new" ? item.clientRef : null,
            madeAt: item.kind === "new" ? item.madeAt : null,
            deviceCode: item.deviceCode,
          }),
        numbersStartingWith: quoteNumbersStartingWith,
        remove: (item) => removeOutboxItem(item.clientRef, item.queuedAt),
        mark: markOutboxAttention,
        replace: putOutboxItem,
        onUploaded: (item, saved) => onUploadedRef.current(item, saved),
      });
      if (summary.stoppedUnreachable) {
        setNotice({ kind: "none" });
        setOffline(true);
      } else if (summary.stoppedSignIn) {
        setNotice({ kind: "needs-sign-in" });
      } else {
        setNotice(summary.uploaded > 0 ? { kind: "uploaded", count: summary.uploaded } : { kind: "none" });
      }
    };
    try {
      // One tab uploads at a time; the others see the result through storage.
      const locks = (navigator as unknown as { locks?: LockManagerLike }).locks;
      if (locks) {
        await locks.request("pp-outbox-upload", { ifAvailable: true }, async (lock) => {
          if (lock) await run();
        });
      } else {
        await run();
      }
    } catch {
      setNotice({ kind: "none" });
    } finally {
      uploading.current = false;
    }
  }, []);

  const pending = outbox.some((i) => !i.attention);
  useEffect(() => {
    if (!offline && hasSession && pending) void runUpload();
  }, [offline, hasSession, pending, outbox, runUpload]);

  // A fresh sign-in is a fresh chance for anything that failed for a reason
  // that may have cleared (a server hiccup). Conflicts wait for a person.
  useEffect(() => {
    if (!hasSession) return;
    for (const i of readOutbox()) {
      if (i.attention?.reason === "failed") markOutboxAttention(i.clientRef, null);
    }
    setNotice((n) => (n.kind === "needs-sign-in" ? { kind: "none" } : n));
  }, [hasSession]);

  useEffect(() => {
    if (notice.kind !== "uploaded") return;
    const t = window.setTimeout(() => setNotice({ kind: "none" }), UPLOADED_NOTICE_MS);
    return () => window.clearTimeout(t);
  }, [notice]);

  // --- this computer's offline number series -------------------------------

  useEffect(() => {
    if (offline || !hasSession || registering.current || loadDevice()) return;
    registering.current = true;
    registerDevice(rep)
      .then(saveDeviceCode)
      .catch(() => undefined) // tried again on the next load / sign-in
      .finally(() => {
        registering.current = false;
      });
  }, [offline, hasSession, rep]);

  // --- keeping waiting quotes safe -----------------------------------------

  const hasWaiting = outbox.length > 0;
  useEffect(() => {
    if (!hasWaiting) return;
    // Asks the browser not to clear this site's storage to free space.
    void (navigator as unknown as { storage?: { persist?: () => Promise<boolean> } }).storage
      ?.persist?.()
      .catch(() => undefined);
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasWaiting]);

  return {
    offline,
    offlineAuth,
    outbox,
    notice,
    signInOffline,
    goOffline,
    reset,
    retryNow: tryReconnect,
    uploadNow: runUpload,
  };
}
