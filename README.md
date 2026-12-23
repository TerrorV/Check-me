# Check-me (web client)

React + TypeScript + Vite client for Checkme shared checklists. Plan, backlog and API contract live in the Checkme.API repo under `docs/`.

## Commands

| Command | What it does |
|---|---|
| `npm ci` | Install exact dependencies (Node 24) |
| `npm run dev` | Dev server at http://localhost:5173 |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc -b` |
| `npm test` | Vitest + Testing Library (jsdom) |
| `npm run build` | Production build into `dist/`; `BRAND=<name>` builds another brand (see Brands) |
| `npm run gen:api` | Regenerate `src/api/schema.ts` from `api/openapi-v2.json` |
| `npm run gen:inventory-api` | Regenerate `src/inventory/schema.ts` from `api/inventory-swagger.json` |
| `./scripts/e2e.sh` (`npm run e2e`) | End-to-end check against the real API (see below); not part of `check.sh` |
| `./scripts/check.sh` | install, API types (Checkme and InventoryService) up to date, lint, typecheck, test, build, PWA output and the languages in it (`scripts/check-pwa.mjs`), the default, home and sample brands (`scripts/check-brand.mjs`); must exit 0 before a commit |

## Configuration

`VITE_API_BASE` is the API origin (e.g. `https://localhost:5001`), set in `.env.development` / `.env.production` or `.env.local`. Empty means the page's own origin.

The inventory screens (`#/inventory`) need the InventoryService address and its API key. They are entered on the inventory settings screen (`#/inventory/settings`) and kept in this browser's `localStorage` only (key `checkme.inventory.settings`); the key goes to that address in the `X-Api-Key` header and nowhere else. InventoryService must list the page's origin in `Access:CorsOrigins`.

## Brands

`brand/<name>/` holds everything that carries the product's name or look; `BRAND=<name>` (default `default`) picks the folder for `npm run dev` and `npm run build`. The build stops with the reasons when a brand is incomplete.

- `brand.json` (shape: `brand/types.ts`): `name`, `shortName` (under the installed app's icon), `description`, `language`, `supportUrl` (a Help button in the app bar; `null` for none), `colors` (`statusBar` and `splash` for the installed app; `light` and `dark` theme colours, each a `#rrggbb` or its `main`/`light`/`dark` shades; `dark: null` keeps the app light on a device in dark mode, as the default brand does), optional `maskableIcons` (`true`: Android may crop the logos to its icon shape, so they must fill the square and keep the picture inside the middle circle, 80 % of the width; without it Android puts them on a white plate) and the `features` switches (see Feature switches). `language` sets the page's and the manifest's language tag, and the language the app starts in when neither the user nor the browser asks for one it has (see Languages).
- `public/`: `logo192.png`, `logo512.png` (PNG of exactly that size), `favicon.ico` and `robots.txt`, served from the site root as they are.

`brand/domako/` is the home brand (PLAN.md D17): every feature on, teal and amber, light and dark. Its icons come from `brand/domako/icon.svg`; after a change run `node scripts/make-icons.mjs domako` (needs the Chromium that `scripts/e2e.sh` installs) and commit the SVG with the files it writes. `brand/sample/` exists only for the checks; it has every feature switched off. Code takes the name from `brand` in `src/brand.ts`; ESLint fails on a brand's name written in `src/`. Storage keys and the database name (`checkme…`) are the same in every brand.

### Feature switches

`features` in `brand.json`; each is `true` or `false`, and all three `false` leaves a plain shared checklist.

| Switch | Off removes |
|---|---|
| `inventory` | the inventory button, the `#/inventory` routes (they open the list) and its screens, including its settings; settings a browser already saved are ignored and InventoryService is never called |
| `scan` | the scan buttons (on the list and in Put away), the scanner and the barcode reader with its WebAssembly file |
| `recognition` | the photo button and dialog; needs `inventory` on, because InventoryService does the recognising |

The build does not contain the code of a switched-off feature: `vite` gets one constant per switch (`__FEATURE_SCAN__` and so on, `brand/brand.ts`), tested where the feature is used. `scripts/check-brand.mjs` fails when a chunk or a text of a switched-off feature, in any language, is in the output.

### Ship a branded build

1. Copy `brand/default/` to `brand/<name>/`. Edit `brand.json` and replace the files in `public/` (same names; the PNGs exactly 192x192 and 512x512, `favicon.ico`, `robots.txt`). From one SVG, `brand/<name>/icon.svg`, `node scripts/make-icons.mjs <name>` draws the three icon files.
2. Set the switches. ESLint refuses a brand's `name` or `shortName` anywhere in `src/` text, so a brand named after an ordinary word can make `npm run lint` fail.
3. Set `VITE_API_BASE` to this brand's Checkme API (`.env.production.local`), or to nothing when the API serves the same origin. It is one deployment per brand, with its own API and database.
4. Check: `./scripts/check.sh`, then `BRAND=<name> ./scripts/e2e.sh`.
5. Build: `npm ci && BRAND=<name> npm run build`, then `node scripts/check-pwa.mjs dist` and `node scripts/check-brand.mjs dist <name>`.
6. Publish `dist/` to the brand's static host over HTTPS. The API must allow that origin, and with `inventory` on, InventoryService must list it in `Access:CorsOrigins`.

## Languages

The app is in English, Bulgarian and Spanish (PLAN.md D18). The app bar's language menu switches; the choice stays in this browser (`localStorage` key `checkme.language`). Without one it is the first of the browser's languages the app has, then the brand's `language`, then English. `<html lang>`, MUI's own texts, numbers and dates follow. A quantity can always be typed with a dot or a comma. Units are words on screen only: stored and sent are `pcs`, `g`, `kg`, `ml` and `l`. Names and other user data are never translated; the one exception is the note InventoryService itself writes on a recipe's deduction ("Pancakes for 6 servings", `src/inventory/stockFormat.ts`).

- Texts are in `src/i18n/<part>/<language>.ts`: `core`, and one folder per feature switch (`inventory`, `scan`, `recognition`), whose keys start with the feature's name (photo recognition also uses `inventory` texts: it needs that switch). `language-<code>.ts` puts a language together, without the features that are off; it is a chunk of its own, loaded when used and precached by the service worker, so switching works offline.
- In a component: `const { t } = useTexts()`, then `t('list.edit', { name })`. English is the source: keys, `{placeholders}` and plurals (`{ one, other }`, picked by `Intl.PluralRules` from `count`) are typed after it. A missing key is a type error, a missing placeholder fails `catalogues.test.ts`.
- Text written into JSX fails `npm run lint` anywhere in `src/` except the tests (`eslint/noHardCodedText.ts`). The rule cannot see a text that reaches the screen through a variable or a state.
- InventoryService answers in English, so `src/inventory/failures.ts` words a failed call from its status and fields (`code`, `allowedUnits`, `available` and so on). A failure without a wording of its own shows a general sentence, with the service's text behind "Details" (`ProblemAlert`). When the service gets a new `code`, add a text and a line there.
- Wording: short and informal (Bulgarian "ти", Spanish "tú"). To tick off is "отметна" / "tachar", an item is "продукт" / "producto". Labels must fit a 360 px wide screen. A name's gender and number are not known, so put it in quotes or after a colon ("Прибрано: Мляко, 1 л.") rather than making a verb or adjective agree with it.

### Add a language

Example: German, `de`.

1. `src/i18n/languages.ts`: add `de: 'Deutsch'` to `languageNames`. The language menu and the choice at the start follow it. Codes are the first part of a BCP 47 tag (`de`, not `de-AT`).
2. Copy `en.ts` to `de.ts` in each of `src/i18n/core/`, `inventory/`, `recognition/` and `scan/`. Take the first and last lines from `es.ts` (`satisfies Translation<typeof english>`), then translate; keep the keys, their order and the `{placeholders}`. A text with `{count}` needs the plural forms `Intl.PluralRules` has for the language (`one`, `few`, `many`, `other` and so on).
3. Copy `src/i18n/language-es.ts` to `language-de.ts` and change its imports; MUI's own texts are the `deDE` of `@mui/material/locale`.
4. `src/i18n/load.ts`: add `de: () => import('./language-de')`.
5. Tests: add the language's expected words to `src/i18n/language.test.tsx`, `src/inventory/language.test.tsx`, `src/inventory/failures.test.ts` and `src/photo/language.test.tsx`, and its labels to `e2e/layout.e2e.ts` and `e2e/inventoryLayout.e2e.ts`.
6. Run `npm run typecheck` (names what is still missing), `./scripts/check.sh` and `./scripts/e2e.sh` (measures the screens at 360 px). Then have a native speaker read the catalogues and look at the screens: `CHECKME_E2E_SHOTS=<folder> ./scripts/e2e.sh` saves a picture of each inventory and photo state.

## End-to-end check

`./scripts/e2e.sh` needs .NET 10, `curl` and a Checkme.API checkout next to this repo (`CHECKME_API_DIR`). It builds the API from that checkout's `HEAD` (`CHECKME_API_REF`, or `WORKTREE` for uncommitted changes) in a temporary directory, starts it on `127.0.0.1` with a new SQLite database there, builds the client with an empty `VITE_API_BASE` and serves it with `vite preview` (`e2e/preview.config.ts`), proxying `/api` so client and API share one origin. Playwright (Chromium, installed on first run into `~/.cache/ms-playwright`) then runs `e2e/*.e2e.ts`: two browser contexts on one list, an add in one shows in the other, and an add made offline shows once in both and on the server after reconnecting and after a reload; the scanner ticking off products from a generated camera video, online and offline, the brand's feature switches (`features.e2e.ts`), switching the language offline (`language.e2e.ts`), and the texts of the scanner, the inventory screens and the photo dialog at 360 px in every language (`layout.e2e.ts`, `inventoryLayout.e2e.ts`; the browser answers for InventoryService, which does not run). `BRAND=sample ./scripts/e2e.sh` runs it on a plain checklist; the scanner test is then skipped. It exits non-zero on failure and then prints the API and preview logs and keeps the temporary directory (traces under `test-results/`); `CHECKME_E2E_KEEP=1` keeps it after a pass too.

## Structure

- `brand/` - the brands (see Brands); `brand.ts` reads and checks them at build time and fills `index.html`, the manifest and `src/brand.ts`. `src/theme.ts` makes the MUI theme from the brand's colours. A brand with dark colours also gets clearer inventory tabs and darker dark-mode dialogs than plain MUI; `brand/contrast.test.ts` checks the home brand's contrasts.
- `api/openapi-v2.json` - copy of the published contract (Checkme.API `docs/openapi-v2.json`); `check.sh` warns when the API repo's copy differs.
- `src/api/` - `schema.ts` (generated, do not edit) and `client.ts`, the typed v2 client (openapi-fetch).
- `src/store/` - `ListStore` interface the screens use; `applyOp` (local copy of the api-v2 op rules); `SyncedListStore`, the app's store: every action is an op applied locally and queued in IndexedDB (`localDb.ts`, database `checkme`), sent in order with retry and backoff, then the list catches up from `/changes` (`410`: full reload, outbox re-applied). `LiveUpdates` keeps the open list's event stream (`/events`) open: a newer `version` makes the store fetch changes; a failed stream reconnects with backoff (1 s .. 60 s, at once on `online`) and the store polls every 30 s until it delivers again. `MemoryListStore` backs component tests.
- `e2e/` - Playwright tests run by `scripts/e2e.sh` (`playwright.config.ts`): `sync.e2e.ts`, and `scan.e2e.ts` with a barcode video that `fakeCamera.ts` generates as Chromium's camera; named `*.e2e.ts` so Vitest leaves them alone.
- `src/test/fakeServer.ts` - in-memory v2 API used by the store tests (offline, lost responses, injected errors, trimmed change log, fake event stream).
- `src/screens/` - function components: list screen (outstanding, add/search field, collapsible done section), edit dialog, open-list dialog.
- `src/i18n/` - languages (see Languages): `LanguageProvider` loads the start language before anything shows (`load.ts`; any other language when that one cannot be loaded), `context.ts` has `useTexts`, `messages.ts` the types and `t`, `LanguageMenu` the app bar button.
- `src/pwa/` - installable app (vite-plugin-pwa, configured in `vite.config.ts`): the service worker precaches the app shell (`index.html`, scripts, icons, `manifest.webmanifest`), so the app starts offline and the lists come from IndexedDB; a new deploy waits until the user picks Reload in the "new version" prompt (`UpdatePrompt`), and an open page checks for one every hour. There is no service worker in `npm run dev`; a service worker needs HTTPS or `localhost`.
- `api/inventory-swagger.json` - copy of InventoryService's `InventoryService.Client/swagger.json`; `check.sh` warns when that repo's copy differs.
- `src/inventory/` - inventory section (PLAN.md D11): `schema.ts` (generated, do not edit) and `client.ts`, the typed InventoryService client (openapi-fetch, `X-Api-Key`); `settings.ts` (address and key in `localStorage`); `route.ts` (`#/inventory`, `#/inventory/stock`, `#/inventory/deductions`, `#/inventory/reorder`, `#/inventory/settings`); `InventorySection` (app bar, tabs, settings icon), `SettingsScreen` (saving checks the connection) and `PutAwayScreen`: pending intake, each with the suggested item preselected (or a new item), quantity, a unit picker limited to the item's `allowedUnits`, a location picker, Put away (assign) and Dismiss; `StockScreen` (Stock tab): items searched by part of the name with amount, unit and locations, and per item (`StockItemView`, `MovementForm`) a movement form (reason Used/Sold/Added/Correction, quantity, unit from `allowedUnits`, note; a 422 shows the accepted units, a 409 the stock on hand; a retry of the same movement reuses its `Idempotency-Key`) and the history, newest first; `DeductionsScreen` (Deductions tab): proposed consumption (`ProposalCard`), each line's quantity and unit editable (Save changes, or saved before Confirm), Confirm (all lines or none; a 409 shows every short line with the stock on hand) and Reject, plus `RecipeProposeForm`, a recipe and servings that InventoryService scales into a new proposal; `ReorderScreen` (Reorder tab): open reorder suggestions (`SuggestionCard`) in To decide, Waiting for the shopping list (with why the push failed) and On the shopping list; Add to shopping list (accept; InventoryService pushes the item once, with a fixed list item id), Try again and Dismiss, a 409 or 404 drops or moves the card; `ReorderSettingsForm` on each stock item and behind a card's Threshold button: reorder threshold (base unit, 0 or more) and mode Off/Suggest/Auto, saved as a PUT of the item just read with only those two fields changed; `failures.ts` and `ProblemAlert` word and show a failed call, `stockFormat.ts` and `reorderFormat.ts` the amounts, dates and suggestions (see Languages). `src/test/fakeInventory.ts` is the fake client the component tests use.
- `src/scan/` - barcode scanner: `ScannerDialog` (camera picture, Light button where the camera has a torch, number field) calls `onDetected` with a checked EAN-8 or EAN-13 (UPC codes as the EAN-13 with a leading 0, `barcode.ts`) and releases the camera when it is unmounted. `detector.ts` picks the browser's BarcodeDetector, or loads `fallbackDetector.ts` (`zxing-wasm`, zxing-cpp as WebAssembly) with `import()`. The WebAssembly file (about 1 MB) comes from this site, not a CDN, and is kept by the service worker from the first scan on; `scripts/check-pwa.mjs` fails when the fallback gets into the main bundle or the precache. The camera needs HTTPS or `localhost`. `ScanToTick`, opened by the scan button next to the add field, ticks the scanned product off (`resolveBarcode.ts`): the outstanding item that carries the barcode, else the one named as this browser remembers it (`knownBarcodes.ts`, `localStorage` key `checkme.knownBarcodes`), else the one named as InventoryService's `by-barcode` answers (only when the inventory section is configured and the browser is online; 4 s at most). Otherwise `UnknownBarcodeDialog` asks: pick an outstanding item or add a new one as bought; the barcode is then saved on the item and remembered. Every tick has an Undo, which also takes back the link; after undoing an automatic tick, the next scan of that barcode asks. When InventoryService reports `productLookup` in `GET /api/capabilities`, a barcode that neither the list, this browser nor the inventory's items know is looked up with `GET /api/products/{barcode}` (`productLookup.ts`): the name, pack quantity and unit pre-fill the "add as bought" form, with the Open Food Facts credit for data from there; no answer means the empty form.
- `src/photo/` - photo recognition (PLAN.md D14). `useRecognition` asks InventoryService's `GET /api/capabilities` when a list opens and when the connection comes back; the photo button next to the scan button shows only when it reports `recognition`. `PhotoDialog` (loaded on first use): the mode (single item, receipt, cart), then a photo from the camera or a file, which `preparePhoto.ts` turns into a JPEG of at most 2048 px without the camera's metadata; it goes to `POST /api/recognition` with the outstanding names as candidates. The photo stays in memory only, until InventoryService has answered or, after an error that sending it again may solve, until "Try again" or closing. `photoLines.ts` matches the products to outstanding items (barcode on the item, barcode known to this browser, name) and puts the same product seen twice into one line. `ConfirmPhoto` shows "Tick these" and "Add as bought"; each line can be unticked, moved to another item, renamed and given another amount. An unsure product (confidence under 0.5) and one that is ticked off already start unticked. Only Confirm changes the list. An item keeps the amount and barcode it has; a barcode from a photo is not remembered in the browser.
- `src/routing/` - share links `/#/l/{listId}` and the browser-local pointer to the last open list.
