# Fitness and nutrition on the Health page — plan for approval

Dec 8, 2026. Nothing here is built yet. This is the plan to approve before part 1.

## What I read first

- `src/features/health/HealthPage.tsx` — Health is one tab with `?tab=` sections: **Meds** (default), **Journal** (the symptom / appointment journal, `healthJournal`), **Emergency**. Old `/meds` and `/emergency` redirect here.
- `src/features/health/rules.ts` — already holds 28 diets, 17 allergies, 29 conditions and the ingredient tagger (`tagsFor`, `flagsFor`, `fitFor`). Keys must keep matching the database checks.
- `src/features/health/healthApi.ts`, `DietHealthPanel.tsx` — `person_diets` (diets, allergies, avoid, **readable by the household**) and `person_health` (conditions, private unless shared), written through `set_person_diet()` / `set_person_health()`.
- `src/features/members/permissions.ts`, `useAccess.ts` — five permission keys. `manage_household` is the Host. `is_active_admin(hid)` in the database is `has_permission(hid, 'manage_household')`, i.e. exactly the Host, and can be reused for goal sharing.
- `src/features/account/AppearanceSettings.tsx`, `appearanceApi.ts`, `lib/theme.ts` — appearance is per person (`person_appearance`), applied as CSS variables by `ThemeProvider`. **Nothing new is needed**: the Health page just uses tokens, so light/dark and all 12 palettes and 3 contrast levels work by construction.
- `src/features/nutrition/*` — an existing built-in food table (230 foods, per 100 g + household gram weights), `nutritionMath.ts` shared with `nutrition-lookup`, `%DV` maths, and `nutrition_matches` (**household-scoped**).
- `src/features/trends/charts.tsx` — `StackedColumns` and `BarList`, hand-built SVG, `--chart-1/2/3`, readout, "Show as table". Recharts is the admin dashboard's own library in the lazy `/admin` chunk and is not used elsewhere.
- `supabase/functions/nutrition-lookup/index.ts` — already reads the `USDA_API_KEY` secret (falls back to `DEMO_KEY`), already limits and already saves matches. `_shared/rateLimit.ts` `takeRateLimit(admin, personId, action, limit, windowSeconds)`.
- `src/lib/dates.ts` — every day comes from here (`localDay`, `dayFromIso`, …), never `toISOString()`.
- `src/components/ui/` — `Page` (eyebrow, title, purpose, actions, frame), `Row`/`RowList`, `Ledger`, `Stat`/`StatStrip`, `Tabs`, `Card`, `Alert`, `NoticeBar`, `useConfirm`, DialogCloseButton.
- `src/lib/offlineCache.ts` — saved queries are written to IndexedDB. **Health queries must be excluded** (see §7).

---

## 1. API check (Step 1)

### 1a. GymFit — reachable, but not what the brief assumes

Docs: <https://api.gymfit-api.com/docs> · Terms: <https://www.gymfit-api.com/terms> (updated Oct 21, 2026).

Base `https://api.gymfit-api.com`, auth header **`X-API-Key`** (never a query param).

| Endpoint | What it returns |
| --- | --- |
| `GET /v2/exercises/search` | `{ total, count, results: [{ id, slug, name, equipment?, difficulty?, primaryGroups[] }] }`. Filters: `query`, `bodyPart` (Legs, Back, Chest, Shoulders, Arms, Core, Neck), `type` (Compound/Isolation), `difficulty`, `muscleGroup`, `purpose` (Strength, Calisthenics, Cardio, Mobility, …), `muscle` + `muscleRole`, `family`, `tier`, `limit` (default 20), `offset` |
| `GET /v2/exercises/{idOrSlug}` | `{ id, slug, name, difficulty, instructions: [{ order, description }], targetMuscles: [{ id, name, commonName, group }], secondaryMuscles[], tips[] }` |
| `GET /v2/exercises/{id}/alternatives` | alternative exercises (swaps for equipment or injury) |
| `GET /v2/exercises/{id}/heatmap` | an SVG body map; colours settable (`target`, `secondary`, `base`, `body`, `outline`, `view`) |
| `GET /v2/exercises/suggest` | type-ahead suggestions; counts in the rate limit but **not** the monthly quota |
| `GET /v2/muscle-groups`, `/v2/equipment`, `/v2/families` | reference lists; the docs say the answer is the same every time, **"keep it"** |
| `GET /v2/calculator/{bmr\|tdee\|bmi\|ibw}` | `{ result }`; BMR needs height cm, age, weight kg, gender; TDEE adds `activityLevel` = sedentary / lightlyActive / active / veryActive |
| `GET /v2/usage` | current quota use, free of charge |

**There is no workout, routine or program endpoint.** GymFit is an exercise catalog plus calculators: it has no notion of sets, reps, rest, days per week or a goal. So the brief's "suggest workout routines that match each user's goals … using the data GymFit returns" cannot be a passthrough. What GymFit supplies is the exercise vocabulary (name, muscles, difficulty, equipment, instructions, alternatives, heatmap); **the routine itself (split, sets, reps, rest) has to be Veldrune's own rulebook**, kept pure and tested in `_shared/workoutPlan.ts`.

**Rate limits and quota**

| Plan | Price/month | Requests/month | Requests/minute | Beyond quota |
| --- | --- | --- | --- | --- |
| Free | $0 | 1,000 | 30 | refused |
| Starter | $9 | 20,000 | 60 | $0.002 each |
| Pro | $29 | 100,000 | 300 | $0.001 each |

Only successful requests count. `429` carries `Retry-After`; responses carry `RateLimit-*` and `X-Quota-*` headers and an `X-Request-Id`.

**Terms that constrain the design** (this is the important part):

1. **Caching: 1 hour maximum.** "You may keep API responses in a technical cache for up to 1 hour … A cache serves one app: it must not become a copy of the catalog." Any other durable copy needs the $399 data pack. → The brief's *"refresh when the cache is older than a set number of days"* is **not permitted**. I propose 60 minutes server-side instead (their maximum), plus something better: the plan we build is *our* content and is stored as the person's own routine, so a saved routine never calls GymFit again.
2. **What we may store in user content: exercise `id` and `name` only.** → `workout_routine_items` and `workout_sets` store `exercise_id`, `exercise_slug`, `exercise_name` and our own sets/reps/rest. Never `instructions`, `tips`, muscles or the heatmap SVG.
3. **No bulk extraction, no export/feed, no ML training, no redistribution.** → no "download all exercises", no CSV export of the catalog, no sending exercise text to an AI.
4. **Free plan is for prototypes, tests and personal projects; a product that earns money needs a paid plan.** This sits exactly on the owner's own rule (paid services stay off until the app makes its own money, Dec 2, 2026), so the free plan is defensible now, but it is a **launch blocker**: the day Veldrune charges, GymFit must be on Starter.
5. **Free-plan credit is required** when the plan is used in an app other people can see: "Exercise data by GymFit (gymfit-api.com)", with a link, on a page users can reach (Credits/Privacy or the Workouts section footer). Paid plans need none.
6. **Health disclaimer is ours**: "If you show it to your own users, you are responsible for giving them the appropriate warnings." That matches the first-use notice in the brief.

**Quota maths, plainly.** One routine suggestion costs ~4–6 searches (one per muscle group) and 0 detail calls (details are fetched lazily, only when someone opens an exercise). At 1,000/month that is roughly **150 suggestions a month for the whole app**, not per household. So: one suggestion per person per day, a 1-hour cache in front of it, and a saved routine that costs nothing afterwards. I will put the plan's suggestion button behind that limit and show the reason when it is hit ("GymFit's free tier resets on the 1st; your saved routines still work").

### 1b. USDA FoodData Central — confirmed, and more permissive than assumed

Docs: <https://fdc.nal.usda.gov/api-guide/> · Spec: <https://fdc.nal.usda.gov/api-spec/fdc_api.html>.
Base `https://api.nal.usda.gov/fdc/v1`, key as **`api_key` query parameter** (not a header), from api.data.gov.

| Endpoint | Use |
| --- | --- |
| `POST /foods/search` `{ query, dataType: [...], pageSize (≤200), pageNumber, sortBy, sortOrder, brandOwner }` | journal food search → `{ totalHits, currentPage, foods: [{ fdcId, description, dataType, brandOwner, servingSize, servingSizeUnit, foodNutrients: [{ nutrientId, nutrientNumber, nutrientName, unitName, value }] }] }` |
| `GET /food/{fdcId}?format=full&nutrients=203,204,…` | one food with `foodPortions: [{ amount, gramWeight, modifier, measureUnit }]` (cup, piece, slice weights) |
| `POST /foods` `{ fdcIds: [] }` | batch lookup; not needed for this feature |

Nutrient numbers to snapshot: **208** kcal, **203** protein g, **204** fat g, **205** carbohydrate g, **291** fiber g, **269** sugars g, **606** saturated fat g, **601** cholesterol mg, **307** sodium mg, **306** potassium mg, **301** calcium mg, **303** iron mg, **401** vitamin C mg, **320** vitamin A (RAE) µg, **328** vitamin D µg.

**Limits:** 1,000 requests/hour **per IP**; `DEMO_KEY` is 30/hour and 50/day; over the limit the key is blocked for an hour (`429`). Note the sharp edge: calls leave from Supabase's Edge Function egress, so **all Veldrune households share one per-IP budget**, not one each. Hence a server-side cache and a per-person limit (`takeRateLimit`) — the brief's "cache briefly" is not just politeness, it is what keeps the journal working.

**Licensing — better than the brief assumed.** FDC data are **public domain, published CC0 1.0**. "No permission is needed for their use", storage and display included; USDA *requests* attribution and gives the citation:

> U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, 2019. fdc.nal.usda.gov.

So nutrition **snapshots stored per log entry are fine**, which is exactly what the brief wants. I will put that citation in the Food section footer and on the Privacy page.

### 1c. Keys

- `GYMFIT_API_KEY` — new Supabase secret; only `health-workouts` reads it.
- `USDA_API_KEY` — **already a secret** (used by `nutrition-lookup`); `health-food` reads the same one. Nothing to add.
- Set with `npx supabase secrets set GYMFIT_API_KEY=…` (never in a file, never in chat, never logged). Neither function echoes the key or headers into an error message; `_shared/serve.ts` only records name/message/stack.

### 1d. GymFit on Starter: what it costs at our size

The live project on Dec 8, 2026 holds **2 households, 6 people, 3 memberships, 1 saved appearance** (`supabase inspect db table-stats --remote`), so the numbers below are for six people, not a hypothetical.

A suggested week costs **7 searches** (legs, chest, back, shoulders, arms, core pools, plus a cardio or mobility pool), or 6 for a strength goal. Exercise details are lazy and cached for an hour, and `/v2/exercises/suggest` (type-ahead) counts against the rate limit but **not** the monthly quota (their docs say so explicitly), so the picker's search box is free.

| Usage | Requests per person a month | Six people a month |
| --- | --- | --- |
| Light: one suggested week a week, two exercises opened | 4×7 + 2 = 30 | 180 |
| Expected: a suggested week a week, ten exercises opened | 4×7 + 10 = 38 | **228** |
| Heavy: a suggested week every day, ten exercises opened | 30×7 + 10 = 220 | 1,320 |

**What that means:**
- **Today: the Free plan is enough.** Our expected load is 228 of 1,000 a month, and the one-suggestion-a-day cap keeps six people at 1,320 in the worst case, which is the only way this plan is outgrown. The app shows GymFit's busy message and saved routines keep working if it happens.
- **Starter is $9 a month flat at this size, not per person.** It includes 20,000 requests, which is **88× our expected load** (roughly 525 people at the expected rate, or 90 at the heavy rate); extra requests are $0.002 each, so 1,000 extra is $2. The per-minute limit rises to 60, against our own 90-an-hour-per-person cap, so their limit is never the constraint.
- **It becomes required, not optional, the day Veldrune earns money:** their terms say the free plan is for prototypes, tests and personal projects, and a product that earns money needs a paid plan. That is the same line as the owner's own rule (paid services stay off until the app makes money), so free now, `$9` at launch.
- The function can read `GET /v2/usage` (free, not counted) whenever we want the live figure instead of this model.

---

## 2. Decisions this forces (and what I propose)

| # | The brief says | The API/terms say | My proposal |
| --- | --- | --- | --- |
| D1 | Suggest routines from GymFit | GymFit has no routines | Veldrune composes the plan (`_shared/workoutPlan.ts`, pure, tested) from GymFit exercises; the screen says "Built by Veldrune from GymFit's exercise library" |
| D2 | Cache GymFit per user/goal for N days | 1 hour maximum | 60-minute server cache + the saved routine is ours and permanent (ids and names only) |
| D3 | `dietary preferences` as a new table | `person_diets` already holds diets, allergies and foods to avoid, and the household relies on it for cooking | **Reuse `person_diets` + `rules.ts`.** No second copy. Food search and suggestions filter through `tagsFor()` |
| D4 | Food log nutrition values | USDA is CC0 | Snapshot per entry, as asked |
| D5 | Health records visible only to their person | Existing Veldrune pattern lets chosen caregivers see meds and the health journal | Fitness/nutrition is **stricter**: the person only. No caregiver, no manager, no Host — not even for someone without a login (they have no sign-in, so they get no fitness data) |
| D6 | Admin dashboard gets counts only | — | One `admin_health_counts()` RPC returning seven integers. No names, no values, no per-person rows |
| D7 | "Journal" as a Health section | `?tab=journal` already means the symptom/appointment journal, with bookmarks and notifications pointing at it | Keep `journal` as it is; the food log is **`?tab=food`**, labelled **Food**. Tabs: Today · Food · Workouts · Goals · Trends · Meds · Journal · Emergency |

---

## 3. Safety rule — self-report only (owner's decision, Dec 8, 2026)

**No pattern detection.** Veldrune never reads a log, a note or a meal label to guess how someone is doing. There is no threshold, no day count, no phrase list, and no automatic hiding: a false positive would be a painful thing to do to someone, and quietly reading their notes to infer an illness is worse than the feature is worth.

**Structural rules, for everyone, always**
- Targets are **absolute daily figures** the person sets or accepts (e.g. 2,000 kcal, 120 g protein). The app never computes a calorie deficit, never shows a "you'll reach X by date" projection, and never suggests a weight-loss rate. Household goals carry the target weight and date **the member typed**, nothing derived.
- No weight goal is required to use anything, and every target can be turned off individually.

**The one mechanism: a private switch**
- *"I'd rather not see calorie or weight targets"*, in Goals and on first run (skippable, one line, no questionnaire). Stored as `health_settings.targets_hidden` — **a single boolean, and the only thing the database ever knows**. No reason, no symptom, no history.
- When it is on: everywhere a target would appear (Today's stat strip, the Food day totals' "of X", the Trends target line) shows a short notice and the support links instead. Logging, history, charts without a target and every other feature keep working unchanged.
- Turning it off is one tap, in the same place. Nothing notifies anyone, nothing reaches the household totals, and nobody else can see the switch's state — not a Host, not a caregiver, not a manager.

**Support resources** (US, matching the app's USDA and miles footing): the National Alliance for Eating Disorders helpline, and **988** for a crisis, with one line saying Veldrune can't help with this and a clinician can. The same link sits permanently at the foot of the Food and Goals sections, so it is findable without the switch.

**Where the notice appears:** Today, Goals, Food's day totals, and Trends' target line. Nowhere else.

---

## 4. Screens

One route, `/h/:id/health`, sections in `?tab=`. Nothing new in the household nav.

`Page` header: eyebrow **Health**, title **Health**, purpose *"What you ate and what you moved, kept to yourself."*, `actions` = **Log food** (primary) and **Log workout** (secondary) — two taps to a filled form from anywhere in Health. Tab bar under it, then the section.

| Section | `?tab=` | What it holds |
| --- | --- | --- |
| **Today** | `today` (default) | `StatStrip`: calories, protein, carbs, fat against today's targets (or the hidden-targets notice). Meals logged today, grouped by meal, each row "Oatmeal · 1 cup · 320 kcal" with Add and Edit. Today's workout: the next routine, Start / Mark done. Two suggestions with one-line reasons. First-use notice card on the first visit. Empty state: *"Nothing logged yet today. Log your first meal."* |
| **Food** | `food` | Day picker (`?day=`), the day's meals as groups with subtotals, day totals in a `Ledger` (energy, macros, fiber, sodium + 6 micronutrients), and a Week view toggle (`?week=`) showing 7 day cards with kcal and macro bars. Search, favourites, customs and recipes all open from one **Add food** dialog. Empty state: *"Search 400,000 foods or add your own."* |
| **Workouts** | `workouts` | Suggested routine card (goal, experience, equipment, minutes, days; reason lines such as *"Strength goal, so 3 sets of 6–10 with 90 s rest"*), saved routines, and sessions with a progress chart (weekly volume, sessions per week). Routine detail expands in place: exercise name, sets × reps or duration, rest; **Form and muscles** fetches GymFit details and the heatmap on demand. Empty state: *"Tell us your goal, and we'll build a week."* |
| **Goals** | `goals` | Your goals (kind, target, date, progress), the household goal with **Join**, targets (kcal/macros, suggested or manual), measurements (weight, waist) with a small trend, and **Privacy: Share my goals with the household** (off by default). Empty state: *"Set one goal to start; a target weight is optional."* |
| **Trends** | `trends` | Range picker `?range=7\|30\|90`. Calories per day and macros per day (`StackedColumns` with a `format` prop), protein vs target, sessions and volume per week, weight over time. Each chart keeps the readout and "Show as table". |
| **Meds / Journal / Emergency** | unchanged | Untouched. `/meds`, `/emergency`, and `?tab=journal` keep working exactly as today. |

URL state follows the repo rule: `?tab`, `?day`, `?week`, `?range`, `?goal`, `?routine`, `?meal`. Refresh keeps the view; `ShareDialog` is not involved.

**Look and feel:** `Page`/`Row`/`Ledger`/`Stat` primitives, engraved-caps eyebrow, Lora section heads, tabular numerals right-aligned in tables, 1px rules and no shadows, gold hairline only where the app already uses it. Every target ≥44 px (`--tap-min`), fields 16 px on touch, labels on every control, visible focus, `role="status"` announces a saved entry, long lists (journal rows, routines) use `revealRow`, and motion is limited to `disclosureVariants` for expanding a routine and the existing page transition. Tables become cards under 600 px.

---

## 5. Data model (all new tables carry RLS; nothing is household-readable)

**Part 1 — foundation**

| Table | Columns (essential) | Policy |
| --- | --- | --- |
| `health_settings` | `person_id` PK → people, `unit_system` (imperial/metric), `share_goals` bool default **false**, `targets_hidden` bool default **false** (the whole safety mechanism, §3), `disclaimer_ack_at`, `target_calories/protein_g/carbs_g/fat_g/fiber_g/sodium_mg/water_ml`, `targets_source` (manual/suggested), `updated_at` | all four verbs: `person_id = current_person_id()`. No household read |
| `health_measurements` | `id`, `person_id`, `day`, `weight_kg`, `waist_cm`, `body_fat_pct`, `resting_hr`, `notes` | owner only |
| `food_search_cache` | `cache_key` PK, `body` jsonb, `fetched_at`; **service role only**, 1-hour TTL for a search and 24 hours for a food (USDA is CC0), hourly `pg_cron` purge |
| `gymfit_cache` | `cache_key` PK, `body` jsonb, `fetched_at`; service role only, 60-minute TTL (their limit), hourly purge |

Note: the database never records *which* symptom was noticed — only that targets are hidden.

**Part 2 — nutrition journal**

| Table | Notes |
| --- | --- |
| `food_log_entries` | `person_id`, `day`, `meal` (breakfast/lunch/dinner/snack/other), `meal_label`, `source` (usda/custom/recipe/manual), `fdc_id`, `custom_food_id`, `custom_recipe_id`, `description`, `brand`, `amount`, `unit`, `grams`, and the **15 snapshot columns**; index `(person_id, day)` |
| `custom_foods` | `person_id`, `name`, `brand`, `serving_amount/unit`, `grams_per_serving`, per-serving snapshot columns, `barcode`; unique per person on lower(name)+brand |
| `custom_recipes` | `person_id`, `name`, `servings`, `notes` |
| `custom_recipe_ingredients` | `recipe_id`, `position`, `name`, `amount`, `unit`, `grams`, `fdc_id`, `custom_food_id`, `per_100g` jsonb (snapshot) |
| `food_favorites` | `person_id`, `name`, `source`, `fdc_id`, `custom_food_id`, `default_amount/unit` |

**Part 3 — goals and workouts**

| Table | Notes |
| --- | --- |
| `health_goals` | `person_id`, `household_id`, `kind` (lose_weight/build_strength/improve_endurance/stay_active/custom), `title`, `target_value/unit`, `target_date`, `start_day`, `notes`, `status`. Select: owner, **or** Host **and** that person's `share_goals` is true |
| `household_health_goals` | `household_id`, `title`, `kind`, `description`, `target`, `created_by`, `archived_at`. Members read, Host writes |
| `health_goal_optins` | `(goal_id, person_id)` PK; own row only |
| `workout_routines` | `person_id`, `name`, `goal_id`, `experience`, `days_per_week`, `minutes`, `equipment[]`, `focus`, `source`, `archived_at` |
| `workout_routine_items` | `routine_id`, `position`, **`exercise_id`, `exercise_slug`, `exercise_name`** (GymFit's permitted subset), `sets`, `reps`, `duration_seconds`, `rest_seconds`, `notes` |
| `workout_sessions` | `person_id`, `routine_id`, `day`, `minutes`, `felt` 1–5, `notes` |
| `workout_sets` | `session_id`, `exercise_id/name`, `position`, `set_number`, `reps`, `weight`, `weight_unit`, `duration_seconds`, `distance_m` |

Helpers (security definer, `revoke from public, anon`, keep `authenticated`): `owns_workout_session(uuid)`, `owns_workout_routine(uuid)`, `owns_custom_recipe(uuid)` — child-table policies call the helper instead of sub-selecting an RLS table, which would recurse.

**Part 5 — sharing, export, counts**

- `household_health_totals(hid)` → `{ people_who_logged_meals, meals_logged, workouts_logged, goals_active, goal_optins }` — **integers only**, Host (`is_active_admin`) only.
- `admin_health_counts()` → the same shape across the platform, last 7 days, `is_platform_admin()` only.
- `export_my_data()` wrapped again (the `_base` pattern used by `plant_weather_profile_phase54`) to add settings, goals, measurements, entries, customs, favourites, routines, sessions, sets.
- `close_my_account()` wrapped to **delete** these rows. This matters: a person row survives a closed account (they become a Former member in other households), so `on delete cascade` will not run — the health data must be deleted explicitly, or a closed account leaves its food log behind.

`security_rules.sql` gains a block: an outsider reads and writes nothing; a Host sees no goal while `share_goals` is false and sees it when true; a Host cannot read a food log, a measurement or a workout even then; a caregiver named in `medication_caregivers` sees nothing here; a member cannot write another person's entry; only the service role writes the two cache tables.

---

## 6. Edge Functions

Both are signed-in only (no `--no-verify-jwt`), both go through `_shared/serve.ts` so an unexpected error is logged as a plain 500, and both derive the person from the JWT (`people where user_id = auth uid`) — never from the request body, which is the FK bug that broke `store-directory` on Dec 7.

**`health-food`** — POST `{ action: 'search' | 'detail', query? , fdcId? }`
- `search`: `POST /foods/search`, `dataType: ['Foundation','SR Legacy','Survey (FNDDS)','Branded']`, `pageSize: 25`, sorted by relevance; returns `fdcId`, `description`, `brandOwner`, `dataType`, `servingSize/Unit`, per-100 g values for the 15 nutrients, and a flag when values are missing.
- `detail`: `GET /food/{fdcId}?format=full&nutrients=…` plus `foodPortions` so the serving picker can offer "1 cup (244 g)", "1 slice (28 g)", "1 piece".
- Cache: `food_search_cache`, 1 hour for search, 24 hours for details (CC0 means we may keep them; a day keeps quota sane).
- Limit: `takeRateLimit(db, personId, 'health-food', 240, 3600)`. 429 from USDA → `"USDA is busy right now. You can still add a food by hand."`
- Writes nothing to user data.

**`health-workouts`** — POST `{ action: 'suggest' | 'search' | 'detail' | 'alternatives' | 'heatmap', … }`
- `suggest` takes goal kind, experience, equipment[], minutes, days and returns `{ plan: { days: [{ name, items: [{ exerciseId, slug, name, sets, reps, durationSeconds, restSeconds, why }] }], reasons[], credit } }`. The split and the sets/reps/rest come from `_shared/workoutPlan.ts`; GymFit supplies candidate exercises per muscle group.
- `detail` → instructions, target/secondary muscles, tips. `heatmap` → the SVG proxied as `image/svg+xml` (never a direct browser call: the key would leak).
- Cache: `gymfit_cache`, **60 minutes**, enforced on read and by cron. Details are cached by id, so opening three exercises is three calls once an hour at most.
- Limit: `takeRateLimit(db, personId, 'health-workouts', 90, 3600)`, and `suggest` additionally once per person per day (checked against `workout_routines.created_at`/a cache key), because of the 1,000/month free budget.
- GymFit down, 429 or out of quota → the app keeps every saved routine usable (names, sets, reps, rest are ours), hides the shadowed details, and shows *"GymFit isn't answering right now. Your saved routines still work."*

Secrets: `GYMFIT_API_KEY` (new), `USDA_API_KEY` (exists). Neither is read anywhere in `src/`.

---

## 7. Privacy plumbing that is easy to miss

- **Offline cache.** `lib/offlineCache.ts` writes every query that settled into IndexedDB for 7 days. Health data must not be there: skip query keys whose first element starts with `health-`, `food-` or `workout-`. The query client still gives in-memory caching, so the page is fast; it just isn't written to disk.
- **Query keys** name their inputs and include the person implicitly (each person only ever reads their own rows): `['health-settings']`, `['food-day', day]`, `['food-week', weekStart]`, `['food-customs']`, `['health-goals']`, `['workouts']`, `['sessions', range]`, `['measurements', range]`. `refresh()` from a dialog updates every consumer.
- **No caregiver path.** Nothing in Meds, the health journal or the emergency card should surface fitness data, and vice versa.
- **Privacy page** gains: USDA FoodData Central (food names and IDs, CC0, citation), GymFit (exercise searches; free-plan credit), what is stored (snapshots, goals, logs), that nothing is shared unless the person turns on *Share my goals*, that the admin dashboard sees counts only, and that closing an account deletes it.
- **Account deletion and download** as in §5.
- **Admin dashboard**: one card, "Health activity — counts only", seven numbers, no drill-down, plus the existing `AdminHiddenNote` line.

---

## 8. Build order, file by file

Each part ends green before the next starts: `npx tsc -b`, `npm run lint`, `npm test`, `npm run build`, and for a part with SQL `npx supabase db push --remote --dry-run --yes` → `--yes` → check queries → regenerate `src/lib/database.types.ts` → `npm run test:security`.

### Part 1 — foundation, keys and the API check

| File | Why |
| --- | --- |
| `supabase/migrations/<ts>_health_foundation_phase78.sql` | `health_settings`, `health_measurements`, the two service caches (they belong with the functions that ship now), policies, grants, and the `-- Checks` block to run after applying |
| `src/lib/database.types.ts` | regenerated after the migration, never hand-edited |
| `supabase/tests/security_rules.sql` | the health-privacy block (§5) |
| `supabase/functions/_shared/fdcFood.ts` + `fdcFood.test.ts` | USDA call and nutrient-number mapping in one place; tests run on fixtures, no key |
| `supabase/functions/_shared/gymfit.ts` + `gymfit.test.ts` | GymFit client: header, 429/Retry-After, quota headers as counts, no key in messages |
| `supabase/functions/_shared/workoutPlan.ts` + `workoutPlan.test.ts` | the routine rulebook: goal × experience × equipment × minutes × days → split, sets, reps, rest, reason lines |
| `supabase/functions/health-food/index.ts` | the USDA function (§6) |
| `supabase/functions/health-workouts/index.ts` | the GymFit function (§6) |
| `src/features/health/healthSettingsApi.ts` | `useHealthSettings`, `saveHealthSettings` and `acknowledgeHealthNotice`, one cached copy; targets and measurements are read by the parts that use them |
| `src/features/health/safety.ts` + `safety.test.ts` | `showTargets(settings)`, the support links and the notice's wording in one pure place (no database import); flipped by the one switch, never by reading a log |
| `src/features/health/HealthNotice.tsx` | the first-use notice, the permanent "Where to find support" link, and the hidden-targets card |
| `src/features/health/HealthPage.tsx` | the `Page` frame, the notice above the existing tabs and the support footer below; the new sections and their tabs arrive with their content, so no tab is ever present and empty |
| `src/styles/health-fitness.css` + `src/styles/index.css` | new stylesheet, tokens only, imported before `responsive.css` |
| `docs/health-fitness-nutrition.md` | this plan, kept as the record |

Part 1 ships only what works: the notice, its permanent footer, and the two functions behind their tests. No placeholder tab, no button that opens nothing — a section appears in the tab bar in the part that gives it something to do.

### Part 2 — the nutrition journal

Built Dec 8, 2026 (migration 124, applied). Shipped as written below, with four changes from the plan, each made rather than adding a shell:

- **One dialog, not three.** Search, the serving step and "add by hand" are steps of `LogFoodDialog`, so nothing nests a dialog inside a dialog. `FoodSearchDialog` and `ServingPicker` became steps of it.
- **Editing an entry** is inline in the row (`EntryDialog` lives in `FoodSection.tsx`), not a page-level dialog.
- **A recipe's ingredients are typed per 100 g**, with a datalist that fills a line from a food of your own. Picking an ingredient out of USDA inside the recipe form would need a second dialog; it is the obvious next step, not a gap in the maths (`recipePerServing` is tested either way).
- **Smoke path added.** `check:smoke` now logs a food: Food → Log food → search "oats" → first result → the serving step (its calories are checked) → Add to breakfast → the dialog closes cleanly. Sample writes aren't kept, so the proof is the path, not the row.

| File | Why |
| --- | --- |
| `supabase/migrations/20261209040000_health_nutrition_journal_phase79.sql` | the five tables (the sixth, `food_search_cache`, came in phase 78), indexes, `owns_custom_recipe()`, RLS and grants |
| `src/features/health/food/foodMath.ts` + `foodMath.test.ts` | portion scaling, per-serving recipe maths, day, meal and week totals, `%DV`, target percentages — pure, 24 tests |
| `src/features/health/food/foodApi.ts` | `useFoodDay`, `useFoodWeek`, `useRecentFoods`, `useCustomFoods`, `useCustomRecipes`, `useFavorites`, `useFoodSearch`, and the writes, all under one `['food']` prefix |
| `src/features/health/food/FoodSection.tsx` | the Food tab: day picker, meal groups, inline entry editing, week toggle, `?day=` and `?view=week` |
| `src/features/health/food/LogFoodDialog.tsx` | search USDA / my foods / favourites / recent, then the serving step or a hand-typed food |
| `src/features/health/food/CustomFoodDialog.tsx` | a food of your own, per serving, blank means "not said" |
| `src/features/health/food/CustomRecipeDialog.tsx` | ingredients × grams → per-serving totals, live, saved for reuse |
| `src/features/health/food/DayTotals.tsx` | the `Ledger` of all 15 values, with a note when a total is a floor |
| `src/features/health/food/WeekView.tsx` | seven days of figures, averaged over the days that had something |
| `src/features/health/food/TargetsDialog.tsx` | targets, and the *Don't show me calorie or weight targets* switch; `HiddenTargetsNote` where they would be |
| `src/features/health/food/TodaySection.tsx` | Today's figures, the meals so far, and Log food / Log lunch / dinner / snack |
| `src/features/health/HealthPage.tsx` | Today and Food tabs, `?tab=food`, and a header Log food two taps from anywhere |
| `src/styles/health-fitness.css` | the journal's styles, tokens only |
| `supabase/tests/security_rules.sql` | 15 checks: a person keeps their journal, nobody else reads it, no signed-out grant, the helper is closed, not on Realtime |
| `tools/sample-data/supabaseStandIn.ts` | a day of food, a custom food, a recipe and a favourite, plus `health-food` answers |
| `tools/sample-data/check.mjs` | *Health* now checks the Today view and *Health food* the Food view |

**Part 2 verification.** tsc clean, lint 0, 839 tests in 62 files, production build clean, `npm run test:security` all rules hold (336 checks), `npm run check:pages -- --only=Health,"Health food"` clean at phone/tablet/desktop in light and dark with no axe problems, `npm run probe -- --only=health-food,health-workouts` → `health-food` 200 with 25 foods, `health-workouts` 502 because `GYMFIT_API_KEY` is still unset.

### Part 3 — goals and workouts

**Built Dec 8, 2026** (migration 125, applied), with three decisions of record:

- **Goals carry their own `current_value`.** Progress is `(now − start) / (target − start)`, so it is honest without reading anything else, and a measurement never silently overwrites a goal the person typed.
- **The Host's household view is `health_household_summary()`, counts only** — people, people with goals, sessions this week, household goals. No titles, weights or exercises, and the RPC refuses a Manager.
- **With no GymFit key the section still works**: routines are built by hand or filled from a logged session; Suggest reports the function's own sentence ("GymFit is not set up yet…").
- **The suggested week is verified live (Dec 8, 2026)**, once the owner set `GYMFIT_API_KEY`: `npm run probe -- --suggest --only="health-workouts (suggest)"` answered 200 with 2 days, 10 exercises and GymFit's credit. That probe is opt-in because it spends the person's one suggestion a day; a plain `npm run probe` calls only `search`.

| File | Why |
| --- | --- |
| `supabase/migrations/20261209050000_health_fitness_phase80.sql` | `health_goals`, `household_goals`, `household_goal_members`, `workout_routines`, `workout_routine_items`, `workout_sessions`, `workout_sets`; `can_see_health_goals()`, `owns_workout_routine()`, `owns_workout_session()`, `health_household_summary()` |
| `src/features/health/fitness/workoutMath.ts` + `.test.ts` | volume, weekly series, goal progress, kg/lb, routine grouping — pure, 15 tests |
| `src/features/health/fitness/fitnessApi.ts` | goals, the shared household goal and its opt-ins, routines, sessions, measurements, the Counts summary — all under `['fitness']` |
| `src/features/health/fitness/GoalsSection.tsx` | own goals with progress, the sharing switch, shared goals, the household goal card, the Host's Counts strip |
| `src/features/health/fitness/WorkoutsSection.tsx` | Suggest a week, routines, sessions, progress, measurements; the session form fills from a routine |
| `src/features/health/fitness/MeasurementsPanel.tsx` | weight (in your units, stored in kg), waist, body fat, resting HR |
| `src/features/health/fitness/ProgressChart.tsx` | eight weeks of volume / minutes / sessions, on Trends' `BarList` |
| `src/features/health/HealthPage.tsx` | Workouts and Goals tabs (`?tab=workouts`, `?tab=goals`) |
| `src/styles/health-fitness.css` | goals, routines, sessions, the plan and the progress switch |
| `supabase/tests/security_rules.sql` | 21 checks: sharing on/off, a Host can read but not write a member's goal, workouts private even from the Host, the household goal's join/write rules, the Counts summary refused to a Manager, no signed-out grant, not on Realtime |
| `tools/sample-data/supabaseStandIn.ts` | goals, a household goal and its member, a routine, two sessions, three measurements, and `health-workouts` `suggest` |
| `tools/sample-data/check.mjs` | *Health workouts* and *Health goals* page entries |

**Part 3 verification.** tsc clean, lint 0, 854 tests in 63 files, production build clean, `npm run test:security` all rules hold, `npm run check:pages -- --only=Health,"Health food","Health workouts","Health goals"` clean at three widths in light and dark with no axe problems, `npm run check:smoke` 25 of 25 steps.

### Part 3 — goals and workouts (original plan)

| File | Why |
| --- | --- |
| `supabase/migrations/<ts>_health_fitness_phase80.sql` | goals, household goals, opt-ins, routines, routine items, sessions, sets, and the three ownership helpers |
| `src/features/health/fitness/workoutMath.ts` + `workoutMath.test.ts` | volume, weekly grouping, streaks, progress deltas, unit conversion — pure |
| `src/features/health/fitness/fitnessApi.ts` | `useGoals`, `useHouseholdGoals`, `useRoutines`, `useSessions`, suggestions, save routine, log session, measurements |
| `src/features/health/fitness/GoalsSection.tsx` | own goals, progress, edit, complete |
| `src/features/health/fitness/GoalDialog.tsx` | kind, target, date, notes; no rate |
| `src/features/health/fitness/HouseholdGoalCard.tsx` | the household goal, Join/Leave, Host's create/edit |
| `src/features/health/fitness/SharingToggle.tsx` | *Share my goals with the household*, with what the Host then sees spelled out |
| `src/features/health/fitness/WorkoutsSection.tsx` | suggested routine, saved routines, sessions, progress chart |

| `src/features/health/fitness/SuggestDialog.tsx` | goal, experience, equipment, minutes, days → reasons → Save or Start |
| `src/features/health/fitness/RoutineCard.tsx` | a routine in place: items, sets × reps, rest, expand for form and heatmap |
| `src/features/health/fitness/ExerciseDetail.tsx` | GymFit instructions, muscles and heatmap, loaded on open, with the unavailable state |
| `src/features/health/fitness/SessionDialog.tsx` | log a workout: exercises, sets, reps, weight or duration, notes, felt |
| `src/features/health/fitness/MeasurementsPanel.tsx` | weight, waist, and the trend line |
| `src/features/health/fitness/ProgressChart.tsx` | sessions and volume per week |
| `src/features/health/TrendsSection.tsx` | the range picker and the four charts |
| `src/features/trends/charts.tsx` | one change: `StackedColumns` gains `format?: (v: number) => string`, defaulting to `formatCents`, so Health can show kcal and grams with the same rules. Trends is unchanged |
| `tools/sample-data/supabaseStandIn.ts` | rows and answers for `health-workouts` |

### Part 4 — diet-aware suggestions (no migration) — **built Dec 8, 2026**

| File | Why |
| --- | --- |
| `src/features/health/food/suggestFoods.ts` + `suggestFoods.test.ts` | the week's averages, two foods worth adding with their reasons, and one swap whose gain is quoted from the person's own rows; pure, 15 tests |
| `src/features/health/food/FoodSuggestions.tsx` | *Worth adding* under the Food day: two suggestions with *Add to …* and *Why this*, and the swap line |
| `src/features/health/fitness/workoutNotes.ts` + test | the clinician note, the plant-based line for a strength goal, the protein line against the person's own target, and the sessions towards a goal; pure, 10 tests |
| `src/features/health/fitness/WorkoutsSection.tsx` | the *Worth knowing* block, the protein line in *Suggest a week*, and a caret on a routine that opens |
| `src/features/health/food/FoodSection.tsx` | renders the suggestions under the day's totals |
| `src/features/health/fitness/MeasurementsPanel.tsx` | days print through `formatMonthDayYear` (the screenshot review caught the raw ISO date) |
| `src/components/icons/index.tsx` | `ChevronDownIcon`, the routine caret |
| `src/styles/health-fitness.css` | the suggestions, the notes block, the caret |

**Three decisions of record.**

- **It only ever offers to add.** No line suggests eating less, skipping a meal or cutting something out, and nothing is scored or graded.
- **No invented thresholds.** A protein or fiber gap exists only against a target the person set and still shows; with no target, the maths reads facts about the log instead (a meal unlogged on half the days, a food that came back). A swap's gain is quoted only when both foods are in the person's own week, so the figure is theirs and not borrowed from a table.
- **A conflict is dropped before scoring.** Every candidate passes `rules.ts` first, so an allergy, an avoid or a condition can never be suggested back.

**Deviations.** The swap is one line inside the same block, not its own `SwapSuggestion.tsx` (one panel reads better than two). The protein line sits in *Suggest a week* rather than on the Workouts page, so opening Workouts does not load the food week; the rest of the notes need only the goals and sessions already there. Part 4 reads `useMyProfile()`, the week's entries and the person's own settings; nothing leaves the browser.

**Part 4 verification.** tsc clean, lint 0, 879 tests in 65 files, production build clean, `check:pages -- --only=Health food,Health workouts` clean at three widths in light and dark with no axe problems, and both screenshots reviewed by eye.

### Part 5 — sharing, totals, polish — **built Dec 8, 2026** (migrations 126 and 127)

| File | Why |
| --- | --- |
| `supabase/migrations/20261209060000_health_sharing_export_phase81.sql` | `admin_health_counts()` (counts only, empty object to anyone else), the `export_my_data()` wrapper carrying the build, the `close_my_account()` wrapper removing it, grants and comments |
| `supabase/migrations/20261209061000_health_export_key_phase81b.sql` | the build travels as `health_data`, so `export_my_data_base()`'s own `health` key (the person's conditions) survives — the security test caught the first version overwriting it |
| `src/features/admin/adminApi.ts` | `fetchAdminHealthCounts()` |
| `src/features/admin/AdminOverviewPage.tsx` | the *Health* card: tracking, active goals, workouts and food entries in the last seven days |
| `src/features/account/AccountPage.tsx` | the note and link from Your profile > Diet and health to Health, and the deletion list now names the journal, goals, workouts and measurements |
| `src/features/legal/PrivacyPage.tsx` | what is kept, who can see it (the person alone; the Host counts, or a goal only when shared; admins totals only), GymFit and USDA under what leaves, the build under what is removed |
| `src/features/legal/WelcomePage.tsx` | the journal, goals and workouts named among the things that are yours alone |
| `supabase/tests/security_rules.sql` | six new checks: no totals for a signed-in non-admin or for a Host, the download carries the build and only the person's rows, closing an account removes it, no signed-out call to totals, download or close. Also amended the older download check to the `health_data` shape |
| `tools/sample-data/supabaseStandIn.ts` | an `admin_health_counts` answer, so the card is scanned and screenshotted |

**Deviations, and why.**

- **No `HouseholdTotals.tsx`.** The Host's counts card already shipped in phase 80 (`health_household_summary()` plus the StatStrip in `GoalsSection`), so part 5 did not add a second one.
- **No `share_goals` policy work.** `can_see_health_goals()` has enforced exactly that since phase 80, and the security suite already proves both directions (shared, then taken back).
- **`household_health_totals` was not added** for the same reason: one counts function per audience is enough, and the Host's own summary is already tested.
- **A follow-up migration rather than an edit.** Never edit an applied migration: the key collision with `account_phase46` was fixed in `health_export_key_phase81b`.

**Part 5 verification.** `npx supabase db push --remote --yes` applied 126 and 127 (types regenerated), **354 security checks hold**, tsc clean, lint 0, 879 tests in 65 files, production build clean, `check:pages -- --only=Admin overview,Health goals,Profile health,Privacy,Welcome` clean at three widths in light and dark with no axe problems, and the admin card and profile note reviewed in the screenshots.
| `docs/admin-dashboard.md` | the counts-only card and its limits |
| `CLAUDE.md` | the new feature folder, tables, functions and privacy rules, in the existing style |

---

## 9. What I will not do

- No second copy of appearance, diets, allergies, or the food table.
- No Tailwind, no new UI library, no Recharts in the Health chunk.
- No fitness data in the offline cache, the admin dashboard, notifications, the weekly digest, the bell, or Google Calendar.
- No change to Meds, the health journal, the emergency card, messaging, shopping, pantry, chores, pets, Google sync or the admin dashboard beyond the one counts card.
- No key in `src/`, in a migration, in a file, or in an error message.

## 10. What I need from you

1. **Approve the plan**, or mark the parts to change.
2. **D2/D3**: accept the 1-hour GymFit cache and reusing `person_diets` instead of a new preferences table.
3. ~~The safety rule~~ — settled Dec 8, 2026: self-report only, no pattern detection (§3).
4. **D5**: confirm fitness and nutrition stay invisible to chosen caregivers and Hosts — stricter than meds.
5. **D7**: confirm the food log is called **Food** (`?tab=food`) while the existing **Journal** keeps its name.
6. **The GymFit plan**: free tier now (prototype), Starter ($9) the day Veldrune charges. Confirm the free-plan credit goes on the Privacy page and in the Workouts footer.
