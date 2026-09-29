# Offline Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reps can sign in, quote, print and save while Supabase is unreachable; offline quotes get final, clash-proof numbers and upload themselves when Supabase is back.

**Architecture:** Pure, unit-tested modules (numbering, fingerprint, outbox, error classification, upload decisions) with no Supabase import; a thin repo layer (`save_quote_v2`, device registration, health probe); App wiring through one `useOffline` hook plus small UI pieces (banner, outbox chip/modal). The database gains an idempotent save keyed by a client-generated `client_ref`.

**Tech Stack:** React 18 + TypeScript + Vite, supabase-js, Postgres (plpgsql), vitest, WebCrypto (PBKDF2), Web Locks API.

**Spec:** `docs/superpowers/specs/2026-09-29-offline-mode-design.md`

## Global Constraints

- Offline number format: `<COMPANY> /D<n>-<k>/<FY>` e.g. `PPF /D3-1/2026-27`; FY in India time, April start.
- A number shown on a printout/PDF never changes afterwards. Only internal `REVISED n` suffixes may be bumped.
- Nothing is printed/offered for print unless the quote is stored in Supabase **or** the local outbox.
- Password is never written to storage by this feature; only a PBKDF2-SHA-256 fingerprint (150,000 iterations, 16-byte salt). Offline sign-in valid ≤ 30 days after the last online sign-in on that device.
- Migration is additive; the currently live app (calls `save_quote`) must keep working with it applied.
- No new runtime dependencies. No regex lookbehind (old iOS).
- Maintenance-free: no cron, no manual steps; everything self-heals on the next online sign-in/load.
- Never deploy / push / apply migrations without the owner's explicit go-ahead.

---

### Task 1: Error classification — `src/lib/connectivity.ts`

**Files:** Create `src/lib/connectivity.ts`, `src/lib/connectivity.test.ts`

**Interfaces — Produces:**
- `class ServerError extends Error { status?: number; code?: string }`
- `isUnreachable(err: unknown): boolean` — true for fetch TypeErrors ("Failed to fetch", "NetworkError…", "Load failed", "fetch failed", "Network request failed"), supabase `AuthRetryableFetchError`, status 0/408/502/503/504/520–530, messages containing those fetch phrases, and `TimeoutError` (below). False for 400/401/403/404/409/23505/500 and conflicts.
- `class TimeoutError extends Error`
- `withTimeout<T>(p: () => Promise<T>, ms: number): Promise<T>` — rejects with TimeoutError.
- `probeServer(url: string, key: string, ms = 8000): Promise<boolean>` — GET `${url}/auth/v1/health` with `apikey` header; true iff `res.ok`.

Tests: each positive/negative case above; withTimeout resolves/rejects; probeServer with stubbed `fetch` (ok, 503, throw, hang → false).

### Task 2: Offline numbering — `src/lib/offlineNumber.ts`

**Files:** Create `src/lib/offlineNumber.ts`, `src/lib/offlineNumber.test.ts`

**Produces:**
- `financialYearLabel(d: Date): string` — Asia/Kolkata; 31 Mar 23:59 IST → previous FY, 1 Apr 00:00 IST → new.
- `formatOfflineNumber(company: string, deviceCode: string, k: number, fy: string): string`
- `isOfflineSeries(n: string): boolean` — `/\/\s*D\d+-\d+\s*\//`.
- `type DeviceState = { code: string; counters: Record<string, number> }` (key `${company}|${fy}`)
- `peekOfflineNumber(s: DeviceState, company: string, now: Date): string`
- `takeOfflineNumber(s: DeviceState, company, now): { number: string; next: DeviceState }` (pure)
- Storage wrappers: `loadDevice(): DeviceState | null`, `saveDeviceCode(code)` (keeps counters only if same code, else fresh), `claimOfflineNumber(company, now): Promise<string>` (reads/writes localStorage inside `navigator.locks.request("pp-offline-number")` when available; throws `Error("NO_DEVICE_CODE")` if no code).

Tests: FY boundaries; per-company/per-FY counters; peek doesn't advance; take advances; isOfflineSeries true for offline and its REVISED form, false for `PPF /64/2026-27`; claim twice in parallel (with a fake lock) gives k and k+1; new code resets counters.

### Task 3: Password fingerprint — `src/lib/passwordFingerprint.ts`

**Produces:**
- `type Fingerprint = { v: 1; email: string; salt: string; hash: string; iterations: number; savedAt: string }`
- `makeFingerprint(email, password, now = new Date()): Promise<Fingerprint>`
- `checkFingerprint(fp, email, password, now = new Date()): Promise<"ok" | "wrong" | "expired">` (email compared trimmed+lowercased; expiry 30 days)
- `saveFingerprint(fp)`, `loadFingerprint(): Fingerprint | null` (shape-checked), `clearFingerprint()`

Tests: right password ok; wrong → "wrong"; other email → "wrong"; 31 days → "expired"; stored JSON contains no password; junk storage → null.

### Task 4: Outbox — `src/lib/outbox.ts`

**Produces:**
```ts
type OutboxItem = {
  clientRef: string;              // uuid; also sent as client_ref
  kind: "new" | "update";
  quoteId: string | null;         // for "update"
  expectedUpdatedAt: string | null;
  quote: PersistedQuote;
  createdBy: string;
  madeAt: string;                 // ISO
  deviceCode: string | null;
  attention: null | { reason: "conflict"; by: string; at: string } | { reason: "number-taken" } | { reason: "failed"; message: string };
};
readOutbox(): OutboxItem[]            // oldest first, shape-checked, junk dropped
putOutboxItem(item): void             // replace by clientRef, else append; throws OutboxFullError on quota
removeOutboxItem(clientRef): void
markAttention(clientRef, attention): void
subscribeOutbox(cb): () => void       // same-tab event + cross-tab `storage` event
```
Tests (jsdom localStorage): put/replace/order; remove; junk tolerant; quota → OutboxFullError and outbox unchanged; subscribe fires on put and on a storage event.

### Task 5: Upload decisions — `src/lib/uploadOutbox.ts`

**Produces:**
```ts
type SaveFn = (item: OutboxItem) => Promise<{ id: string; updatedAt: string }>;  // throws
type UploadDeps = {
  save: SaveFn; numbersStartingWith: (base: string) => Promise<string[]>;
  remove(ref): void; mark(ref, a): void; replace(item): void;
  onUploaded(item, saved): void;
};
uploadOutbox(items: OutboxItem[], deps): Promise<{ uploaded: number; stoppedUnreachable: boolean; attention: number }>
```
Rules: skip items already needing attention; oldest first; unreachable → stop (leave rest); `QuoteConflictError` → mark conflict, continue; `QuoteNumberTakenError` on a revision → recompute next `REVISED n` via `reviseQuote`-style helper from `numbersStartingWith`, replace item, retry once; on non-revision → mark number-taken; other error → mark failed, continue. Tests with fakes for each branch and ordering.

### Task 6: Database migration — `supabase/migrations/20261001100000_offline_mode.sql`

- `quotes`: `client_ref uuid unique`, `made_offline_at timestamptz`, `device_code text`.
- `devices` (`id bigint identity`, `code text unique default 'D' || nextval(seq)`, `first_rep`, `user_agent`, `created_at`), RLS: authenticated insert + select.
- `save_quote_v2(p_id, p_quote, p_created_by, p_status, p_source_text, p_expected_updated_at, p_client_ref uuid, p_made_at timestamptz, p_device_code text)`: `pg_advisory_xact_lock(hashtext(p_client_ref))`; if `p_id is null` and a row has `client_ref = p_client_ref`, call `save_quote(that id, …, null)` (printed wins); else `save_quote(p_id, …)`; on insert set `client_ref`, `device_code`, `made_offline_at = p_made_at`, `created_at = coalesce(p_made_at, created_at)`. Grants like save_quote.
- Verify on a scratch local Postgres with all migrations + stubs (roles/auth schema): insert, idempotent re-insert with other number (number updates, one row), update path, conflict path, concurrent calls.

### Task 7: Repo layer

- `quotesRepo.ts`: `saveQuote` → `save_quote_v2` with `clientRef`, `madeAt`, `deviceCode` in `SaveQuoteInput`; throw `QuoteNumberTakenError` (23505) and `ServerError` (status/code) instead of bare Error; wrap in `withTimeout(20s)`. `QuoteSummary.madeOffline` from `made_offline_at`. `registerDevice(rep)`.
- `QuoteNumberTakenError` lives in `quotePayload.ts` (pure).

### Task 8: Caches — catalogue config + customer directory

- `catalogue.ts`: cache `{prices, config, cachedAt}`; `loadCatalogue` uses cached config; new `loadCachedCatalogue(): CatalogueResult` (no network).
- `useCustomerDirectory(mode: "online" | "offline")`: save `all` to `customerDirectoryCacheV1` after each load; offline returns the cached copy with status `"offline"`.

### Task 9: Sign-in — `LoginScreen.tsx`

- After online success: `saveFingerprint(await makeFingerprint(email, password))`.
- On unreachable (`!attempt.ok` or `isUnreachable(authError)`): `checkFingerprint` → ok: `onSignedInOffline(rep, email, password)`; wrong: "Wrong password (checked on this computer — the server can't be reached)."; expired/none: explain.
- Error text for unreachable no longer shows "Failed to fetch".

### Task 10: App wiring — `useOffline` hook + App changes

- `src/lib/useOffline.ts`: state `{ offline: boolean; offlineAuth: boolean }`, in-memory credentials ref, `goOffline()`, probe loop (30s, focus, `online` event) → when reachable: if no session and creds → `signInWithPassword`; on success set offline false; if invalid creds → `needsSignIn`. Device registration when online with a session. `navigator.storage.persist()` on first queue.
- App: `signedIn = hasSession || offlineAuth`; auth listener no longer overwrites offlineAuth; catalogue via `loadCachedCatalogue` when offline, refresh on return online; next-number effect only online, offline placeholder = `peekOfflineNumber`.
- Identity: `clientRef` state beside `savedQuoteId`, regenerated at every place `savedQuoteId` is set to null (revise, duplicate, reset, save-as-separate), kept in the draft envelope.
- `handleGenerate`: offline → claim number if `!savedQuoteId && !isRevision && !isOfflineSeries`, `putOutboxItem`, saveState "queued". Online → as today with `clientRef`; on `QuoteNumberTakenError` with auto-assigned number → fresh number, retry (max 3); on unreachable → retry once, then `offerOffline` banner "[Try again] [Save on this computer — number will be X]".
- Uploads: `uploadOutbox` under `navigator.locks.request("pp-outbox-upload", {ifAvailable:true})` when online+session, on any outbox change, and after sign-in; `onUploaded` patches `savedQuoteId/baseUpdatedAt` if the open quote has that clientRef.
- `beforeunload` when outbox non-empty. Sign-out confirm mentions waiting quotes.
- Quotes/Customers screens offline → notice card (+ outbox list on Quotes).
- `CustomerBlock`: quote number input `readOnly` with hint when offline and a new non-revision record.

### Task 11: UI — `OfflineBanner.tsx`, `OutboxModal.tsx`, header chip

- Banner: offline (yellow, prices date), uploading, uploaded (green, auto-hide), needs sign-in.
- Chip "⏳ N waiting to upload" (red dot if any need attention) in AppHeader children for every screen.
- Modal list: number, customer, total, made at, state; Open (restore into Done/preview with its clientRef), Discard (ConfirmModal), for conflict: Keep mine (re-queue with `expectedUpdatedAt=null`) / Keep theirs (remove). Number-taken/failed: Try again.

### Task 12: Verification

- `npx tsc --noEmit -p .`, `npx vitest run --dir src`, `npm run build`.
- Scratch Postgres run of the migration (Task 6).
- Browser: dev server pointed at a local mock Supabase (scratchpad Node server implementing auth token/health, products, app_config, next_quote_number, save_quote_v2, quotes list, customers, devices, with an outage switch). Cases: spec's edge-case table 1–24 where observable, three companies, phone width, two tabs, two "devices" (two browser profiles/contexts).
- Remove mock/harness; commit.
