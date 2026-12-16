# Plan de mejoras · revisión externa del 14-dic-2026

> Revisión de solo lectura de `main` en `ce4baa9` (anterior a `fe55926`). Se conserva en el inglés original. Los números de línea ya no coinciden: hay que comprobar cada punto contra el código actual antes de tocarlo, porque algunos pueden estar ya resueltos. Reparto y avance en `docs/agentes/TABLERO.md`.


Reviewed: commit `ce4baa9` of `SiegfriedK04/mis-finanzas`, 2026-12-14. The review was read-only. Nothing was built or rendered, so UI layout findings come from the CSS and markup, not from screenshots. Line numbers are from that commit. Re-check them before editing, because they will drift.

## How to use this plan (for Claude Code)

1. Read `AGENTS.md` and `docs/agentes/REGLAS.md` first and follow them. Key rules: never read or touch `.env`, `.secrets` or `data/`; back up `data/finanzas.db` before anything touches data; no commit or push unless Gabriel asks; reserve files in `docs/agentes/TABLERO.md`; all UI text and docs in Spanish.
2. Work one phase at a time, and one item per commit/PR when Gabriel asks for commits.
3. After each item run `npm test`. If you touched `web/`, also run `npm run build`. Then run `npm run wiki:lint`.
4. Each item has an "Done when" line. Add the test it names before or with the fix.
5. Phases are ordered by what Gabriel asked for (UI first). Phase 2 holds the money and security problems that should not wait long.

## Overview

The UI architecture is simple and mostly sound. It is a hash router in `web/App.svelte`, rune stores in `web/lib/*.svelte.js`, and SSE-driven refresh. Svelte 5 runes are used well. The service worker caches nothing, so there is no stale-app or cached-private-data risk. Base color tokens pass WCAG AA in both themes.

The main weakness is that there are no shared UI primitives. Each page builds its own modals, confirmations, icon buttons, segmented controls, KPI tiles and loading or empty states. So safety, feedback and accessibility differ from page to page. Building a small set of shared components (item UI-2) fixes many findings at once, so do it early.

On the back end, SQL is fully parameterized, local passwords use scrypt with lockout, and LLMs never get tools. The serious problems are in recurring-date math, double-counted expenses, and how the server trusts Tailscale identity headers.

---

## Phase 1: UI, fix first (P1)

### UI-1. Toasts are hidden behind the bottom bar on iPhone
- Files: `web/styles.css:84-85` and `:100`; `web/App.svelte:172` (toast), `:240` (bottom bar); `web/components/AsistenteFlotante.svelte:143`.
- Problem: at widths of 820px or less, `.toast` sits at `bottom: calc(18px + safe-area)` with `z-index: 50`. The fixed `.bottom-bar` (z-index 58, about 64px tall, 92% opaque) covers it. The assistant sheet (z-index 65) does too. Every "Guardado", "Pagado" and error toast is effectively invisible on the phone.
- Steps:
  1. In the mobile media query, set `.toast { bottom: calc(var(--bottom-bar, 64px) + 12px + env(safe-area-inset-bottom)); z-index: 90; }`. Define `--bottom-bar` next to the bar's own height.
  2. Better: render the toast in the top layer (`popover="manual"` plus `showPopover()`), so it also shows above modals opened with `showModal()`.
  3. Make the toast container always rendered, with `role="status"`, and `role="alert"` for errors (see UI-12).
- Done when: on a 390×844 viewport, a toast is fully visible above the bottom bar and above an open modal.

### UI-2. Build shared Modal and ConfirmDialog, and replace the 18 `<dialog open>` modals
- Instances of `<dialog open>`: `web/pages/Pagos.svelte:85,112`; `Ingresos.svelte:111,121`; `Compras.svelte:112-128` (5); `Agenda.svelte:87,94`; `Proyectos.svelte:71-104` (4); `Dispositivos.svelte:238,239`; `web/components/RecordatoriosHogar.svelte:63`.
- Problem: they are non-modal, use z-index 40 and a `box-shadow: 0 0 0 100vmax` fake scrim. On iPhone the sticky `.mobile-bar` (z-index 60, `App.svelte:217`) and the `.bottom-bar` (58) sit above them. The title and the Guardar/Cancelar footer of tall forms are covered, and the tabs behind stay tappable. No focus move or trap, no Escape, the page behind scrolls, and screen readers aren't told it's modal.
- Steps:
  1. Create `web/components/Modal.svelte`. It calls `showModal()` on mount, like `ExpenseForm.svelte:15` and `ImportarEstado.svelte:15` already do. Props: `title` (wired to `aria-labelledby`), `onclose`, `busy` (blocks Escape and Cancel while saving). It returns focus to the opener on close. Use `max-height: calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom)); overflow: auto;` with a sticky footer.
  2. Create `web/components/ConfirmDialog.svelte` on top of Modal (title, body, confirm label, `danger` flag).
  3. Replace all 18 instances. Delete the per-file `dialog[open]{…100vmax…}` CSS.
  4. Replace the 10 native `confirm()` calls and the custom dialog at `Compras.svelte:122` with ConfirmDialog.
- Done when: `grep -rn "<dialog open" web` returns nothing; on a phone viewport each modal's title and buttons are visible; Tab stays inside; Escape closes when not busy.

### UI-3. Money and destructive actions with no confirmation or undo
- Problem spots:
  - Resumen "Pagado" (`web/pages/Resumen.svelte:101-105`, `:207`): one tap records a real expense at `b.amount` and advances the due date. Pagos asks for amount and date first (`Pagos.svelte:68,111-122`). If `b.amount` is null (Pagos allows an empty amount), it posts null.
  - Resumen task checkbox (`Resumen.svelte:95-97`, `:196`): completes immediately and doesn't revert on failure.
  - ExpenseForm "Borrar/Descartar" (`ExpenseForm.svelte:29-33`, `:81`): deletes immediately.
  - Ingresos trash icon and "Desactivar" (`Ingresos.svelte:53-60,95,105,116`).
  - Agenda "Eliminar" (`Agenda.svelte:45-50,100`).
  - Dispositivos "Desconectar" LG ThinQ (`Dispositivos.svelte:124,238`). Turning off the TV does ask (line 239), so the app is inconsistent.
  - Compras "Desmarcar" (`Compras.svelte:103`) unticks the whole list.
- Steps:
  1. Extend `toast()` to accept `{ action: { label: 'Deshacer', run } }`. Reuse the existing undo pattern for dictated expenses (`ChatMensaje.svelte:59-60`, `web/lib/chat.svelte.js`).
  2. Use undo for: Pagado, completing a task, "Hecho" on reminders, deleting items, Desmarcar.
  3. Use ConfirmDialog (UI-2) for what can't be undone: disconnecting integrations, disabling an income source.
  4. Make Resumen "Pagado" open the same amount and date sheet as Pagos (extract it into a shared `PagarPago.svelte`). Block submit when the amount is empty.
  5. Revert the task checkbox when the request fails.
- Done when: every action that deletes data or records money either asks or offers Deshacer.

### UI-4. Double taps create duplicate records
- Files: `web/pages/Compras.svelte:13-55` (footer `:128`): `saveList`, `saveItem`, `duplicate`, `pay`, `remove`. `web/pages/Proyectos.svelte:19-47`: `saveProject`, `addContribution`, `saveTask`, `toggleTask`. `web/pages/Gastos.svelte:50-53`: "Confirmar" on drafts.
- Problem: no busy flag, so a second tap on a slow connection creates a second expense or contribution.
- Steps: follow `Pagos.svelte:21-28` (`submitting` flag, early return, disabled button with "Guardando…"). Build this into Modal's `busy` prop so every form gets it.
- Done when: rapid double clicks on each of these buttons produce one request (check in the network panel or with a test that awaits a slow mock).

### UI-5. The floating assistant throws away typed text
- Files: `web/components/AsistenteFlotante.svelte:34-39,76`; `web/lib/chat.svelte.js:31-33`.
- Problem: `send()` clears `question` before `ask()`, and `ask()` returns silently when `chat.busy`. The textarea isn't disabled while busy. Pressing Enter during a reply loses the text. Dictation (`onDone → send`) has the same problem.
- Steps: make `ask()` return `true`/`false`; clear `question` only when it returns true. Disable the send button and Enter while busy (keep the text editable).
- Done when: typing and pressing Enter while an answer loads keeps the text in the box.

### UI-6. Finanzas is missing from the phone tab bar, and navigation is too deep
- Files: `web/App.svelte:40`; `web/lib/secciones.js:2-12`; `web/pages/Gastos.svelte:13,86-90`; theme toggle in `App.svelte:138,148` and `Resumen.svelte:154`.
- Problem: `menu.filter([...]).slice(0,4)` follows SECTIONS order, so the bar is always Inicio, Agenda, Compras, Hogar, and Finanzas (Gastos, Ingresos, Presupuesto) is under "Más". There are 9 sections, 15 pages and a third level inside pages. The theme toggle appears 3 times.
- Steps:
  1. Choose bottom-bar items with an explicit priority list: Inicio, Finanzas, Agenda, Compras, then Más.
  2. Let each person pin bar sections in Ajustes → Mi perfil (reuse `menuHidden`).
  3. Turn the Gastos views into the same `.subtabs` row used for section tabs.
  4. Keep the theme toggle in the header and Ajustes only; remove it from Resumen.
  5. For the member profile, consider hiding Hogar › Red y privacidad and Entretenimiento › Descargas by default.
- Done when: Finanzas is one tap away on the phone for both profiles.

---

## Phase 2: money and security problems that shouldn't wait

### SEC-1 (High). DNS rebinding from a browser on the host PC can get owner access through forged Tailscale headers
- Files: `server/household.mjs:65-70` (`access()`), `server/api.mjs:377-380` (Origin check).
- Problem: `access()` trusts `Tailscale-User-Login` whenever the TCP peer is loopback. The host check (`X-Forwarded-Host || Host === TAILSCALE_HOST`) is skipped when `TAILSCALE_HOST` is unset, and `X-Forwarded-Host` can override `Host`. The non-GET Origin check accepts the raw `Host`, so a rebound page's own Origin passes. A page opened on the host PC that rebinds to 127.0.0.1:4300 could send these headers and act as owner. (Recent Chromium may block public-to-loopback requests; other browsers may not.)
- Steps:
  1. Before any auth, reject requests whose raw `Host` isn't in an allowlist: `127.0.0.1:PORT`, `localhost:PORT`, `[::1]:PORT`, `TAILSCALE_HOST`.
  2. Never let `X-Forwarded-Host` replace a non-allowlisted `Host`.
  3. Compare `Origin` against that allowlist, not against request headers.
  4. Reject `/api/*` requests with `Sec-Fetch-Site: cross-site`.
  5. Refuse the Tailscale path entirely when `TAILSCALE_HOST` isn't configured.
- Done when: tests in `tests/seguridad-api.test.mjs` show a request with `Host: evil.example` plus Tailscale headers gets 403, and a cross-site POST gets 403.

### SEC-2 (High). Any local process, including the limited qBittorrent account, can claim to be the owner
- Files: `server/household.mjs:66-68`; `iniciar.cmd:5`; `scripts/entretenimiento/usuario-limitado.ps1`.
- Problem: "peer is loopback" is the only trust anchor for identity headers. Any process of any Windows user can `curl 127.0.0.1:4300` with `Tailscale-User-Login: <owner>`. The media "security gate" runs downloads under a limited account because they're untrusted, but that account can still approve its own downloads, read finances, change the backup mirror and control devices. A process that binds 4300 first would also receive Serve traffic; `iniciar.cmd` exits if anything answers on 4300.
- Steps (pick one main approach, then add the firewall rule):
  1. Verify each Tailscale request with Tailscale LocalAPI `whois` on the peer address, or
  2. Issue a Secure, HttpOnly per-device cookie on first Tailscale visit, require owner approval for new devices (default `hub_access.blocked = 1`), and require cookie plus headers.
  3. Add a Windows Firewall rule blocking the limited account's outbound connections to 127.0.0.1:4300 (in `usuario-limitado.ps1`).
  4. Make `iniciar.cmd` check that whatever answers on 4300 is Casita Hub (for example a `/api/health` token), not just that something answers.
- Done when: a request with only forged headers and no device cookie (or failing `whois`) is refused; documented in `memoria/acceso-tailscale.md`.

### BUG-1 (P1). Monthly and yearly due dates drift to the 28th and stay there
- Files: `server/db.mjs:27-35` (`advance`); same pattern in `server/reminders.mjs:16-28`; income at `db.mjs:158-162` and `:198-211`.
- Problem: `advance` clamps the 31st to Feb 28, saves that, and the next step starts from the 28th. From 2026-01-31 monthly gives `02-28, 03-28, 04-28…`. From 2024-02-29 yearly never returns to the 29th. A salary starting on the 31st is forecast on the 28th forever after February.
- Steps:
  1. Add an `anchor_day` column to recurring payments and reminders (migration), filled from the current `next_due` day, or compute "start date plus n months".
  2. Change `advance(day, cadence, customDays, anchorDay)` to use `min(anchorDay, lastDayOfMonth)`.
  3. Make `reminders.mjs` and the income functions use the same helper. Collapse the six date helpers (see MAINT-1) into one module.
- Done when: tests chain 13 monthly advances from 01-31 (expect `03-31, 04-30, …`), yearly from 2024-02-29 (expect `2028-02-29`), and an income source starting on the 31st. `tests/core.test.mjs:11` only checks one step today.

### BUG-2 (P1). The same charge is counted twice: recurring payment plus email receipt
- Files: `server/api.mjs:142-144` (`syncGmail`), `server/db.mjs:521-537` (`markRecurringPaid`), `db.mjs:280` (`updateExpense`).
- Problem: an auto-charged or hand-marked recurring payment creates an expense. When the exact receipt email arrives later (Microsoft, Stripe, Google Play, DGI), it's saved as a second confirmed expense (`autoConfirmExact` is on by default). `markRecurringPaid` returns null at `:527` and doesn't link or remove it. Confirmed manual or bank-import expenses for the same vendor behave the same way.
- Steps:
  1. Before auto-confirming in `syncGmail`, look for an existing expense in the same cycle: same `recurring_id`, date within a few days, amount within tolerance, or `possibleDuplicate()` hit.
  2. If found, attach the receipt (`data`, `source_key`) to that expense instead of inserting, or keep it as a draft flagged as a duplicate.
  3. Apply the same check in `markRecurringPaid` when `last_paid >= e.date`.
- Done when: tests cover "auto charge then email → 1 expense", "Pagado then email → 1 expense", "email then auto charge → 1 expense".

### BUG-3 (P1). Editing an income source's start date doubles "received" income
- Files: `server/db.mjs:172-176`, `:212-230` (`syncDueIncomes`).
- Problem: biweekly entries are auto-inserted from `start_date` on. Editing the source leaves the old entries and adds new ones. Example: $500 biweekly from 11-06 edited to 11-13 gives four November entries, $2000 instead of $1000.
- Steps: mark auto entries with an `auto = 1` column; in one transaction on cadence/start/amount change, delete auto entries of that source on or after `min(oldStart, newStart)` and re-sync. Add `CREATE UNIQUE INDEX … ON income_entry(source_id, date) WHERE source_id IS NOT NULL` and use `INSERT OR IGNORE` (see BUG-8).
- Done when: a test edits the start date and gets exactly 2 entries per month.

### BUG-4 (P1). Archiving a category removes its spending from the month total
- Files: `server/db.mjs:125` (`categories()` filters `archived=0`), `:322-327` (total summed over those rows).
- Problem: `summary.total`, `cashCommitted`, `realBalance` and `unplanned` leave out spending in archived categories, past months included, while the trend (`:331`), `/api/home/week` (`api.mjs:610`) and `ai-insights` include it. Screens disagree.
- Steps: compute `total` with one SQL `SUM` over all confirmed expenses; build category rows from active categories plus any archived or null category with spending that month (shown as "Otros"/"Sin categoría").
- Done when: a test archives a category with spending and asserts `summary.total === trend.at(-1).total`.

### SEC-3 (Medium). Email can auto-create confirmed expenses and mark bills as paid
- Files: `server/api.mjs:136-145`, `server/rules.mjs:31,119,133`, `server/db.mjs:521-534`.
- Problem: an email whose subject contains "factura" with an XML containing `<rFE` and the DGI domain string is treated as an exact invoice from any sender. Template receipts trust only the `From` text (no DKIM check). With `autoConfirmExact` defaulting to true, these become confirmed expenses, and `markRecurringPaid` can advance a matching bill. One crafted email could mark the electricity bill as paid.
- Steps: default `autoConfirmExact` to false; check `Authentication-Results` for `dkim=pass`/`dmarc=pass` on the expected sender domain before treating a receipt as exact; treat DGI XML as exact only after verifying its CUFE or signature; never advance a recurring bill from email without confirmation.
- Done when: tests show a spoofed sender stays a draft and doesn't move `next_due`.

### SEC-4 (Medium). Household data reaches cloud models, contrary to the README
- Files: `README.md:64,146` vs `server/ai-router.mjs:156,242-245`, `server/ai-providers.mjs:233`, `server/ollama-assistant.mjs:48`, `server/ai.mjs`, `server/codex.mjs`.
- Problem: Auto mode routes "analiza / resume / por qué…" questions to the `cli` route (Claude Code or Codex, both cloud). Daily and weekly summaries and "Analizar con IA" default to `cli` when a CLI is installed. That input includes `compactContext()` (balances, income, payments, projects, lists, agenda, including the asker's "Solo para mí" items). Gmail receipts and receipt photos are read by Codex.
- Steps: decide with Gabriel whether this is wanted. Then either update the README and the in-app wording, or make `cli` opt-in per request or setting. In all cases, exclude `private_for` items from any non-local context.
- Done when: the README matches behavior, and a test shows private agenda items never appear in the cli prompt.

### SEC-5 (Medium). The receipt-reading Codex process inherits every secret
- Files: `server/codex.mjs:20` (`env: { ...process.env }`), `:15` (`shell: true` fallback); compare `server/ai-providers.mjs:102` (`sessionEnv` allowlist).
- Problem: while processing untrusted email, Codex gets `APP_SECRET`, the qBittorrent password, *arr keys and cloud AI keys in its environment.
- Steps: reuse `sessionEnv()` in `codex.mjs`; always resolve the absolute launcher and use `shell: false`; confirm that `-c features.shell_tool=false` removes every tool in the installed Codex version.
- Done when: a test stubs `spawn` and asserts the env has none of the secret variable names.

---

## Phase 3: UI, second pass (P2)

### UI-7. Missing loading and error states
- Files: `web/pages/Gastos.svelte:156,163-165` (shows "$0.00" and "· 0" while loading); `Ingresos.svelte:83`; swallowed errors at `Gastos.svelte:39-40,43` and `Resumen.svelte:47,53` (cards stuck on "Cargando…" at `:199,213,253`); `web/lib/api.svelte.js:10-15` (network errors show English "Load failed"/"Failed to fetch").
- Steps: add shared `Loading`, `ErrorState` (with "Reintentar") and KPI skeleton components; show "—" instead of `money(0)` while data is null; track `error` per page; in `api()`, catch `fetch` TypeErrors and throw "Sin conexión con Casita Hub. ¿Estás conectado a Tailscale?".

### UI-8. Background reload discards unsaved input
- File: `web/App.svelte:85-96`.
- Problem: `checkIdentity` runs every 60s and on returning to the app, and calls `location.reload()` if session or rights flags changed. A half-filled form is lost.
- Steps: add `ui.dirty` (set by Modal while open/edited); when dirty, show a banner "Tu sesión cambió · Recargar" instead of reloading.

### UI-9. Theme flash on start, and PWA colors stuck on dark
- Files: `web/index.html:6,13-16`; `web/lib/profile.svelte.js:16-21,29-33`; `web/public/manifest.webmanifest`.
- Problem: the pre-paint script reads `localStorage['mf.mode']`/`mf.primary`, but nothing writes them, so dark-mode users see light first. `theme-color` and manifest colors are fixed at `#060708` while the default theme is light. No `apple-touch-icon`.
- Steps: write `mf.mode`, `mf.primary`, `mf.secondary` in `render()`; update `<meta name="theme-color">` when the theme changes (or two metas with `media`); add `<link rel="apple-touch-icon" href="/icon-192.png">` and `apple-mobile-web-app-status-bar-style`.

### UI-10. Mobile drawer accessibility
- File: `web/App.svelte:136,141,225-226`.
- Steps: `inert={!menuOpen}` on the nav in mobile layout; focus the close button on open and the opener on close; add `aria-controls` and `aria-expanded` to the menu button.

### UI-11. Chat accessibility
- Files: `AsistenteFlotante.svelte:51,64-69,89`; `web/pages/Asistente.svelte:70-73,78`; `Entretenimiento.svelte:205-206`.
- Steps: `aria-live="polite"` on the message list (or a hidden status "Pensando…"/"Respuesta lista"); `role="status"` on the thinking indicator; use Modal (or a Sheet built on it) for the full-screen assistant and "¿Dónde suena?"; `aria-label="Pregunta para el asistente"` on the page textarea.

### UI-12. Toasts and login errors aren't announced reliably
- Files: `web/App.svelte:172,128`.
- Steps: keep the live container always rendered (see UI-1); `role="alert"` for error toasts and for `.errline` on login.

### UI-13. Color contrast failures (WCAG AA 4.5:1)
- `App.svelte:208`: Agenda badge, white 11px text on dark-theme `--crit` (#f87171), 2.77:1. Use `--crit-ink` text on a tinted background.
- `web/pages/Presupuesto.svelte:102,105`: hardcoded light-only colors on dark surfaces: `.state.pending` #9a5a00 (2.76), `.state.additional` #1769aa (2.98), KPI icons #8a5a13 (2.66) and #16865a (3.46), at 9px. Replace with `--warn-ink`, `--accent-ink`, `--good-ink` and `color-mix` backgrounds.
- `styles.css:293`: `.btn.primary` gradient outside `<main>` (login "Entrar", `App.svelte:120,129`) has #04121f text: 3.34 on Índigo, 3.88 on Océano. Apply the same text rule as the `main` override at `styles.css:110`.
- Custom colors (`web/pages/Ajustes.svelte:99-100`) are unconstrained: #ffcc00 gives 2.63 for white button text. In `applyAppearance`, darken the chosen color until white text and `--accent-ink` reach 4.5:1, or warn in the picker.
- Light mode `--good-ink` on `--surface-3` (`.chip.good`) is 4.37; darken slightly.
- Raise 8-10px text (Presupuesto `:102-105`, phone calendar day numbers `Agenda.svelte:117`) to at least 11-12px.

### UI-14. Agenda month view on iPhone shows almost nothing
- File: `web/pages/Agenda.svelte:78,115-118`.
- Problem: events shrink to 5px bars with text hidden; legend is color only (`font-size:0`); task lists hidden; day buttons read "Abrir agenda del 2026-12-14".
- Steps: on narrow screens, add a list of the next 14 days under the calendar; label days like "lunes 14 de diciembre, 3 eventos"; keep the first overdue task tappable; give the legend text.

### UI-15. Push permission on iPhone may fail (verify on a device)
- File: `web/components/AjustesAvisos.svelte:22-30`.
- Problem: `Notification.requestPermission()` runs after two awaits; WebKit wants it during the user's tap.
- Steps: call `requestPermission()` first in the click handler; register the service worker at startup when signed in so `ready` resolves at once.

### UI-16. Device images are about 4.4 MB
- Files: `web/pages/Dispositivos.svelte:7-9,173,232`; `web/assets/devices/*.png` (1.26 MB, 1.61 MB, 1.60 MB, shown about 190px tall).
- Steps: export WebP/AVIF about 600px wide; add `width`, `height`, `loading="lazy"`, `decoding="async"`.

### UI-17. TV launcher gallery overflows localStorage
- File: `web/pages/Dispositivos.svelte:19-38,130`.
- Problem: up to 8 JPEG data URLs (about 465 KB each) in `casita.webos.launcher.<id>` exceed Safari's ~5 MB limit, so saves fail and order/hidden settings are lost.
- Steps: keep images on the server (already posted to `/gallery`) or in IndexedDB; store only order, hidden and wallpaper choice in localStorage.

---

## Phase 4: remaining bugs and security (P2)

### BUG-5. Receipt from an earlier cycle skips the next payment; late receipt moves the due day
- Files: `server/db.mjs:527-533`.
- Problem: for non-auto payments, any receipt dated before `next_due` advances a cycle (no lower bound), so a 30-day first sync can swallow the current bill (Naturgy due 12-20 plus receipt 11-18 → `next_due` 2027-01-20). A late receipt re-anchors on the receipt date (due on the 15th, paid the 20th, due on the 20th from then on), unlike `payRecurring`.
- Steps: apply the 7-day `early` window to every recurring payment; always advance from `r.next_due` (repeat until after `e.date`), keeping the anchor day (BUG-1). Confirm with Gabriel that no bill is meant to be pay-as-you-go.
- Test: a receipt one month early doesn't move `next_due`; a receipt 5 days late moves one cycle and keeps the day.

### BUG-6. Deleting a paid recurring expense doesn't undo the payment
- Files: `deleteExpense` at `server/db.mjs:283`; advance at `:475-477`.
- Steps: in one transaction, if the deleted expense has `recurring_id` and `last_paid === date`, roll `next_due` back one cycle and restore `last_paid` from the previous linked expense. Or block the delete and offer "Deshacer pago".
- Test: pay, delete, assert `next_due` and `last_paid` restored.

### BUG-7. Archiving a person or category leaves their recurring payments in the forecast, but they stop auto-charging
- Files: `server/db.mjs:149-157` vs `:491-495`.
- Steps: wrap `archivePerson` in `tx()`; reassign or deactivate that person's recurring payments, projects and personal budgets; on `archiveCategory`, move linked recurring payments to "Otros".
- Test: archive a person or category with an auto payment; assert it is either still charged or no longer forecast, never both.

### BUG-8. Second process writes to the DB with no busy timeout and no unique index
- Files: `server/mcp.mjs:15` (read-write `openStore`, runs migrations `db.mjs:78-112`); `server/mcp-tools.mjs:10,15` ("read-only" summary calls `syncDueIncomes`, `db.mjs:232`, which inserts).
- Steps: `PRAGMA busy_timeout = 5000` in `openStore`; add a read-only mode for `mcp.mjs` that skips migrations and seeding; move `syncDueIncomes` out of GET paths into the hourly job; add the unique index from BUG-3; fix the "never writes" comments.
- Test: two handles on one temp file both run `syncDueIncomes` and produce one row per date.

### BUG-9. Gmail receipts lost after more than 7 days off, or more than 80 at once
- Files: `server/api.mjs:133`, `server/gmail.mjs:40,49`.
- Steps: `days = clamp(ceil((now - lastSync)/day) + 2, 7, 365)`; advance `lastSync` only when the batch wasn't truncated, or loop.
- Test: with a fake Gmail, `lastSync` 10 days old requests at least 12 days; 100 candidates drain over two runs.

### BUG-10. Bank CSV dates always read day-first (verify which banks are used)
- File: `server/bank-import.mjs:17-28` (split at `:20`).
- Steps: detect order per file (any first part over 12 → day-first; any second part over 12 → month-first); if ambiguous, use header language as a hint and warn in the preview.
- Test: a US-format file reads month-first; an ambiguous file warns.

### BUG-11. Sign rule turns purchases into refunds and deposits into charges
- File: `server/bank-import.mjs:207-215`; `classify` at `:46-56` has no deposit or transfer keywords.
- Steps: classify "deposito", "transferencia recibida", "planilla" as income; apply the sign rule only when it agrees with keywords, otherwise warn; optionally let the user pick "cargos son negativos/positivos" in the preview.
- Test: checking-account fixture with `DEPOSITO PLANILLA 1500.00`, `SUPER 99 -45.00`, `TRANSFERENCIA RECIBIDA 1500.00`.

### BUG-12. CSV export stops at 1,000 rows
- Files: `server/api.mjs:753`; `server/db.mjs:294` (`LIMIT 1000`).
- Steps: give export its own query or allow `limit = null`. Also (UI) `Gastos.svelte:152` ignores on-screen filters: pass the filters or label it "Exportar mes completo".
- Test: 1,200 expenses export 1,200 lines.

### BUG-13. Several paths can crash the server
- Files: no `unhandledRejection` handler; `server/index.mjs:88-89`; `server/briefing.mjs:139`; `server/media-gate.mjs:147,176-179`; `server/gmail.mjs:8-12` (ImapFlow without an `'error'` listener).
- Steps: add `.catch(log)` to each fire-and-forget call; `c.on('error', log)` in the Gmail client; a last-resort `process.on('unhandledRejection', log)` in `index.mjs`.
- Test: a notifier whose `notify` rejects inside the gate's `onEvent` doesn't crash the process.

### SEC-6 (Low). Member authorization gaps
- Files: `server/api.mjs:912-916` (POST `/api/devices/:id/gallery` runs `ares-install`, not covered by the check at `:481`); `:889,892` (`/api/network/private` and `/content` without the DNS right).
- Steps: add these to the role checks; better, a per-route role table that denies by default.

### SEC-7 (Low). Writes without confirmation, contrary to `README.md:56`
- Siri dictation (`api.mjs:407`, `directExpenses:true`), the `directExpenses` preference, Alexa "di/anuncia" and Spotify commands run immediately.
- Steps: update the README, or add a confirmation or amount threshold. Decide with Gabriel.

### SEC-8 (Low). MCP server passes email-derived text to agents and writes to the DB
- File: `server/mcp-tools.mjs:38-46`; `server/mcp.mjs`.
- Steps: label vendor, summary and note fields as untrusted email content in tool output, or omit free text; open the DB read-only (see BUG-8).

### SEC-9 (Low). Cross-site GETs with side effects over Tailscale
- `/api/assistant/status?start=1` starts Ollama (`api.mjs:822`), `/api/ai/team?refresh=1` runs PowerShell (`api.mjs:512`), `/api/spotify/auth` starts a login.
- Steps: the `Sec-Fetch-Site` check from SEC-1; move state-changing GETs to POST.

### SEC-10 (Low). Missing hardening headers and error leakage
- `api.mjs:170` sets no CSP, HSTS or Permissions-Policy; `api.mjs:957` returns raw `e.message` on 500; `serveStatic` prefix check at `api.mjs:169` has no separator.
- Steps: strict CSP (hash the inline theme script in `web/index.html`), HSTS behind Serve, generic 500 messages with server-side logging, separator-safe containment (`path.relative` and reject `..`).

### SEC-11 (Low). Secrets and operational info at rest
- `server/auth.mjs:76`: `sealer()` stores Gmail, ThinQ, Spotify, AdGuard and webOS secrets as plaintext if `APP_SECRET` is missing. Refuse to start or seal without it.
- Local backups in `data/respaldos` are unencrypted; consider encrypting them like the mirror.
- `scripts/setup-env.mjs:15` advises keeping a copy of `.env` next to backups; if that's the OneDrive mirror, it defeats its encryption. Change the advice (for example, a password manager).
- The Tailscale hostname is committed in `web/pages/Proteccion.svelte:5` and `Casita-Hub-Chat-Inicial.md:15`. Move it into config.

### SEC-12 (Low). Dependencies and CI
- `thinqconnect ^0.9.10-beta` (caret on a prerelease, native install scripts via aws-crt), `alexa-remote2 8.1.1` with the `alexa-cookie2` override (unofficial Amazon clients holding the refresh token). Pin exact versions and review on update; consider `npm ci --ignore-scripts` plus an explicit rebuild. Installing or changing packages needs Gabriel's yes.
- `.github/workflows/ci.yml` is fine (`contents: read`, `pull_request`). Optional: pin actions by SHA, `persist-credentials: false`.

### UI-18. PWA and service worker details
- No offline shell: with Tailscale off, the installed app shows a blank error. Optionally cache only `index.html` and hashed assets (never `/api/*`) and show "Sin conexión con Casita Hub".
- `web/public/sw.js:7` accepts `data.url` starting with `//`. Require `startsWith('/') && !startsWith('//')`.

---

## Phase 5: polish and maintainability (P3)

### UI-19. Design-system cleanup
- Three dialog patterns, native `confirm()` in 10 places, five icon-button classes (`.icon-btn` App:212, `.icon`, `.icon-action` Compras:134, `.close` Agenda:111, `.round` Resumen:284), six segmented-control variants, KPI tiles built twice (Gastos:156,191; Presupuesto:102), about 30 font sizes, many hardcoded hex values (Dispositivos 63, PantallaCancion 26, Presupuesto 20, Ajustes 14). Agenda `typeColors` (`Agenda.svelte:11-12`) use the iOS dark palette in light mode too.
- Steps: add type-scale tokens `--text-2xs … --text-xl` and status tokens (`--event-task` etc.) with light and dark values; build `IconButton` (min 40px on touch), `Segmented` (`role=radiogroup` or tablist), `Kpi`, `EmptyState`, `LoadingState`; share the gradient h1 (`Head.svelte:207-224`, `Resumen.svelte:276-279`).

### UI-20. Spanish copy consistency
- `Gastos.svelte:165` empty state says "+ Gasto" but the button is "+ Agregar" (`:84`).
- `Pagos.svelte:119` "el próximo pago pasa a {cada mes|personalizada} después" is ungrammatical. Use "El próximo pago queda para el {fecha}" with the computed date.
- Mixed terms: Proyectos/Metas, "Listas de compra"/"Lista de compras", Borrar/Eliminar/Descartar/Quitar/Desactivar, Hogar/Hogar y dispositivos/Dispositivos, Casita/Asistente. Pick one per concept (suggest: Eliminar to delete, Quitar to remove from a list) and add a glossary to `docs/`.
- Technical words shown to the member profile: "Ollama apagado / Iniciar Ollama" (`Asistente.svelte:44,48`), "Privado · local / Rápido", "Developer Mode", "Emparejar", "webOS", and a repo path in `AtajosIphone.svelte:31`. Use plain words or hide for the member.
- Eyebrows typed in capitals (`Ingresos.svelte:71`, `Presupuesto.svelte:64,69-72`, `Dispositivos.svelte:157`, `Redes.svelte:25`): write them in normal case, `.eyebrow` already uppercases via CSS.

### UI-21. Hardcoded household names
- `Gastos.svelte:175`, `Perfiles.svelte:11,89`, `AjustesAvisos.svelte:53`, `AlexaPanel.svelte:112` use `created_by==='owner'?'Gabriel':'Stephany'`. Use names from `/api/people` or the session.

### UI-22. Request and polling traffic
- `InicioEntretenimiento.svelte:44-73` (sequential Alexa calls every 30s plus each refresh), `Resumen.svelte:65-72` (60s), `App.svelte:84` (whole `/api/agenda` for a badge), `App.svelte:92-95` (60s), `PantallaCancion.svelte:112` (4s even in background), `Gastos.svelte:37-38,151` (search on every keystroke), `Ajustes.svelte:99-100` (PATCH per color-picker drag).
- Steps: debounce search (300ms); save color on `change`; add `/api/agenda/count`; skip polls when `document.hidden`; run Alexa now-playing calls in parallel; respect the Inicio "hidden" preference for the entertainment block (`Resumen.svelte:160`).

### UI-23. Code-split pages
- `web/App.svelte:6-24` imports all 15 pages statically, including admin-only ones. Use `() => import(...)` per page with `{#await}`.

### UI-24. Small ARIA and target-size fixes
- `Head.svelte:15` `aria-label` on a plain div (add `role="group"`); `Ajustes.svelte:82-83,90` add `aria-pressed`; `RecordatoriosHogar.svelte:71-73` use `role="radio"` + `aria-checked` inside the radiogroup; `Proyectos.svelte:86` label "Marcar 'X' como terminada" with `aria-pressed`; Compras `.check` 22px and `.icon-action` 32px (`:134,137`) to at least 40px on touch; Gastos `.tabs` as a real tablist; add a skip link and move focus to the page `<h1>` on route change; honor `prefers-reduced-motion` for smooth scrolling (`Ajustes.svelte go()`, `Asistente.svelte:35`).

### UI-25. Front-end correctness nits
- `web/lib/chat.svelte.js:20-24,41-44`: aborting an `ask` on profile switch appends "Respuesta detenida" to the new profile's chat. Ignore aborts from a profile switch.
- `ChatMensaje.svelte:9,12,44-50` mutates the `message` prop; move mutations into `chat.svelte.js`.
- `Proyectos.svelte:18` `open(p)` and `Compras.svelte:103` lack error handling.
- `Redes.svelte:37` links to `http://127.0.0.1:3080`, which on an iPhone points at the phone. Hide on mobile or explain it's for the PC.
- TV launcher (`tv-launcher/app/style.css`): strengthen the overlay gradient behind header and clock over user photos.

### BUG-14. Income has no twice-a-month (quincenal) option
- `server/db.mjs:167`: only "every 2 weeks". Panama salaries are often the 15th and last day. Add a `semimonthly` cadence with tests.

### BUG-15. "Today" uses different time zones
- Host time zone in `db.mjs:22`, `api.mjs:94,600,625`, `mcp-tools.mjs:3`, `receipts.mjs:28`; Panama time in `db.mjs:488`, `ingest.mjs:4`, monitors, `api.mjs:534`, backups. Add one `panamaToday()` helper and use it everywhere.

### BUG-16. Money as floats with naive rounding
- `round2(1.005)` gives 1 (`db.mjs:25`); copies in `receipts.mjs:27`, `rules.mjs:10-11`, `ai-gastos.mjs:9`, `api.mjs:848,858`. Short term: one shared helper (`Math.round((n + Number.EPSILON) * 100) / 100`) with tests. Long term: store integer cents (needs a migration and a backup first).

### BUG-17. Invalid dates silently become today
- `cleanExpense` (`db.mjs:254`), `addIncome` (`:188`), `addContribution` (`:597`). Return 400 when a provided date is invalid.

### BUG-18. Turning on the external backup copy runs the backup twice
- `api.mjs:457` then falls through to `:464`. Return after the first run.

### BUG-19. Apple Pay duplicate key depends on the minute
- `ingest.mjs:136` uses `floor(stamp/60000)`. A retry across a minute boundary creates a second confirmed expense. Use a wider window or reject a `possibleDuplicate` hit within about 2 minutes.

### BUG-20. Bank import gaps
- Refunds never offset spending; `/api/bank/import` (`api.mjs:659-669`) trusts the browser's movement list. Re-run `reconcile` on the server inside `importMissing`.

### MAINT-1. Structure
- `api.mjs` `handle()` is a ~580-line if-chain (`:373-958`) mixing all domains with embedded SQL (`:602,610-613,693-711`). Split into per-domain route modules with a route table (this also enables SEC-6's deny-by-default roles).
- Category-memory code duplicated (`api.mjs:700-711` and `bank-import.mjs:283-291`).
- "Spent in a period" computed four ways (`db.summary`, `/home/week`, `ai-insights.spending`, `mcp-tools`): root cause of BUG-4. One function.
- Migrations in two styles (`db.mjs:78-81`, `:95-104`) with no `PRAGMA user_version` or transaction. Move to versioned migrations in a transaction.
- Six date helpers (`db.advance`, `reminders.advance`, `monitors.addDays`, `mcp-tools.addDays`, `ai-gastos.addDays`, `ai-insights.shift`). One module.

### TEST-1. Tests to add on money paths
Multi-step advance (payments, income, reminders); receipt dedupe vs recurring, manual, bank and wallet; `summary.total` equals the sum of all confirmed expenses regardless of category or person state; deleting or editing a recurring-linked expense; income source edits; US-format and checking-account CSVs; export over 1,000 rows. Five suites (`bank-import`, `recurring-auto`, `core`, `revision-fixes`, `backups`) currently pass with no dependencies installed.

---

## What's already done well (keep it)
- SQL fully parameterized; media-guard path checks cover symlinks, hard links, realpath and TOCTOU.
- LLMs never get tools; writes go through deterministic rules and confirmation cards; CLI runs are ephemeral with schema-constrained output.
- Local auth: scrypt, `timingSafeEqual`, 5-attempt / 15-minute lockout, hashed session tokens, HttpOnly SameSite=Strict cookies, sessions revoked on password change, and the password path requires a localhost `Host`.
- Backup mirror uses AES-256-GCM with random salt and IV and a scrypt-derived key.
- Service worker caches nothing; API responses are `no-store`; no `{@html}`; chat links limited to https; outbound fetches use `redirect: 'error'`.
- iPhone layout already has 44px targets, safe areas and 16px inputs.
