# Veldrune: Project Handoff

Dec 1, 2026 | @Philip R. McDavid-Hodder

## Overview

Veldrune is a responsive household command center for families, roommates, and multigenerational homes. Each person can have a login or be managed without one. Households set roles and permissions, and the app covers calendar, shopping, kitchen, pantry, chores, pets, and messaging.

## Stack and tools

- Frontend: Vite, React 19, TypeScript, React Router, motion (animation), plain CSS driven by design tokens. No Tailwind.
- Backend: Supabase (hosted Postgres, Auth with Google, Realtime, Edge Functions on Deno).
- Google Calendar API with OAuth 2.0. Refresh tokens are stored server-side only.
- Editor: WebStorm. Supabase CLI for functions and secrets.

## Project structure

| Folder | Contents |
| --- | --- |
| src/components/ui/ | Shared components: Button, IconButton, Input, FormField, Card, Alert, NoticeBar, Spinner, Stack, Tabs |
| src/styles/ | tokens.css (all design variables); index.css imports every stylesheet, ending with responsive.css (phone header and menu, swipeable sections, single-pane messages, touch sizing) |
| src/lib/ | auth.ts (getErrorMessage), motion.ts (page and stagger variants), useAsyncData.ts (load-on-mount data hook), database.types.ts (generated Supabase types), sql.ts (sqlNull) |
| src/features/households/ | HouseholdShell (header and nav), HouseholdPage (overview tiles), ManagePage (people and roles) |
| src/features/calendar/ | Calendar panel, month grid, Google sync APIs |
| src/features/members/ | Members, roles, role editor, invitations, permissions |
| src/features/shopping/ | Shopping page, tile, API and hook; money.ts and spending.ts hold the maths, with tests beside them |
| src/features/lists/ | Shared lists page (?list= selects the open list), overview tile, API and hook |
| src/features/kitchen/ | Recipe book (KitchenPage), recipe page (RecipeReaderPage) with discussion and variations, recipe form, pantry. courses.ts and categories.ts hold the course, cuisine and diet lists, which must match the database checks |
| src/features/chores/ | Chores page with This Week, Schedule and Chore List tabs |
| src/features/pets/ | Pets board, routines, tile, API and hook |
| src/features/trends/ | Trends page, charts.tsx (stacked columns, bar lists), trendsApi.ts, trendsMath.ts with tests |
| src/features/budget/ | Budget page (Month, Balances, Bills, Settings tabs), budgetApi.ts, useBudget.ts hooks, budgetMath.ts with its tests |
| src/features/messages/ | Messages page, thread view, connections |
| src/features/notifications/ | Notification bell and API |
| src/components/layout/ | AppShell (header, switcher, messages link, bell, sign out) |
| src/App.tsx | All routes |
| supabase/functions/ | google-calendar-connect, -callback (no JWT), -pull, -push, import-recipe, \_shared/ (householdPush.ts is used only by -pull and -push) |
| supabase/\*.sql | Migrations, in the order listed below |
| tools/make-icons.mjs | Development only: makes public/icons from the logo |
| tools/sample-data/ | Development only: supabaseStandIn.ts (answers every query with sample data and counts requests), vite.config.ts (serves the app with it), check.mjs (browser checks). Never imported by the app |

## Conventions

- Style everything through tokens in tokens.css. Do not hardcode values.
- Responsive: only two screen widths, phone @media (max-width: 600px) and tablet @media (max-width: 960px). Touch sizing uses @media (pointer: coarse) with --tap-min (44px). Text is at least --text-xs (13px); --text-badge (11px) is for count badges and tiny pills only. Fields use 16px text on touchscreens so iPhones don't zoom.
- Use the shared UI components rather than raw elements.
- Confirmations: `const confirm = useConfirm()` from components/ui, then `if (!(await confirm('Delete this photo?'))) return;`. Never window.confirm. The first question becomes the title, the rest the description; the button takes the question's first word (Delete, Remove, ...) and destructive words get the danger style.
- Overlays use Radix primitives (@radix-ui/react-popover, -dialog, -alert-dialog; tab bars use -tabs), styled in dialogs.css. When one opens from code rather than a Radix Trigger, return focus by hand in onCloseAutoFocus (see ConfirmProvider and MadeItGallery).
- Icons come from components/icons, which re-exports Lucide (lucide-react) under app names (BellIcon, CloseIcon, ...). Icons size to the text via .lucide in components.css and are hidden from screen readers, so label the button around them. Don't use text symbols (×, ‹, ›, ↗) as icons.
- Paid services stay off until the app makes its own money (owner, Dec 2, 2026). Build the free option first and leave a switch for the paid one: for example, receipts are read on the phone for free, with an AI reader that turns on later by adding a secret. Free services in use: Open Food Facts (barcodes), TheMealDB (recipes), Supabase's pg_cron.
- Dependencies are pinned to exact versions at least two weeks old (npm install --save-exact).
- After any npm install, before committing: compare package-lock.json with the last commit and confirm no package that was already there changed version, and that every newly added package (including the ones it pulls in) is at least two weeks old (`npm view <name> time`). npm can quietly upgrade existing packages within their ranges: installing Vitest on Dec 2, 2026 moved vite and @vitejs/plugin-react to releases from that day. Hold a too-new pulled-in package back with "overrides" in package.json (tinybench and tinyexec are held there for Vitest).
- Feature folders hold the page, components, API module, and hooks for that feature.
- Row-level security is the real permission check. The UI only hides or shows controls.
- Permission keys: manage\_household, manage\_members, manage\_roles, manage\_calendar, manage\_content.
- Built-in roles: Host, Manager, Member. Households can also create custom roles, which affect only that household.
- Tab and filter state lives in URL query params (for example ?tab=), so refresh keeps the user on the same view.
- Tab bars use `<Tabs label items value onChange>` from components/ui (Radix Tabs: arrow keys, Home/End, the panel labelled by its tab). Its children are the open tab's panel; `variant="book"` gives the recipe book's outlined toggle and `actions` puts a button at the end of the bar. Filters and pickers that don't swap a panel (the recipe status filter, the Lists picker) stay as aria-pressed buttons.
- Errors go through getErrorMessage so Supabase messages show in the UI.
- Load data with useAsyncData(queryKey, load), which runs on TanStack Query (src/lib/queryClient.ts). The key names the data and must include every input load uses, e.g. ['recipes', householdId]; components using the same key share one cached copy, and refresh() from any of them updates all. Pages show cached data instantly and refresh it in the background (staleTime 0); households and permissions use a 5-minute window. fetchMyPersonId() is cached for the whole sign-in. The cache is cleared when the signed-in person changes (AuthProvider).
- Overview tiles use their page's hook (useShopping, useChoreBoard, useLists, usePets, usePantry, and useBudgetMonth/useBudgetBalances) so a tile and its page share one cached copy. The Kitchen tile and Find recipes use useRecipeRows (['recipe-rows', id], recipes only), not the recipe book's heavier useRecipes. listHouseholdMembers goes through the query client (['members', id], staleTime 0), so simultaneous callers share one request. Permissions always come from useAccess (['access', id], 5 minutes, refreshed by RolesPanel after role changes); don't call fetchMyPermissions inside another load (useEvents used to). Pending invitations (['my-invitations']) are checked on page changes and tab focus at most once a minute.
- After creating something on one page and opening it on another, refresh or drop the shared key first (see createHousehold, respondToInvitation, and FindRecipesPage's save), or the next page may show the old copy.
- Pages load on demand (Dec 2, 2026): App.tsx lists every page in pageLoaders and lazy-loads it; AnimatedOutlet shows a spinner meanwhile, and the rest download in the background 4 seconds after the first page. Feature index.ts files must not export pages, or every page lands in the first download. vite.config.ts keeps react, supabase and ui-kit (Radix, Lucide, TanStack) in their own files so they stay cached across deploys. A new page goes in pageLoaders and in check.mjs's PAGES.
- Animations use motion's lightweight form: `import { m } from 'motion/react'` and `<m.div>`, never `motion.div`. main.tsx wraps the app in LazyMotion (strict, so motion.* throws) and loads lib/motionFeatures.ts (domAnimation) after the first page. Switch it to domMax only if drag or layout animations are needed.
- Don't write useEffect(() => { refresh() }), which fails react-hooks/set-state-in-effect. Keep npm run lint at zero problems.
- SQL is saved to supabase/ and run from the file, followed by check queries.
- Sample data: `npm run dev:sample` runs the app at localhost:5199 with no sign-in or database (changes aren't kept). `npm run check:pages` checks all 21 pages at phone, tablet and desktop width (content shows, no errors, no sideways scroll) and counts the requests in a typical session (163 on Dec 1, 2026); add `-- --build` to check the production build as deployed (split into files), and `-- --shots` for screenshots in tools/sample-data/shots (ignored by git). Run it before committing UI or data-loading changes. New pages go in its PAGES list, and new columns the app reads go in the stand-in's sample rows. Needs `npx playwright install chromium` once.
- Tests (Dec 2, 2026): `npm test` runs Vitest (5.1.1) on src/\*\*/\*.test.ts, `npm run test:watch` reruns on save. They run in America/Chicago (vitest.config.ts) so day and month grouping is the same on every computer. Covered: shopping money maths (money.test.ts: dollars in and out, coupons good until the end of their local day, list totals and their text) and spending (spending.test.ts: one price per item, months, trips, stores). Keep the maths in files with no database import (money.ts, spending.ts) so tests can load them; spendingApi.ts only fetches.
- The Supabase client is typed from src/lib/database.types.ts (generated, never hand-edited). After every migration, regenerate it with `npx supabase gen types typescript --remote --schema public > src/lib/database.types.ts`, then run `npx tsc -b`. The generated function arguments are all non-null, but our SQL functions take NULL on purpose (no id when creating, no photo, no store): wrap those arguments in sqlNull() from src/lib/sql.ts rather than casting the whole call.

## Features built and confirmed working

- Google Calendar sync: connect, pull, push, and a Host Reconnect button.
- Households: create, switch, roles and permissions, email invitations with a role, member removal.
- Shopping: items are added by ingredient. An item goes on the list only when it is out of stock. The list is live (realtime\_shopping\_phase27, Dec 2, 2026): useShopping subscribes to shopping\_items and stores and reloads once per burst of changes, so everyone's open list, the overview tile and the Spending tab stay current.
- Pantry: a separate tab from the recipe book, with stock checks against the shopping rules.
- Recipe book: redesigned Dec 1, 2026 as an upscale bound-book layout (title page, contents by course as chapters, photo cards, folio recipe page). Categories: course (chapters), cuisine, dietary tags, prep and cook time. Filters (search, cuisine, diet, time, status) and sort live in URL params. Optional photo per recipe (private recipe-photos bucket). "Make a variation" saves an edited copy as a new recipe linked by based\_on\_id. Each recipe has a live discussion; its author and past commenters are notified, one notification per recipe. Recipes can be edited.
- "From our kitchen": any household member can add their own photo of a recipe they made (recipe\_made\_photos, no notifications, by owner decision). Editors can make one the cover.
- Find recipes (/h/:id/kitchen/find): the Recipe library tab searches TheMealDB's free API from the browser (test key "1", personal and non-commercial use) and maps category and area onto course, cuisine and diets. The From the web tab opens a Google search in a new tab, offers a "Save to Veldrune" bookmarklet (/save-recipe?url= forwards to the last household's Find page), and imports a pasted link. Every found recipe opens in the recipe form for review before saving. import-recipe also returns description, prep and cook minutes, and the photo as a data URL, fetched with the same private-address and redirect checks. Paid search APIs were ruled out by the owner (Google's is closed to new users; Brave's needs a card). Import reads schema.org Recipe markup. Sites that block server requests show a clear message and offer manual entry with a Source link. Veldrune does not bypass site blocks.
- Chores: This Week, Schedule, and Chore List tabs. Chores can be pulled from an API and edited. The schedule builder creates a weekly plan; a manager approves it and members get a notification. Urgent chores can be pushed as one-off chores.
- Pets: a daily board for dog pads and dog food, cat canned food and pill schedule, configurable routines, and extra feedings at a chosen time.
- Messaging code is delivered (see open items for confirmation).
- Notifications bell.
- Overview and Manage (owner, Dec 2, 2026): People (MembersPanel) and Roles (RolesPanel) moved off the overview to /h/:id/manage (the Manage tab). The overview's second row starts with Scan a receipt (shopping/receipts/ReceiptTile.tsx): the receipt dialog with every read item ticked for the pantry, so one scan stocks the pantry and counts in the budget's Groceries (for whoever paid, when the Host has set a groceries split).
- Trends (/h/:id/trends, Dec 2, 2026; no migration): Spending (12 months of shopping and bills as stacked columns, bills by category), Stores (spend share, trips as days shopped, average trip, last visit), Items (bought most often with the usual store, most spent on, price changes comparing the first and latest purchase of the same size at least two weeks apart), Kitchen (recipes made most, pantry items used most, low now). Worked out in the browser (trendsMath.ts, tested) from shopping_prices without replaced rows, budget_charges of kind bill, and pantry_cooks with pantry_usage, so the viewer only sees what they may. Charts (trends/charts.tsx) follow the dataviz rules: --chart-1/2/3 tokens validated for colour-blind safety in light and dark, legend for two series, a readout on hover or focus, an accessible label per column, and Show as table.
- Receipts (Dec 2, 2026, receipts_phase31): Shopping > Spending > Add a receipt takes or chooses a photo, reads it on the phone with tesseract.js (free; worker, engine and English data served from /ocr/ by the ocrFiles plugin in vite.config.ts, copied from node_modules, never a CDN; the photo isn't uploaded or kept), and parseReceipt.ts finds store, date, items, coupons (minus lines and SAVINGS/COUPON lines attach to the item above), tax and total, with tests. The person checks it (a live line compares items plus tax with the printed total), picks who paid, can tick items for the pantry, and saves. Each item becomes a shopping_prices row (tax as '__tax') recorded to the payer, so it counts in Spending and the budget's Groceries; list prices from the same store that day are marked replaced_by_receipt so the trip counts once. receipts/readers.ts is where an AI reader goes later (an Edge Function with a secret); only the free reader exists now. Type it in works without a photo. Tested end to end with a rendered receipt: read in about 3 seconds, every line right.
- Pantry barcode scanning (Dec 2, 2026, pantry_barcodes_phase30): Pantry > Scan to add opens the back camera (kitchen/scan). Android Chrome uses its built-in BarcodeDetector; elsewhere (iPhones) barcode-detector with zxing-wasm, whose .wasm is served from Veldrune (imported with ?url), not a CDN. A barcode is looked up in the household's own memory (pantry_barcodes) first, then Open Food Facts (free, no key; only the number is sent), then typed by hand; it's remembered for next time with the name, brand, usual amount, place and store. Scanning something already in the pantry tops it up. Each pantry item shows its brand and the store it came from. Barcodes are stored cleaned (normalizeBarcode: digits only, a 13-digit code with a leading 0 becomes the 12-digit UPC). Tested with a drawn EAN-13 played to Chrome as a fake camera. Coming next: rewards cards (each person's own, shareable with the household).
- Budget (/h/:id/budget, built Dec 2, 2026, budget\_phase28). Owner decisions: the Host (anyone with Household settings) sets up bills, amounts and each person's starting share, and chooses Shared (everyone sees every share, payment and balance) or Private (members see the bills, their own shares and payments, and only balances involving them; the Host sees all). Every member can change their own share of a bill (standing, Bills tab) or of a month's charge, and log what they've paid; they can't change anyone else's, and shares that don't add up show as over or under for the Host. Bills are monthly, yearly or one-off expenses; each month (prepare\_budget\_month, run when a month is opened) every bill becomes a charge with one row per person (share\_cents, paid\_cents). Groceries: each month, prices entered on checked-off shopping items become a Groceries charge, paid by whoever checked them off and split by the Host's percentages (Settings tab); it can't be edited by hand. Balances (budget\_balances): paid minus share across charges that are due or paid toward, plus payments between people, settled in the fewest payments; nothing before the budget's start date counts. Deleting a bill keeps months already paid toward, so balances don't move. No money moves; it's a record. The overview's Budget tile (BudgetTile.tsx) shows your share this month and what you've paid, up to two balances involving you, and anything past due, from the same cached data as the page. Due-date reminders (budget_reminders_phase29, Dec 2, 2026): pg_cron runs send_budget_reminders() daily at 13:00 UTC; it opens the months it needs (prepare_budget_month_internal), then notifies each person with a login whose share isn't covered, N days before a bill is due (Host's choice, 0 is off, default 3), once per person per bill (budget_reminders), skipping bills already paid in full. Dates use the household time zone saved from the Host's browser. The bell opens /h/:id/budget for kind 'budget_due'.
- Add to home screen (Dec 2, 2026): public/manifest.webmanifest (name Veldrune, opens /app full screen, parchment background, forest theme colour) and icons in public/icons cropped from the dragon in veldrune-logo.png, including a maskable icon for Android and apple-touch-icon for iPhone. index.html links them and sets the theme colour for light and dark mode. Chrome reports it installable with no errors. If the logo changes, run `node tools/make-icons.mjs`.
- Works offline (Dec 2, 2026; owner chose read everything plus shopping ticks). public/sw.js (production only, registered in main.tsx) keeps the app's own files: pages network-first with the saved index.html as fallback, /assets/ cache-first, icons and Google Fonts stale-while-revalidate; it never touches Supabase. Files loaded before it was running are sent to it by main.tsx ('save-files'). Matching ignores Vary. Bump VERSION in sw.js to drop old caches. lib/offlineCache.ts saves the query cache to localStorage (Maps and Sets tagged), restored by AuthProvider only for the same person, at most 7 days old, and forgotten when someone else signs in or signs out; bump SCHEMA there when cached data changes shape. gcTime is a day so pages keep data to show. Offline, the OfflineBar under the header says so; shopping ticks still work (features/shopping/offlineShopping.ts: shown at once, queued in localStorage with the tap time, sent when the signal returns, one entry per item). Every other change shows "You're offline..." from getErrorMessage. Tested on the production build with the browser set offline: reload, other pages, a queued tick, and sending it on reconnect.

## Edge functions, deployment and secrets

- Functions: google-calendar-connect, google-calendar-callback (deployed with --no-verify-jwt), google-calendar-pull, google-calendar-push, import-recipe.
- Deploy with npx supabase functions deploy \<name>. Redeploy all Google functions after any change to shared code.
- Secrets, set with npx supabase secrets set: GOOGLE\_CLIENT\_ID, GOOGLE\_CLIENT\_SECRET, STATE\_SECRET, APP\_URL. Never paste their values into chat or into files in the repo.

## Database migration order and core schema

All 22 migrations were confirmed applied to the hosted project on Dec 1, 2026 (every table, column, index, policy, RLS flag and function body matched the latest file; seeded and backfilled data checked). All files live in supabase/.

1. household\_phase1
2. calendar\_sync\_phase2
3. calendar\_push\_phase2b
4. calendar\_pull\_phase2c (superseded)
5. calendar\_host\_phase2d
6. messaging\_phase3 (applied, confirmed Dec 1, 2026)
7. invites\_phase4 (superseded)
8. roles\_members\_phase4b
9. remove\_member\_phase4c
10. host\_remove\_phase4d
11. shopping\_kitchen\_phase5
12. shopping\_pantry\_check\_phase5c
13. recipe\_import\_phase5b
14. recipe\_course\_phase5d
15. recipe\_course\_list\_phase5e
16. update\_recipe\_phase5f
17. chores\_phase6
18. schedule\_builder\_fix\_phase6b
19. pets\_phase7
20. cat\_medication\_phase7b
21. extra\_feeding\_time\_phase7c
22. push\_chores\_phase8
23. calendar\_all\_day\_phase9 (adds events.all\_day; redeploy google-calendar-pull after)
24. calendar\_auto\_push\_phase10 (drops event\_shares and household\_members\_calendar\_status; applied Dec 1, 2026)
25. lists\_phase11 (adds clear\_checked\_list\_items; lists and list\_items themselves are from phase 1)
26. messaging\_unread\_phase12 (conversation\_reads table, my\_unread\_counts(), mark\_conversation\_read() now covers household channels)
27. messaging\_edit\_phase13 (messages.edited\_at and edit\_message(); must run before the app that selects edited\_at is deployed)
28. pet\_chore\_link\_phase14 (one\_off\_chores.pet\_routine\_id, pet\_logs.one\_off\_chore\_id, push\_one\_off\_chore gains routine\_input, three sync triggers)
29. lists\_private\_phase15 (can\_see\_list(); private lists are visible only to their creator, not to Household settings; all list policies and clear\_checked\_list\_items use it)
30. messaging\_attachments\_phase16 (private message-attachments bucket with limits, storage policies, message\_attachments table, send\_message(), messages.body may be empty, edit\_message() allows clearing text when files exist; must run before the app that reads message\_attachments)
31. realtime\_pets\_phase17 (adds pet\_logs, one\_off\_chores, pet\_routines and pets to the supabase\_realtime publication)
32. messaging\_notify\_phase18 (notifications.conversation\_id and message\_count, messages\_notify trigger, mark\_conversation\_read clears the notification, notifications published to Realtime; must run before the app that selects conversation\_id)
33. recipes\_book\_phase19 (recipe description, cuisine, diets, prep/cook minutes, photo\_path, based\_on\_id; can\_edit\_recipe(); save\_recipe and update\_recipe gain the details; private recipe-photos bucket and set\_recipe\_photo(); recipe\_comments with add/edit/delete functions, notify trigger, mark\_recipe\_read(), Realtime; must run before the app that reads the new columns)
34. recipes\_made\_phase20 (recipe\_made\_photos table, made/ upload policy, add\_made\_photo and delete\_made\_photo, set\_recipe\_photo keeps files a household photo still uses, Realtime; must run before the app that reads recipe\_made\_photos)
35. pantry\_units\_phase21 (ingredient\_key(), ingredient\_unit(), parse\_ingredient\_amount(); add\_recipe\_to\_shopping compares amounts and returns partly\_stocked; applied Dec 1, 2026; works with the app before or after)
36. shopping\_prices\_phase22 (shopping\_items.price\_is\_estimate, coupon\_cents, coupon\_expires\_on and checks; shopping\_prices history with select-only policy; estimate\_shopping\_price(); before-insert estimate trigger and after-update remember-price trigger; applied Dec 1, 2026; must run before the app that reads the new columns)
37. pantry\_cooking\_phase23 (pantry\_cooks and pantry\_usage with select-only policies; plan\_recipe\_cooking(), cook\_recipe(), undo\_cooking(); applied Dec 2, 2026; must run before the app that reads pantry\_cooks)
38. pantry\_stock\_phase24 (recipe\_pantry\_stock(), read-only; applied Dec 2, 2026; must run before the app that calls it)
39. pantry\_restock\_phase25 (shopping\_items.restocked\_at; plan\_restock() and restock\_from\_shopping(); applied Dec 2, 2026; must run before the app that reads restocked\_at)
40. shopping\_spending\_phase26 (shopping\_prices.shopping\_item\_id and coupon\_cents; the remember-price trigger records them and deletes an item's prices when it is unchecked; applied Dec 2, 2026; must run before the app that reads the new columns)
41. realtime\_shopping\_phase27 (adds shopping\_items and stores to the supabase\_realtime publication; applied Dec 2, 2026; works with the app before or after)
42. budget\_phase28 (budget\_settings, budget\_bills, budget\_bill\_shares, budget\_charges, budget\_charge\_shares, budget\_settlements, budget\_grocery\_shares, all select-only; budget\_can\_manage/can\_see\_person/is\_member helpers; save/delete\_budget\_bill, set\_bill\_share, prepare\_budget\_month, set\_charge\_share, record/delete\_budget\_settlement, set\_budget\_settings, set\_grocery\_shares, budget\_balances; refresh\_budget\_groceries is internal, not callable by the app; applied Dec 2, 2026; must run before the app that reads the budget tables)
43. budget_reminders_phase29 (enables pg_cron and schedules 'budget-reminders' at 0 13 * * *; budget_settings.reminder_days and time_zone; budget_reminders table; set_budget_settings gains reminder_days_input and time_zone_input; prepare_budget_month split into a checked wrapper and prepare_budget_month_internal; send_budget_reminders and the internal function aren't callable by the app; applied Dec 2, 2026; must run before the app that sends the new settings)
44. pantry_barcodes_phase30 (pantry_items.barcode, brand, store_id, image_url; pantry_barcodes memory table, select-only; stock_pantry_from_scan(); applied Dec 2, 2026; must run before the app that reads the new pantry columns)
45. receipts_phase31 (receipts and receipt_items, select-only; shopping_prices.receipt_id and replaced_by_receipt; save_receipt() and delete_receipt(); refresh_budget_groceries now skips replaced list prices; applied Dec 2, 2026; must run before the app that saves receipts)

Core tables from household\_phase1: households, people, units, memberships, events, lists, list\_items, chores. Core helpers, all security definer: current\_person\_id(), is\_active\_member(), is\_active\_admin(), is\_in\_unit(), can\_see\_scoped(), shares\_household\_with(), and the create\_household(household\_name) RPC.

## Known issues and open items

- [x] Confirm messaging\_phase3.sql was applied and that the Realtime publication includes the messages table. (Confirmed Dec 1, 2026 against the hosted project.)
- [x] Decide whether to keep the per-event "Share to Google" menu. Decided Dec 1, 2026: replaced with automatic push. Household-scope Veldrune events go to the household's Google calendar when created (google-calendar-push 'sync'), deletions follow ('remove'), and google-calendar-pull sends any household event in its window that has no sync link yet. Unit and person events are never pushed. Deleting in Google now deletes in Veldrune too (Dec 2, 2026, google-calendar-pull v7): the pull checks Google's deleted entries first and uses sync\_links to find the Veldrune event, for events imported from Google and household events pushed there. It only acts on events Google reports as deleted, never on ones merely missing from the window, so reconnecting a different Google account can't wipe the calendar. Edits made in Google to a pushed event still don't come back to Veldrune.
- [x] Fix all-day Google events landing on the previous day (Central time). Fixed Dec 1, 2026: events.all\_day flag (calendar\_all\_day\_phase9), pull v5 sets it, the app reads all-day events by date and spreads multi-day ones across each day. google-calendar-push was also restored (the repo copy was missing its first 173 lines) and deployed as v2 with permission-based checks.
- [x] Build the Lists card on the overview. Built Dec 1, 2026: Lists tab and page, plus a tile in the overview's second row. Private lists added Dec 1, 2026: "Just me" when creating, and the creator can switch a list between private and shared. Private lists are seen only by their creator. Unlike private events, Household settings does not reveal them (can\_see\_list, not can\_see\_scoped).
- [x] Confirm or build the pet "push as chore" one-tap action. It did not exist; built Dec 1, 2026. On the Pets Today board, people with Everyone's items get "Push as chore" on any task not yet done; it uses push\_one\_off\_chore (no new migration), titles the chore "Pet: Task", carries the task detail as notes, and shows "Pushed to X" so it isn't pushed twice. Linked Dec 1, 2026 (pet\_chore\_link\_phase14): finishing the chore logs the pet task ("Done as a chore") and logging the task finishes the chore; undoing either reopens the other. Triggers on one\_off\_chores and pet\_logs do this, so it holds from any page. The Pets board and Pets tile update live (realtime\_pets\_phase17): usePets subscribes to those tables plus pet\_routines and pets, and reloads once per burst of changes.
- [x] Messaging gaps. Message notifications done Dec 1, 2026 (owner chose to add them): a trigger notifies everyone else who can read the conversation, with one unread notification per person per conversation that later messages update ("3 new messages in ..."). Opening the conversation marks it read, clicking it opens the conversation, and the bell updates live. Attachments done Dec 1, 2026: up to 4 files per message, 10 MB each (images, PDF, text, Word, Excel), in the private message-attachments bucket at conversation\_id/random/name. Messages are sent through send\_message() so files and text arrive together; large JPEG/WebP photos are shrunk to 2048px in the browser before upload; links are signed and expire after an hour; deleting a message deletes its files first. Editing done Dec 1, 2026: senders edit their own messages through edit\_message() (no update policy on messages), "(edited)" shows on the bubble, and open threads pick up edits and deletions live. Unread counts done Dec 1, 2026: badge on the header Messages link (live via Realtime) and per conversation in the inbox; opening a conversation marks it read.
- [ ] Google app verification would end the weekly reconnect. On hold (owner decision, Dec 1, 2026): the app stays in Testing and no money is being spent yet. Notes for later: the weekly expiry comes from Testing status itself; switching to In production is free and ends it, with an "unverified app" warning and a 100-user cap. Full verification needs an owned domain verified in Search Console, a public home page and privacy policy on that domain, and the Google redirect URI moved off supabase.co (a Vercel rewrite to the callback function avoids a paid Supabase custom domain). The only sensitive scope is calendar.events.
- [x] Coupons and price estimates. Built Dec 1, 2026 (shopping\_prices\_phase22): each shopping item has a price (the button beside it opens a Radix Popover editor) and a coupon (what it saves, a note, good-until date). Prices someone entered are remembered in shopping\_prices when the item is checked off (or its price changes after), so clearing checked items keeps them. New items without a price, including ones added from recipes, get an estimate from that history by trigger: the latest price for the same item (singular/plural match), same store first, scaled by quantity when units compare; estimates show as "≈ $3.49" until someone saves a price. The list shows a To buy total and per-store totals for unchecked items, minus coupons still good; expired coupons are struck through and not counted. The overview Shopping tile shows the total. No price APIs; nothing leaves the database. Prices are US dollars.
- [x] Unit-aware pantry matching. Built Dec 1, 2026 (pantry_units_phase21): "Add to shopping list" on a recipe reads each amount ("1½ cups", "1/2 lb", "2-3 cloves" takes 3), converts within volume, weight and counts, and matches names singular to plural. Enough in the pantry is skipped; some but not enough adds only the shortfall in the recipe's unit ("From X (the rest is in the pantry)"); amounts that can't be compared (no number, or "2 cups" against "1 bag") fall back to the old rule, where any left counts as stocked. The pantry form suggests units that compare.
- [x] Pantry synced to recipes. Built Dec 2, 2026 (pantry\_cooking\_phase23): "We made this" on a recipe opens a dialog (half, as written, double, triple) previewing what comes out of the pantry, then cook\_recipe() lowers the quantities, converting units as above, soonest-expiring item first, never below zero. Ingredients with no amount, units that don't convert, or not in the pantry are listed as not changed. Each cook is logged (pantry\_cooks, pantry\_usage); the Pantry page shows Recently made (30 days) with Undo for the cook or a manager, and each item shows the latest recipe that used it. Afterwards, any item it took from that is now at or under its Low at level, or used up, is listed under Running low now on the recipe page, with one button to add them to the shopping list (skipping any already waiting on it; uses the store picked for Add missing items).
- [x] Spending history. Built Dec 2, 2026 (shopping\_spending\_phase26): Shopping has List and Spending tabs (?tab=spending). Spending shows this month after coupons against last month, a month-by-month table with bars (6 months), this month by store, and trips (one store on one day) that expand to their items. It counts prices someone entered, once per item (the latest if changed after checking off); unchecking removes it; estimates and unpriced items don't count.
- [x] Restock from a trip. Built Dec 2, 2026 (pantry\_restock\_phase25): once items are checked off, Put away (N) on the shopping list opens a dialog suggesting where each goes: added to the matching pantry item (converted into its unit; when units don't compare the person enters the amount) or a new item with amount, unit and pantry, fridge or freezer. Unticked items are left out. Either way the item gets restocked\_at and isn't offered again.
- [x] Pantry stock on the recipe page. Built Dec 2, 2026 (pantry\_stock\_phase24): each ingredient shows In the pantry, Only X in the pantry, Out, or Not in the pantry, with a summary beside Ingredients ("1 of 4 in the pantry · 1 short · 2 to buy"). recipe\_pantry\_stock() uses the same rules as add\_recipe\_to\_shopping, so the tags match what Add missing items does. The query key starts with ['pantry', id], so making a recipe or undoing it refreshes the tags.
- [x] npm run lint problems. Fixed Dec 1, 2026: lint passes with zero problems. Load-on-mount hooks and components moved to useAsyncData; dead code removed (src/features/invites, superseded by phase 4b, and kitchen/RecipesTab.tsx, replaced by the recipe book). Keep TypeScript on 6.0 until typescript-eslint supports 7 (the 7.0 bump broke the Vercel install).
- [x] The chores\_update policy lets any member edit any field. Resolved (checked Dec 1, 2026): that policy belonged to the phase 1 chores table, which chores\_phase6 dropped. The current chore tables (chore\_definitions, chore\_schedules, chore\_assignments, one\_off\_chores, chore\_library) have select policies only, so every write goes through security definer functions. Each checks manage\_content, except set\_chore\_done and set\_one\_off\_done, which allow the assignee or a manager. Keep it that way: add new chore writes as functions, not as update policies.

## Working agreements

- Changes come as full files or full pages, so they can be replaced cleanly in WebStorm.
- SQL goes in supabase/ and is run from the file. Run the check queries after each migration.
- Superseded files are marked, and any function that must be redeployed is called out.
- The confirmed Chores and Pets layouts stay unless the user asks for a change.

## Next steps

1. ~~Confirm messaging\_phase3 and the Realtime publication.~~ Done.
2. ~~Fix the all-day event timezone issue.~~ Done.
3. ~~Decide on the Share to Google menu.~~ Done: automatic push.
4. ~~Build the Lists card.~~ Done.
5. ~~Add the pet "push as chore" action.~~ Done.
6. Messaging improvements.
7. Google app verification: on hold, staying in Testing (see open items).

## Starting the new session

- Share the repository or the files that changed.
- Say what was in progress and which migrations were applied.
- Run the check queries before building on the database.
- Do not paste secrets or .env.local into the chat.
