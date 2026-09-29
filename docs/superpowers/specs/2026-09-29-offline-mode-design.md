# Offline mode — keep quoting when Supabase can't be reached

Status: design, awaiting owner approval. Branch `feature/offline-mode`, built on top of
`feature/customers-crm` (both change `App.tsx` heavily; CRM is expected to ship first).

## Why

On 29 Sep 2026 the sign-in screen showed "Failed to fetch": the browser couldn't reach
Supabase at all (Supabase's status page showed its API Gateway degraded that day). Sign-in
is the one thing with no fallback, so the whole tool stops. Prices already fall back
(Supabase → cached copy → built-in copy) and the app itself is served by Vercel, so the
only things missing for a rep to keep quoting are: getting past sign-in, a quote number
that can't clash, and somewhere to keep the quote until Supabase is back.

## The rule that shapes everything

**A quote that has been printed or downloaded never changes afterwards** — above all its
number, because it may already be with the customer. So an offline quote's number must be
final and guaranteed unique at the moment it's made, without asking the server.

## Quote numbers offline — per-device series (what POS/ERP systems do)

Large systems that must issue documents while cut off from the central server give every
terminal its own number series (a till receipt's number contains the store and register
ID) or hand terminals pre-reserved blocks. Reserved blocks from the main series would
leave numbers used weeks out of order and permanent gaps from unused reservations, and
need expiry rules. A per-device series needs no coordination and can never clash, so:

- Every browser that signs in online gets a **device code** from the database: `D1`, `D2`,
  `D3`… (a sequence; never reused).
- Offline quotes are numbered on that device's own series, per company and financial year:
  **`PPF /D3-1/2026-27`, `PPF /D3-2/2026-27`…** (device 3's first and second offline Prime
  quotes). Same shape as normal numbers, so revisions work unchanged
  (`PPF /D3-1/2026-27 REVISED`).
- The main series is untouched: `next_quote_number` only counts numbers whose middle part
  is purely digits, so `D3-1` is invisible to it — no gaps, no out-of-order numbers.
- The device's counter lives in localStorage with the device code. If storage is cleared,
  the code goes with it and the next online sign-in issues a new code — so a counter can
  never restart on an old code. Two tabs on one device take the next number under a
  browser lock (`navigator.locks`), so they can't both take `D3-2`.
- **Offline, the Quote No. field is locked** to the offline number (with a one-line reason).
  A hand-typed main-series number can't be checked offline and could clash — which is
  exactly what can't be fixed later. Edits and revisions keep their existing numbers.

## What the rep sees

### 1. Signing in when Supabase is unreachable
- Every successful normal sign-in stores, on that computer, a **fingerprint** of the
  password (PBKDF2-SHA-256, random salt, 150k rounds) — never the password — plus the
  date. The existing "Remember password" option is unchanged and separate.
- If sign-in fails because the server **didn't answer or couldn't be reached** (not a
  "wrong password" reply), the app checks the typed password against the fingerprint:
  - match → signed in offline, with a yellow banner "Working offline — Supabase can't be
    reached. Quotes are saved on this computer and upload automatically when it's back."
  - no match → "Wrong password." (checked on this computer).
  - no fingerprint on this computer, or it's older than 30 days → "Can't reach the server,
    and this computer hasn't signed in recently enough to work offline."
- The wait is shortened: a network failure fails fast; a hang still waits for the existing
  15s × 2 timeout, then offers offline straight away.
- The rep picker works as normal (list from the built-in copy / cache).

### 2. Quoting offline
- Prices, categories and terms come from the copy saved on the computer at the last
  online visit (now including the settings list, not just prices), with the date shown
  in the banner: "Prices as of 29 Sep, 4:05 pm".
- Customer Name suggestions come from a saved copy of the customer list.
- **Generate** saves the quote into a "waiting to upload" list on the computer (the
  outbox) and then offers PDF/Print exactly as today. If the computer can't store it
  (storage full/blocked) Generate stops with a clear message — a quote is never offered
  for printing unless it's safely stored somewhere.
- The header shows **"⏳ 2 waiting to upload"**. Clicking it lists them (number, customer,
  total, made at) with Open (reprint/edit) and Discard (with confirm).
- Editing a waiting quote and generating again updates the same waiting entry (same
  number) — it hasn't gone anywhere yet.
- Closing the tab/browser with quotes waiting shows the browser's "Leave site?" warning.
  The quotes are still kept (localStorage) — the warning is for incognito windows, where
  closing really does erase them.

### 3. Supabase goes down in the middle of work (signed in normally)
- Generate asks for the next number / saves as today. If that fails with a network-type
  error it retries once, then shows: "Can't reach the server. [Try again]
  [Save on this computer — number will be PPF /D3-1/2026-27]". Nothing has been printed
  yet at this point (printing is only offered after a save), so switching number is safe.
- The app then switches into offline mode (banner) until the server answers again.

### 4. When Supabase comes back
- In offline mode the app checks the server every 30s, on regaining focus and on the
  browser's "online" event (a cheap health request).
- When it answers, the app signs in quietly with the password typed at offline sign-in
  (kept **in memory only**, for that tab, never written anywhere). If the password has
  since been changed, it shows "Sign in again to upload 2 quotes".
- Then it uploads the waiting quotes **oldest first**, one at a time, and removes each from
  the computer **only after the database confirms it**. The banner turns green:
  "✓ 2 quotes uploaded".
- If the tab was closed meanwhile, the next normal sign-in on that computer — by any rep —
  uploads them. They keep the original rep as "By".
- Uploaded quotes appear in Past quotes at the time they were made (not upload time), with
  a small "made offline" mark.

### 5. What stays unavailable offline (with a plain message, not an error)
- Past quotes list and opening archived quotes (lives in Supabase) — the screen shows
  only this computer's waiting quotes and says why.
- Customers screen: a plain "needs the server" notice (Customer Name suggestions in the editor still work from the saved copy).
- Revising an archived quote needs it open first, so effectively online-only. A quote that
  was already open when the outage hit can still be edited/revised (see edge cases).
- Status changes, delete, bulk PDF download.
- Enquiry reader and pincode lookup keep working in a Supabase-only outage (they run on
  Vercel); in a full internet outage they fail gracefully as they already do.

## Database changes (one additive migration, applied before the app)

- `public.devices`: `id`, `code text unique` (`D` + sequence), `created_at`, `first_rep`,
  `user_agent`. RPC `register_device(p_rep, p_user_agent)` → code. Signed-in only.
- `public.quotes` new columns: `client_ref uuid unique` (null for older quotes),
  `made_offline_at timestamptz`, `device_code text`.
- New RPC `save_quote_v2` = `save_quote` + `p_client_ref`, `p_made_at`, `p_device_code`.
  Every new-quote insert from the new app carries a `client_ref`, which makes saving
  **idempotent**: if a `client_ref` already exists, the row is updated instead of a second
  one inserted. This covers the nasty case where a save *did* reach the database but the
  reply was lost: the rep then saved offline under `D3-1`, and the upload finds the earlier
  row by `client_ref` and gives it the printed number (the printed number always wins; the
  lost one was never shown to anyone). The old `save_quote` stays so the currently live app
  keeps working until the new one ships.
- `created_at` for an uploaded offline quote = `made_offline_at`, so Past quotes sorts it
  where it belongs.

## Edge cases and how each is handled

| # | Situation | Behaviour |
|---|---|---|
| 1 | Wrong password while offline | Refused (fingerprint mismatch). |
| 2 | Password changed on server, old one still works offline on a stale computer | Allowed offline for up to 30 days since that computer's last online sign-in; upload then needs the new password. Offline only exposes the price list already stored on that computer. |
| 3 | New/never-used computer during an outage | Can't work offline; message says so. |
| 4 | Two reps offline at once on different computers | Different device codes → `D2-1` and `D5-1`, no clash. |
| 5 | Same rep on two computers | Codes are per device, not per rep → no clash. |
| 6 | Two tabs on one computer generate at the same instant | Browser lock around the counter → consecutive numbers. |
| 7 | Browser storage cleared with quotes waiting | Those quotes are lost (same as clearing a draft today); the "Leave site?" warning and the header count make it visible. Storage is requested as persistent where the browser allows. |
| 8 | Save reached DB but reply lost, then saved offline | `client_ref` finds the row; it takes the printed offline number. No duplicate. |
| 9 | Upload interrupted halfway (tab closed, network drops) | Each quote is one transaction; not removed locally until confirmed; retried later; `client_ref` makes a retry of an already-saved one harmless. |
| 10 | Two tabs uploading the same outbox | Browser lock + `client_ref` idempotency. |
| 11 | Editing an archived quote when the outage hits, then Generate | Queued as an *update* with the version it was opened at. On upload, if nobody else changed it → applied. If someone did → marked "needs attention" in the waiting list: "Changed by VIKAS while you were offline" with **Keep mine** (overwrite) or **Keep theirs** (discard mine, after offering the PDF). |
| 12 | Revising a quote offline | Archive number `X REVISED n` is internal; the printout always reads `X REVISED`. If `n` is taken at upload, the next free `n` is used — nothing printed changes. |
| 13 | Financial year changes (31 Mar → 1 Apr) while offline | Series is per FY from the computer's clock (India time): `…/2027-28` starts at `D3-1` again. |
| 14 | Computer clock wrong | Only affects the made-at time and FY label on that computer; the quote date is the one on the quote, as today. |
| 15 | Price list changed in Supabase during the outage | Offline quotes use the stored prices (banner shows their date). Quotes are uploaded as issued; nothing is re-priced. |
| 16 | No price cache at all (first ever offline) | Falls back to the built-in price list, as today, and the banner says so. |
| 17 | Sign out with quotes waiting | Warned; they stay and upload at the next sign-in on this computer. |
| 18 | Storage full when generating offline | Generate stops with a clear message; no print offered. |
| 19 | Supabase flaps (up/down/up) | Health check must succeed before leaving offline mode; failures during upload just stop and retry later. |
| 20 | Hand-typed Quote No. offline | Field locked to the offline number; the reason is shown. |
| 21 | Device code missing (online sign-in's registration failed) | Retried on next online load; until it has one, offline save isn't offered and the message says to sign in once online. |
| 22 | Discarding a waiting quote | Confirm dialog; its offline number is simply never used again. |
| 23 | Quote made offline later edited/revised online | Normal archived quote from then on. |
| 24 | Incognito/private window | Works, but closing it erases waiting quotes — the leave warning covers this. |

## Not in this pass (and why)

- **Opening the app with no internet at all** (installable app / service worker). It's the
  next step if wanted, but it adds a real risk of reps being stuck on an old version after
  a deploy — the "hard refresh" problem seen before — and with no internet at all a quote
  can't be emailed or WhatsApped anyway. A Supabase-only outage is covered fully.
- Adding/editing customers offline (quotes don't need it; customer edits have their own
  conflict rules).

## Code shape (for the implementation plan)

Pure, tested modules (no Supabase import):
- `offlineNumber.ts` — FY label, `D3-1` format, next number from a counter map.
- `passwordFingerprint.ts` — PBKDF2 create/verify (WebCrypto), expiry.
- `outbox.ts` — the waiting list: add/replace by `client_ref`, order, mark needs-attention,
  remove on confirm; storage read/write with quota errors surfaced.
- `connectivity.ts` — classify an error as unreachable vs server-said-no; health probe.
- `uploadOutbox.ts` — the upload loop's decisions (given results, what next), tested with fakes.

Wiring: `LoginScreen` (offline path), `App.tsx` (offline flag, Generate path, banner,
upload trigger, leave warning), `catalogue.ts` (cache config too), `useCustomerDirectory`
(saved copy), `QuotesList`/`CustomersList` (offline notices), `quotesRepo.ts`
(`save_quote_v2`, `register_device`, health), new `OutboxPanel.tsx`.

## Testing

- Unit tests for every pure module above, including: fingerprint accepts right / rejects
  wrong / expires; numbering across companies, FY boundary, counters per device; outbox
  survives a reload, replaces same `client_ref`, keeps order, reports quota failure;
  error classification for TypeError "Failed to fetch", timeout, 401, 23505, conflict.
- SQL: `supabase db push --dry-run`; `save_quote_v2` idempotency and `client_ref` update
  checked on the preview/after approval with read-only queries.
- Browser runs on localhost, simulating the outage by pointing the Supabase URL at an
  unreachable address and toggling it back, covering: offline sign-in (right/wrong/no
  fingerprint), generate + print offline, header count, reopen/edit a waiting quote, leave
  warning, recovery → quiet sign-in → upload → Past quotes shows them at made-at time with
  the mark, mid-session outage → "Save on this computer", lost-reply case (#8), two tabs
  (#6, #10), edit conflict (#11), all three companies, phone width.
- Existing suite (tsc, vitest, build) stays green.

## As built (29 Sep 2026)

Additions found necessary while testing:
- **Past quotes reloads after uploads.** A list opened the moment the server
  came back was loaded a few seconds before the uploads finished.
- **Two reps, same automatic number, same instant (online).** The loser used to
  get "number already used — change it" for a number nobody typed. Now it
  quietly takes the next one (nothing has been printed at that point).
- **Deploy order can't break saving.** If the app ever reaches a database
  without this migration, it falls back to the original `save_quote` and a
  Past quotes list without the "made offline" mark.
- **Version-checked outbox removal.** Re-generating a waiting quote while it
  uploads keeps the newer version rather than deleting it with the old one.
- An expired session during upload stops and asks to sign in again instead of
  flagging quotes as failed.

Verified: 61 browser scenarios against a local Supabase stand-in with switchable
outages (connection refused, hanging, 503 gateway, reply lost after commit,
number race, password change, pre-migration database), plus SQL scenarios on a
scratch Postgres with every migration applied, and 626 unit tests.
