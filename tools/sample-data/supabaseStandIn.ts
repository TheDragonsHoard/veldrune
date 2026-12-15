/*
  DEVELOPMENT ONLY. Stands in for src/lib/supabase.ts when the app runs on sample data
  (npm run dev:sample, npm run check:pages). Every query is answered from the tables
  below, so pages render without signing in or touching the real database.

  - Changes (adding, ticking off, deleting) look like they work but aren't kept.
  - Realtime, storage uploads and edge functions do nothing.
  - Every request is counted, so check:pages can report how many each page makes.

  When a migration adds a column the app reads, add it to the sample rows here too.
*/

type Row = Record<string, unknown>;

// Counts every request, so check:pages can report how many the app makes
const counts: Record<string, number> = {};
const count = (name: string) => {
    counts[name] = (counts[name] ?? 0) + 1;
    // Written onto the page, where the check script reads it
    document.documentElement.dataset.sampleRequests = JSON.stringify(counts);
};

const DAY = 86_400_000;
const today = new Date();
const iso = (offsetDays: number, hour = 12, minute = 0) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offsetDays, hour, minute);
    return d.toISOString();
};
const day = (offsetDays: number) => {
    const d = new Date(today.getTime() + offsetDays * DAY);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const photo = (a: string, b: string) =>
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="800" height="600" fill="url(#g)"/><circle cx="400" cy="300" r="150" fill="#fff" opacity="0.22"/></svg>`,
    );
const PHOTOS: Record<string, string> = {
    'h1/r1/cover.jpg': photo('#6b3a2a', '#c48a5a'),
    'h1/r2/cover.jpg': photo('#8a7a5a', '#e6d3a6'),
    'h1/r4/cover.jpg': photo('#7a4a1a', '#d9a35a'),
    'h1/r1/made/a.jpg': photo('#5a3a2a', '#b07a4a'),
    'h1/r1/made/b.jpg': photo('#4a5a3a', '#a8b890'),
    'h1/hp1/a.jpg': photo('#3a5a3a', '#9ab88a'),
    'h1/hp1/b.jpg': photo('#5a3a5a', '#c8a0c8'),
};

const USER = {
    id: 'u1',
    email: 'philip@example.com',
    user_metadata: { full_name: 'Philip' },
    // The sample person has confirmed their email, so RequireAuth opens the app
    email_confirmed_at: '2026-01-01T00:00:00Z',
};
/**
 * An account that hasn't opened its confirmation link yet, when the page is asked
 * for with ?unconfirmed=1. check:pages scans the confirm screen RequireAuth shows
 * for it; every other page loads as the confirmed person. Read once at load, so a
 * navigation inside the app keeps the answer.
 */
const UNCONFIRMED = new URLSearchParams(window.location.search).get('unconfirmed') === '1';
/** ?notadmin=1 answers as someone who isn't a platform admin: no Admin link, and /admin says no. */
const NOT_ADMIN = new URLSearchParams(window.location.search).get('notadmin') === '1';
/**
 * ?oldsync=1 answers with a Google connection that last synced nine days ago, which
 * is what a Testing app's seven-day expiry looks like: the Host bar says syncing
 * has stopped. check:pages scans that warning.
 */
const OLD_SYNC = new URLSearchParams(window.location.search).get('oldsync') === '1';
/**
 * ?nohome=1 answers before a Host has set the household's ZIP: no garden_settings
 * row, so there are no distances, no stock and no weather for the house. The
 * shopping and Manage checks use it for the no-ZIP state.
 */
const NO_LOCATION = new URLSearchParams(window.location.search).get('nohome') === '1';
/**
 * ?nomap=1 answers as store-directory does when every map instance is resting:
 * a refusal, so Our stores shows its error and Kroger's own branch list alone.
 */
const NO_MAP = new URLSearchParams(window.location.search).get('nomap') === '1';
/** ?nosource=1: no map instance is asked at all, as store-directory answers now. */
const NO_SOURCE = new URLSearchParams(window.location.search).get('nosource') === '1';
/**
 * ?stale=1 answers as store-directory does when a map source rests and an answer
 * was kept: the stores come back marked stale, with the day they were looked up.
 * That is the one answer that reads like a fresh look on the page, so the note
 * above the list is worth a check of its own.
 */
const STALE_STORES = new URLSearchParams(window.location.search).get('stale') === '1';
/**
 * ?as=member answers as Ana, a plain Member of the household: her own Health
 * rows, no manager controls, and a goal of her own plus the household's. It is
 * how the member's side of the Health page is walked without a second sign-in.
 */
const AS_MEMBER = new URLSearchParams(window.location.search).get('as') === 'member';
/**
 * ?newuser=1 answers as someone in no household yet, so /app shows the first-run
 * welcome and the Create household form rather than opening the household.
 */
const NEW_USER = new URLSearchParams(window.location.search).get('newuser') === '1';
/**
 * ?invited=1 answers with one pending invitation, so the dashboard's invited
 * state (the household named in the page's own words, beside the create form)
 * can be seen and scanned. Use it with ?newuser=1, which is when that branch runs.
 */
const INVITED = new URLSearchParams(window.location.search).get('invited') === '1';
/**
 * ?slowrpc=my_pending_invitations holds only that answer, so the dashboard's
 * "checking your invitations" skeleton can be seen on its own (?slow=1 delays
 * everything, and the households' answer runs out first).
 */
const SLOW_RPC = new URLSearchParams(window.location.search).get('slowrpc');
/** How long ?slowrpc holds it (?slowrpcms=4000), a quarter-second over 2 by default. */
const SLOW_RPC_MS = Number(new URLSearchParams(window.location.search).get('slowrpcms')) || 2500;
/** Accepting the sample invitation clears it, so the header stops counting it. */
let invitationAccepted = false;
/**
 * ?signedout=1 answers as nobody signed in, so /sign-in and /sign-up show their
 * forms instead of bouncing into the household. It is how the page checks reach
 * the two public screens, which the signed-in sample otherwise never shows.
 */
const SIGNED_OUT = new URLSearchParams(window.location.search).get('signedout') === '1';
const MEMBER_USER = {
    id: 'u2',
    email: 'ana@example.com',
    user_metadata: { full_name: 'Ana' },
    email_confirmed_at: '2026-01-01T00:00:00Z',
};
/**
 * ?newuser=1 is a different signed-in person, not the sample one: the app keeps
 * a person's cached households and clears them when someone else signs in, so a
 * new id is what makes the first-run welcome show even in a browser that has
 * been in the sample household.
 */
const NEW_USER_ACCOUNT = {
    id: 'unew',
    email: 'priya.raman@example.com',
    user_metadata: { full_name: 'Priya Raman' },
    email_confirmed_at: '2026-01-01T00:00:00Z',
};
const person = UNCONFIRMED
    ? { ...USER, email_confirmed_at: null }
    : AS_MEMBER
      ? MEMBER_USER
      : NEW_USER
        ? NEW_USER_ACCOUNT
        : USER;
const H = 'h1';
// Columns from messaging_plus_phase42 that most sample messages leave empty
const NO_EXTRAS = { reply_to_id: null, pinned_at: null, pinned_by: null, reactions: {}, shared_kind: null, shared_id: null, shared_household_id: null, shared_title: null, shared_detail: null };
/**
 * Real groceries for the weekly ad's filler rows, so the tab reads like a shop
 * rather than a form (Dec 12, 2026). One name per department per three rows.
 */
const SALE_FILLERS: Record<string, string[]> = {
    Pantry: ['Kroger® All-Purpose Flour', 'Bertolli® Extra Virgin Olive Oil', 'Barilla® Rotini Pasta', 'Del Monte® Diced Tomatoes', 'Quaker® Old Fashioned Oats'],
    Snacks: ["Lay's® Classic Potato Chips", 'Oreo® Double Stuf Cookies', 'Planters® Dry Roasted Peanuts', 'Kettle Brand® Sea Salt Chips', 'Nature Valley™ Crunchy Granola Bars'],
    Frozen: ['Birds Eye® Steamfresh Broccoli', "Stouffer's® Chicken Alfredo", 'Blue Bunny® Vanilla Ice Cream', 'DiGiorno® Rising Crust Pepperoni Pizza', 'Eggo® Homestyle Waffles'],
};
const SALE_SIZES = ['12 oz', '16 oz', '24 oz', '2 pk'];

const tables: Record<string, Row[]> = {
    households: NEW_USER
        ? []
        : [
              { id: 'h1', name: 'The Hollis House', created_at: '2026-01-01' },
              { id: 'h2', name: 'Lake House', created_at: '2026-02-01' },
          ],
    people: [
        { id: 'p1', user_id: 'u1', display_name: 'Philip', handle: 'vr-1a2b3c4d' },
        { id: 'p2', user_id: 'u2', display_name: 'Ana', handle: 'vr-5e6f7a8b' },
        { id: 'p3', user_id: null, display_name: 'Sam', handle: 'vr-9c0d1e2f' },
    ],
    events: [
        { id: 'e1', household_id: H, title: 'Dentist: Sam', starts_at: iso(0, 9), ends_at: iso(0, 10), all_day: false, created_by: 'p1', source: 'veldrune', health_person_id: 'p1' },
        { id: 'e2', household_id: H, title: 'Soccer practice', starts_at: iso(0, 17, 30), ends_at: iso(0, 19), all_day: false, created_by: 'p2', source: 'google' },
        { id: 'e3', household_id: H, title: 'Grandma visits', starts_at: `${day(2)}T00:00:00+00:00`, ends_at: `${day(5)}T00:00:00+00:00`, all_day: true, created_by: 'p1', source: 'google' },
        { id: 'e4', household_id: H, title: 'Parent-teacher conference with a long title', starts_at: iso(6, 15), ends_at: iso(6, 16), all_day: false, created_by: 'p2', source: 'veldrune' },
        { id: 'e5', household_id: H, title: 'Dr. Patel — Pediatrician', starts_at: iso(3, 10), ends_at: null, all_day: false, created_by: 'p1', source: 'veldrune', health_person_id: 'p3' },
    ],
    stores: [
        { id: 's1', household_id: H, name: 'Costco', created_by: 'p1', following: true },
        { id: 's2', household_id: H, name: "Trader Joe's", created_by: 'p2', following: true },
        { id: 's3', household_id: H, name: 'Kroger', created_by: 'p1', following: true },
        // No longer followed: old prices still name it, store choices don't offer it
        { id: 's4', household_id: H, name: 'Food Lion', created_by: 'p2', following: false },
        // Followed chains with a Flipp flyer, so the Weekly ad tab groups them by store
        { id: 's5', household_id: H, name: 'ALDI', created_by: 'p1', following: true },
        { id: 's6', household_id: H, name: 'Publix', created_by: 'p2', following: true },
    ],
    // The branches the household chose (store_picker_phase73)
    store_branches: [
        { id: 'sb1', household_id: H, store_id: 's3', source: 'kroger', source_id: '02600845', name: 'Kroger', address: '2201 21st Ave S', city: 'Nashville', state: 'TN', postal_code: '37212', lat: 36.1296, lon: -86.7993, opening_hours: 'Mo-Su 07:00-22:00', is_current: true, added_by: 'p1', created_at: iso(-3) },
        { id: 'sb2', household_id: H, store_id: 's3', source: 'osm', source_id: 'node/4401', name: 'Kroger Marketplace', address: '4560 Lebanon Pike', city: 'Hermitage', state: 'TN', postal_code: '37076', lat: 36.1909, lon: -86.6213, opening_hours: null, is_current: false, added_by: 'p2', created_at: iso(-2) },
        { id: 'sb3', household_id: H, store_id: 's1', source: 'manual', source_id: null, name: 'Costco Nashville', address: '3548 Mallory Ln', city: 'Franklin', state: null, postal_code: '37067', lat: null, lon: null, opening_hours: null, is_current: false, added_by: 'p1', created_at: iso(-1) },
    ],
    // Kroger's stock for the list, as find-deals' look writes it (kroger_stock_phase75)
    store_stock: [
        { household_id: H, location_id: '02600845', item_key: 'paper towel', item_name: 'Paper towels', product_name: 'Kroger Paper Towels, 2 rolls', stock_level: 'low', checked_at: iso(-4) },
        { household_id: H, location_id: '02600845', item_key: 'olive oil', item_name: 'Olive oil', product_name: 'Private Selection Extra Virgin Olive Oil', stock_level: 'high', checked_at: iso(-4) },
        { household_id: H, location_id: '02600845', item_key: 'everything bagel seasoning', item_name: 'Everything bagel seasoning', product_name: 'Everything Bagel Seasoning', stock_level: 'high', checked_at: iso(-4) },
        { household_id: H, location_id: '02600845', item_key: 'dog pad', item_name: 'Dog pads', product_name: null, stock_level: 'out', checked_at: iso(-4) },
    ],
    // Offers (offers build, part 3): typed deals and a flyer's prices, one already on the list
    offers: [
        { id: 'of1', household_id: H, source: 'manual', retail_store_id: 'rs-kroger', store_label: 'Kroger', product_name: 'Strawberries', item_key: 'strawberry', price_cents: 199, unit: 'lb', starts_on: day(-2), ends_on: day(4), upload_id: null, created_by: 'p1' },
        { id: 'of2', household_id: H, source: 'flyer_upload', retail_store_id: 'rs-aldi', store_label: 'ALDI', product_name: 'Greek yogurt', item_key: 'greek yogurt', price_cents: 250, unit: 'each', starts_on: day(-1), ends_on: day(5), upload_id: 'fu1', created_by: 'p2' },
        { id: 'of3', household_id: H, source: 'flyer_upload', retail_store_id: 'rs-aldi', store_label: 'ALDI', product_name: 'Bananas', item_key: 'banana', price_cents: 49, unit: 'lb', starts_on: day(-1), ends_on: day(5), upload_id: 'fu1', created_by: 'p2' },
        { id: 'of4', household_id: H, source: 'manual', retail_store_id: 'rs-kroger', store_label: 'Kroger', product_name: 'Olive oil', item_key: 'olive oil', price_cents: 999, unit: 'each', starts_on: day(0), ends_on: day(0), upload_id: null, created_by: 'p1' },
    ],
    flyer_uploads: [
        { id: 'fu1', household_id: H, store_label: 'ALDI', valid_from: day(-1), valid_to: day(5), offers_saved: 2, uploaded_by: 'p2', created_at: iso(-1), storage_path: `${H}/fu1.jpg` },
    ],
    offer_settings: [{ household_id: H, trend_days: 90, flyer_retention_days: 30, count_in_totals: true }],
    shopping_items: [
        { id: 'i1', household_id: H, store_id: 's1', name: 'Paper towels', quantity: '2 packs', notes: null, added_by: 'p1', checked_at: null, created_at: '1', price_cents: 1899, price_is_estimate: false, coupon_cents: 300, coupon_note: 'Digital coupon', coupon_expires_on: day(3) },
        { id: 'i2', household_id: H, store_id: 's1', name: 'Olive oil', quantity: '1 L', notes: null, added_by: 'p2', checked_at: null, created_at: '2', price_cents: 999, price_is_estimate: true, coupon_cents: null, coupon_note: null, coupon_expires_on: null, offer_id: 'of4', offer_ends_on: day(0) },
        { id: 'i3', household_id: H, store_id: 's2', name: 'Everything bagel seasoning', quantity: null, notes: null, added_by: 'p2', checked_at: null, created_at: '3', price_cents: null, price_is_estimate: false, coupon_cents: null, coupon_note: null, coupon_expires_on: null },
        { id: 'i4', household_id: H, store_id: null, name: 'Dog pads', quantity: '1 box', notes: null, added_by: 'p1', checked_at: null, created_at: '4', price_cents: 2499, price_is_estimate: false, coupon_cents: 500, coupon_note: 'Mailer, buy 2', coupon_expires_on: day(-2) },
        { id: 'i5', household_id: H, store_id: null, name: 'Milk', quantity: null, notes: null, added_by: 'p1', checked_at: iso(-1), restocked_at: null, created_at: '5', price_cents: 389, price_is_estimate: false, coupon_cents: null, coupon_note: null, coupon_expires_on: null },
    ],
    lists: [
        { id: 'l1', household_id: H, name: 'Packing for the lake', scope: 'household', scope_ref: null, created_by: 'p1', created_at: '1' },
        { id: 'l2', household_id: H, name: 'Gift ideas', scope: 'person', scope_ref: 'p1', created_by: 'p1', created_at: '2' },
        { id: 'l3', household_id: H, name: 'Errands', scope: 'household', scope_ref: null, created_by: 'p2', created_at: '3' },
    ],
    list_items: [
        { id: 'li1', list_id: 'l1', text: 'Sunscreen', checked_at: null, created_by: 'p1', created_at: '1' },
        { id: 'li2', list_id: 'l1', text: 'Life jackets for everyone, including the dog', checked_at: null, created_by: 'p2', created_at: '2' },
        { id: 'li3', list_id: 'l1', text: 'Board games', checked_at: iso(-1), created_by: 'p1', created_at: '3' },
        { id: 'li4', list_id: 'l3', text: 'Return library books', checked_at: null, created_by: 'p2', created_at: '4' },
    ],
    recipe_books: [
        { id: 'bk1', household_id: H, name: 'Weeknights', created_by: 'p1', created_at: '2026-10-01' },
        { id: 'bk2', household_id: H, name: 'Holidays', created_by: 'p2', created_at: '2026-10-02' },
    ],
    recipes: [
        { id: 'r1', household_id: H, title: 'Braised Short Ribs', status: 'house', course: 'main_course', servings: 6, instructions: 'Season the ribs generously.\nBrown on all sides in batches.\nSoften the shallots and add the wine.\nBraise covered at 325°F for 3 hours.', source_url: 'https://example.com/ribs', created_by: 'p1', created_at: '2026-10-01', description: 'Low and slow in red wine until the bones slip free.', cuisine: 'french', diets: ['dairy_free', 'gluten_free'], prep_minutes: 30, cook_minutes: 180, photo_path: 'h1/r1/cover.jpg', based_on_id: null, book_id: 'bk2' },
        { id: 'r2', household_id: H, title: 'Mushroom Risotto', status: 'to_try', course: 'main_course', servings: 4, instructions: 'Toast the rice.\nAdd stock a ladle at a time.', source_url: null, created_by: 'p2', created_at: day(-40), description: 'Extra parmesan, less stirring.', cuisine: 'italian', diets: ['vegetarian'], prep_minutes: 10, cook_minutes: 35, photo_path: 'h1/r2/cover.jpg', based_on_id: null, book_id: 'bk1' },
        { id: 'r3', household_id: H, title: 'Weeknight Chicken Fajitas', status: 'to_try', course: 'main_course', servings: 4, instructions: 'Slice.\nSear.', source_url: null, created_by: 'p1', created_at: day(-31), description: 'Smoky, quick, and the kids eat the peppers.', cuisine: 'tex_mex', diets: [], prep_minutes: 15, cook_minutes: 20, photo_path: null, based_on_id: null, book_id: 'bk1' },
        { id: 'r4', household_id: H, title: 'Brown Butter Pecan Pie', status: 'house', course: 'dessert', servings: 8, instructions: 'Brown the butter.\nBake.', source_url: null, created_by: 'p2', created_at: '2026-09-01', description: "Grandma's, with a little bourbon.", cuisine: 'southern', diets: ['vegetarian'], prep_minutes: 25, cook_minutes: 55, photo_path: 'h1/r4/cover.jpg', based_on_id: null, book_id: 'bk2' },
        // Where the smoke test's saved variation lands (save_recipe answers with it)
        { id: 'r5', household_id: H, title: 'Braised Short Ribs (my version)', status: 'to_try', course: 'main_course', servings: 6, instructions: 'Season the ribs.\nBraise slowly.', source_url: null, created_by: 'p1', created_at: day(-8), description: 'A little more wine, a little less stock.', cuisine: 'french', diets: ['dairy_free', 'gluten_free'], prep_minutes: 30, cook_minutes: 180, photo_path: null, based_on_id: 'r1', book_id: 'bk2' },
    ],
    recipe_ingredients: [
        { recipe_id: 'r1', name: 'Bone-in short ribs', quantity: '4 lb', position: 0 },
        { recipe_id: 'r1', name: 'Dry red wine', quantity: '750 ml', position: 1 },
        { recipe_id: 'r1', name: 'Shallots', quantity: '6', position: 2 },
        { recipe_id: 'r1', name: 'Beef stock', quantity: '2 cups', position: 3 },
        { recipe_id: 'r2', name: 'Arborio rice', quantity: '1½ cups', position: 0 },
        { recipe_id: 'r2', name: 'Shiitake mushrooms', quantity: '8 oz', position: 1 },
        { recipe_id: 'r2', name: 'Vegetable stock', quantity: '6 cups', position: 2 },
        { recipe_id: 'r2', name: 'Dry white wine', quantity: '½ cup', position: 3 },
        { recipe_id: 'r2', name: 'Butter', quantity: '3 tbsp', position: 4 },
        { recipe_id: 'r2', name: 'Parmesan', quantity: '1 cup', position: 5 },
        { recipe_id: 'r2', name: 'Mascarpone', quantity: '¼ cup', position: 6 },
        { recipe_id: 'r2', name: 'Salt', quantity: 'to taste', position: 7 },
        { recipe_id: 'r3', name: 'Boneless chicken thighs', quantity: '1½ lb', position: 0 },
        { recipe_id: 'r3', name: 'Bell peppers', quantity: '3', position: 1 },
        { recipe_id: 'r3', name: 'Fajita seasoning', quantity: '2 tbsp', position: 2 },
        { recipe_id: 'r3', name: 'Flour tortillas', quantity: '8', position: 3 },
        { recipe_id: 'r3', name: 'Achiote paste', quantity: '1 tbsp', position: 4 },
        { recipe_id: 'r4', name: 'Pecans', quantity: '2 cups', position: 0 },
        { recipe_id: 'r4', name: 'Unsalted butter', quantity: '½ cup', position: 1 },
        { recipe_id: 'r4', name: 'All-purpose flour', quantity: '1¼ cups', position: 2 },
        { recipe_id: 'r4', name: 'Eggs', quantity: '3', position: 3 },
        { recipe_id: 'r5', name: 'Bone-in short ribs', quantity: '4 lb', position: 0 },
        { recipe_id: 'r5', name: 'Dry red wine', quantity: '1 bottle', position: 1 },
        { recipe_id: 'r5', name: 'Shallots', quantity: '6', position: 2 },
    ],
    // Nutrition (nutrition_phase43): the household matched mascarpone on USDA
    nutrition_matches: [
        { household_id: H, name_key: 'mascarpone', fdc_id: 2345678, description: 'Cheese, mascarpone', per100: { kcal: 429, protein: 4.6, carbs: 3.6, fiber: 0, sugar: 3.6, fat: 44, satFat: 28, sodium: 40, potassium: 120 }, grams: { cup: 232 }, chosen_by: 'p2', updated_at: iso(-3) },
    ],
    // Diet and health (diet_health_phase41): Ana is allergic to milk, Sam is vegetarian, Philip's own condition is private
    person_diets: [
        { person_id: 'p2', diets: [], allergies: ['milk'], avoid: ['cilantro'] },
        { person_id: 'p3', diets: ['vegetarian'], allergies: [], avoid: [] },
    ],
    person_health: [
        { person_id: 'p1', conditions: ['high_blood_pressure'], shared: false, custom: [{ name: 'Gaucher disease', code: 'E75.22', rules: [{ tag: 'alcohol', severity: 'avoid' }] }] },
        { person_id: 'p2', conditions: ['ibs'], shared: true, custom: [] },
    ],
    recipe_comments: [
        { id: 'c1', recipe_id: 'r1', household_id: H, person_id: 'p2', body: 'Added a strip of orange peel to the braise. Do it.', created_at: iso(-2), edited_at: null },
        { id: 'c2', recipe_id: 'r1', household_id: H, person_id: 'p1', body: 'Making it Sunday!', created_at: iso(-1), edited_at: null },
    ],
    recipe_made_photos: [
        { id: 'm1', recipe_id: 'r1', household_id: H, person_id: 'p2', storage_path: 'h1/r1/made/a.jpg', caption: 'Doubled the garlic', created_at: iso(-3) },
        { id: 'm2', recipe_id: 'r1', household_id: H, person_id: 'p1', storage_path: 'h1/r1/made/b.jpg', caption: null, created_at: iso(-1) },
    ],
    pantry_items: [
        { id: 'pa1', household_id: H, name: 'Flour', quantity: 1, unit: 'bag', low_at: 1, location: 'pantry', expires_on: null, added_by: 'p1' },
        { id: 'pa2', household_id: H, name: 'Eggs', quantity: 6, unit: 'each', low_at: 4, location: 'fridge', expires_on: day(5), added_by: 'p2', barcode: '041250000005', brand: 'Vital Farms', store_id: 's1', image_url: null },
        { id: 'pa3', household_id: H, name: 'Frozen peas', quantity: 2, unit: 'bag', low_at: null, location: 'freezer', expires_on: null, added_by: 'p1' },
        { id: 'pa4', household_id: H, name: 'Milk', quantity: 0, unit: 'gallon', low_at: 1, location: 'fridge', expires_on: day(-1), added_by: 'p1' },
        { id: 'pa5', household_id: H, name: 'Arborio rice', quantity: 1.5, unit: 'lb', low_at: 1, location: 'pantry', expires_on: null, added_by: 'p2' },
        { id: 'pa7', household_id: H, name: 'Dog food', quantity: 6, unit: 'cup', low_at: 4, location: 'pantry', expires_on: null, added_by: 'p1' },
        { id: 'pa8', household_id: H, name: 'Puppy pads', quantity: 14, unit: 'each', low_at: 6, location: 'pantry', expires_on: null, added_by: 'p1' },
        { id: 'pa9', household_id: H, name: 'Red bell peppers', quantity: 3, unit: 'each', low_at: null, location: 'fridge', expires_on: day(2), added_by: 'p2' },
        { id: 'pa10', household_id: H, name: 'Chicken thighs', quantity: 2, unit: 'lb', low_at: null, location: 'freezer', expires_on: null, added_by: 'p1' },
        { id: 'pa6', household_id: H, name: 'Beef stock', quantity: 2, unit: 'quart', low_at: 2, location: 'pantry', expires_on: null, added_by: 'p1' },
    ],
    // Prices remembered when items were checked off, for the Spending tab
    shopping_prices: [
        { id: 'sp90', household_id: H, shopping_item_id: null, item_key: 'olive oil', item_name: 'Olive oil', quantity: '1 L', store_id: 's2', price_cents: 1099, coupon_cents: null, recorded_by: 'p2', recorded_at: iso(-20), receipt_id: null, replaced_by_receipt: null },
        { id: 'sp91', household_id: H, shopping_item_id: null, item_key: 'milk', item_name: 'Milk', quantity: '1 gal', store_id: 's1', price_cents: 359, coupon_cents: null, recorded_by: 'p1', recorded_at: iso(-9), receipt_id: null, replaced_by_receipt: null },
        { id: 'sp92', household_id: H, shopping_item_id: null, item_key: 'milk', item_name: 'Milk', quantity: '1 gal', store_id: 's2', price_cents: 389, coupon_cents: null, recorded_by: 'p2', recorded_at: iso(-3), receipt_id: null, replaced_by_receipt: null },
        { id: 'sp1', household_id: H, shopping_item_id: 'i90', item_key: 'paper towels', item_name: 'Paper towels', quantity: '2 packs', store_id: 's1', price_cents: 1899, coupon_cents: 300, recorded_by: 'p1', recorded_at: iso(-1, 11) },
        { id: 'sp2', household_id: H, shopping_item_id: 'i91', item_key: 'olive oil', item_name: 'Olive oil', quantity: '1 L', store_id: 's1', price_cents: 1249, coupon_cents: null, recorded_by: 'p1', recorded_at: iso(-1, 11) },
        { id: 'sp3', household_id: H, shopping_item_id: 'i92', item_key: 'bananas', item_name: 'Bananas', quantity: '1 bunch', store_id: 's2', price_cents: 129, coupon_cents: null, recorded_by: 'p1', recorded_at: iso(-3, 11) },
        { id: 'sp4', household_id: H, shopping_item_id: 'i93', item_key: 'coffee', item_name: 'Coffee', quantity: '1 bag', store_id: 's2', price_cents: 999, coupon_cents: 100, recorded_by: 'p1', recorded_at: iso(-3, 11) },
        { id: 'sp5', household_id: H, shopping_item_id: 'i94', item_key: 'dog pads', item_name: 'Dog pads', quantity: '1 box', store_id: null, price_cents: 2499, coupon_cents: 500, recorded_by: 'p1', recorded_at: iso(-9, 11) },
        { id: 'sp6', household_id: H, shopping_item_id: 'i95', item_key: 'chicken thighs', item_name: 'Chicken thighs', quantity: '3 lb', store_id: 's1', price_cents: 1047, coupon_cents: null, recorded_by: 'p1', recorded_at: iso(-35, 11) },
        { id: 'sp7', household_id: H, shopping_item_id: 'i96', item_key: 'rice', item_name: 'Rice', quantity: '5 lb', store_id: 's1', price_cents: 899, coupon_cents: null, recorded_by: 'p1', recorded_at: iso(-35, 11) },
        { id: 'sp8', household_id: H, shopping_item_id: 'i97', item_key: 'coffee', item_name: 'Coffee', quantity: '1 bag', store_id: 's2', price_cents: 1099, coupon_cents: null, recorded_by: 'p1', recorded_at: iso(-40, 11) },
        { id: 'sp9', household_id: H, shopping_item_id: 'i98', item_key: 'paper towels', item_name: 'Paper towels', quantity: '2 packs', store_id: 's1', price_cents: 1899, coupon_cents: null, recorded_by: 'p1', recorded_at: iso(-70, 11) },
        { id: 'sp10', household_id: H, shopping_item_id: 'i99', item_key: 'dog pads', item_name: 'Dog pads', quantity: '1 box', store_id: null, price_cents: 2499, coupon_cents: null, recorded_by: 'p1', recorded_at: iso(-100, 11) },
    ],
    budget_settings: [{ household_id: H, visibility: 'shared', started_on: `${day(0).slice(0, 7)}-01`, reminder_days: 3, time_zone: 'America/Chicago' }],
    budget_bills: [
        { id: 'bb1', household_id: H, name: 'Rent', category: 'housing', amount_cents: 180000, frequency: 'monthly', due_day: 1, due_month: null, due_on: null, notes: 'Paid to Lakeview Property', active: true,
          budget_bill_shares: [{ person_id: 'p1', share_cents: 108000 }, { person_id: 'p2', share_cents: 72000 }] },
        { id: 'bb2', household_id: H, name: 'Internet', category: 'internet', amount_cents: 7500, frequency: 'monthly', due_day: 15, due_month: null, due_on: null, notes: null, active: true,
          budget_bill_shares: [{ person_id: 'p1', share_cents: 3750 }, { person_id: 'p2', share_cents: 3750 }] },
        { id: 'bb3', household_id: H, name: 'Car insurance', category: 'insurance', amount_cents: 96000, frequency: 'yearly', due_day: 10, due_month: 3, due_on: null, notes: null, active: true,
          budget_bill_shares: [{ person_id: 'p1', share_cents: 96000 }] },
    ],
    budget_charges: [
        { id: 'bc1', household_id: H, bill_id: 'bb1', kind: 'bill', period: day(0).slice(0, 7), title: 'Rent', category: 'housing', amount_cents: 180000, due_on: `${day(0).slice(0, 7)}-01`,
          budget_charge_shares: [{ person_id: 'p1', share_cents: 108000, paid_cents: 180000 }, { person_id: 'p2', share_cents: 72000, paid_cents: 0 }] },
        { id: 'bc2', household_id: H, bill_id: 'bb2', kind: 'bill', period: day(0).slice(0, 7), title: 'Internet', category: 'internet', amount_cents: 7500, due_on: `${day(0).slice(0, 7)}-15`,
          budget_charge_shares: [{ person_id: 'p1', share_cents: 3750, paid_cents: 0 }, { person_id: 'p2', share_cents: 3000, paid_cents: 0 }] },
        { id: 'bc3', household_id: H, bill_id: null, kind: 'groceries', period: day(0).slice(0, 7), title: 'Groceries', category: 'groceries', amount_cents: 3148, due_on: `${day(0).slice(0, 7)}-28`,
          budget_charge_shares: [{ person_id: 'p1', share_cents: 1574, paid_cents: 3148 }, { person_id: 'p2', share_cents: 1574, paid_cents: 0 }] },
    ],
    budget_grocery_shares: [{ household_id: H, person_id: 'p1', percent: 50 }, { household_id: H, person_id: 'p2', percent: 50 }],
    budget_settlements: [
        { id: 'bs1', household_id: H, from_person: 'p2', to_person: 'p1', amount_cents: 40000, note: 'Venmo for rent', settled_on: day(-1), recorded_by: 'p2', created_at: iso(-1) },
    ],
    receipts: [
        { id: 'rc1', household_id: H, store_id: 's2', store_name: "TRADER JOE'S", purchased_on: day(-3), paid_by: 'p2', tax_cents: 0, total_cents: 1028, source: 'device', created_by: 'p2', created_at: iso(-3),
          receipt_items: [{ name: 'BANANAS', quantity: null, price_cents: 129, coupon_cents: 0 }, { name: 'COFFEE GROUND', quantity: null, price_cents: 999, coupon_cents: 100 }] },
    ],
    rewards_cards: [
        { id: 'rw1', household_id: H, owner_id: 'p1', store_id: null, program_name: 'Kroger Plus', member_number: '4400 1234 5678', barcode_value: '440012345678', barcode_format: 'upc_a', points: 1250, points_label: 'fuel points', expires_on: day(12), notes: null, shared: false, updated_at: iso(-2) },
        { id: 'rw2', household_id: H, owner_id: 'p1', store_id: null, program_name: 'Target Circle', member_number: null, barcode_value: 'TGT-0098-5521', barcode_format: 'qr_code', points: 4.5, points_label: 'dollars in rewards', expires_on: null, notes: 'Or give the phone number at the till', shared: true, updated_at: iso(-5) },
        { id: 'rw3', household_id: H, owner_id: 'p2', store_id: 's1', program_name: 'Costco Executive', member_number: '111 222 333 444', barcode_value: null, barcode_format: null, points: null, points_label: null, expires_on: day(200), notes: null, shared: true, updated_at: iso(-9) },
    ],
    pantry_cooks: [
        { id: 'ck1', household_id: H, recipe_id: 'r2', recipe_title: 'Mushroom Risotto', multiplier: 1, cooked_by: 'p2', cooked_at: iso(-1, 18, 40), undone_at: null },
        { id: 'ck2', household_id: H, recipe_id: 'r1', recipe_title: 'Braised Short Ribs', multiplier: 2, cooked_by: 'p1', cooked_at: iso(-4, 17), undone_at: iso(-4, 17, 5) },
    ],
    pantry_usage: [
        { id: 'pu1', cook_id: 'ck1', household_id: H, pantry_item_id: 'pa5', item_name: 'Arborio rice', ingredient_name: 'Arborio rice', amount_used: 0.65, unit: 'lb', quantity_before: 2.15, quantity_after: 1.5 },
        { id: 'pu2', cook_id: 'ck2', household_id: H, pantry_item_id: 'pa6', item_name: 'Beef stock', ingredient_name: 'Beef stock', amount_used: 1, unit: 'quart', quantity_before: 2, quantity_after: 1 },
    ],
    chore_library: [
        { id: 'cl1', name: 'Wash dishes', category: 'Kitchen', frequency: 'daily', weekdays: null, month_day: null, minutes: 15 },
        { id: 'cl2', name: 'Take out trash', category: 'Trash', frequency: 'weekly', weekdays: [2, 5], month_day: null, minutes: 5 },
        { id: 'cl3', name: 'Vacuum living areas', category: 'Cleaning', frequency: 'weekly', weekdays: [6], month_day: null, minutes: 30 },
    ],
    chore_definitions: [
        { id: 'cd1', household_id: H, title: 'Wash dishes', description: null, frequency: 'daily', weekdays: null, month_day: null, minutes: 15, active: true, source_library_id: 'cl1', points: 50 },
        { id: 'cd2', household_id: H, title: 'Take out trash', description: 'Bins to the curb', frequency: 'weekly', weekdays: [2, 5], month_day: null, minutes: 5, active: true, source_library_id: 'cl2', points: 25 },
        { id: 'cd3', household_id: H, title: 'Vacuum living areas', description: null, frequency: 'weekly', weekdays: [6], month_day: null, minutes: 30, active: true, source_library_id: 'cl3', points: 100 },
    ],
    chore_schedules: [
        { id: 'cs1', household_id: H, status: 'approved', period_start: day(-2), period_end: day(12), created_at: iso(-3) },
    ],
    chore_assignments: [
        { id: 'ca1', household_id: H, schedule_id: 'cs1', definition_id: 'cd1', person_id: 'p1', due_on: day(0), status: 'scheduled', done_at: null, done_by: null },
        { id: 'ca2', household_id: H, schedule_id: 'cs1', definition_id: 'cd2', person_id: 'p2', due_on: day(0), status: 'done', done_at: iso(0, 8), done_by: 'p2' },
        { id: 'ca3', household_id: H, schedule_id: 'cs1', definition_id: 'cd3', person_id: 'p3', due_on: day(1), status: 'scheduled', done_at: null, done_by: null },
        { id: 'ca4', household_id: H, schedule_id: 'cs1', definition_id: 'cd1', person_id: 'p2', due_on: day(1), status: 'scheduled', done_at: null, done_by: null },
        { id: 'ca5', household_id: H, schedule_id: 'cs1', definition_id: 'cd2', person_id: 'p1', due_on: day(-1), status: 'scheduled', done_at: null, done_by: null },
        { id: 'ca6', household_id: H, schedule_id: 'cs1', definition_id: 'cd3', person_id: 'p1', due_on: day(3), status: 'scheduled', done_at: null, done_by: null },
    ],
    chore_view_settings: [],
    // Where each person's weather comes from (plant_weather_profile_phase54): none saved, so home
    person_weather: [],
    // The food journal (health_nutrition_journal_phase79): a day of food for the sample person,
    // with targets set, so Today, Food and its totals all have something real to show
    health_settings: [
        {
            person_id: 'p1',
            unit_system: 'imperial',
            share_goals: false,
            targets_hidden: false,
            disclaimer_ack_at: iso(-2),
            target_calories: 2200,
            target_protein_g: 120,
            target_carbs_g: 240,
            target_fat_g: 73,
            target_fiber_g: 30,
            target_sodium_mg: 2300,
            target_water_ml: 2000,
            targets_source: 'manual',
            created_at: iso(-2),
            updated_at: iso(-2),
        },
        // Ana, who shares the one goal she keeps and sets no targets of her own
        {
            person_id: 'p2',
            unit_system: 'imperial',
            share_goals: true,
            targets_hidden: false,
            disclaimer_ack_at: iso(-9),
            target_calories: null,
            target_protein_g: null,
            target_carbs_g: null,
            target_fat_g: null,
            target_fiber_g: null,
            target_sodium_mg: null,
            target_water_ml: null,
            targets_source: null,
            created_at: iso(-9),
            updated_at: iso(-9),
        },
    ],
    food_log_entries: [
        // Ana logs her own breakfast and lunch, so a member's Food tab has
        // something to show and the admin's count covers both people
        {
            id: 'fl5',
            person_id: 'p2',
            day: day(0),
            meal: 'breakfast',
            meal_label: null,
            source: 'usda',
            fdc_id: 170903,
            custom_food_id: null,
            custom_recipe_id: null,
            description: 'Greek yogurt, plain',
            brand: null,
            amount: 1,
            unit: 'cup',
            grams: 245,
            kcal: 150,
            protein_g: 17,
            carbs_g: 8,
            fat_g: 4,
            fiber_g: null,
            sugar_g: 8,
            sat_fat_g: 2.5,
            cholesterol_mg: 10,
            sodium_mg: 80,
            potassium_mg: 300,
            calcium_mg: 260,
            iron_mg: 0.1,
            vitamin_c_mg: null,
            vitamin_a_ug: null,
            vitamin_d_ug: null,
            logged_at: iso(0, 8, 10),
        },
        {
            id: 'fl6',
            person_id: 'p2',
            day: day(0),
            meal: 'lunch',
            meal_label: null,
            source: 'manual',
            fdc_id: null,
            custom_food_id: null,
            custom_recipe_id: null,
            description: 'Chicken salad',
            brand: null,
            amount: 1,
            unit: 'bowl',
            grams: null,
            kcal: 320,
            protein_g: 28,
            carbs_g: 9,
            fat_g: 19,
            fiber_g: 3,
            sugar_g: null,
            sat_fat_g: 3.5,
            cholesterol_mg: 75,
            sodium_mg: 540,
            potassium_mg: null,
            calcium_mg: null,
            iron_mg: null,
            vitamin_c_mg: null,
            vitamin_a_ug: null,
            vitamin_d_ug: null,
            logged_at: iso(0, 12, 40),
        },
        {
            id: 'fl1',
            person_id: 'p1',
            day: day(0),
            meal: 'breakfast',
            meal_label: null,
            source: 'usda',
            fdc_id: 173904,
            custom_food_id: null,
            custom_recipe_id: null,
            description: 'Oats, cooked with water',
            brand: null,
            amount: 1,
            unit: 'cup',
            grams: 234,
            kcal: 166,
            protein_g: 5.9,
            carbs_g: 28.1,
            fat_g: 3.6,
            fiber_g: 4,
            sugar_g: null,
            sat_fat_g: 0.7,
            cholesterol_mg: 0,
            sodium_mg: 9,
            potassium_mg: 164,
            calcium_mg: 21,
            iron_mg: 1.5,
            vitamin_c_mg: null,
            vitamin_a_ug: null,
            vitamin_d_ug: null,
            logged_at: iso(0, 7, 30),
        },
        {
            id: 'fl2',
            person_id: 'p1',
            day: day(0),
            meal: 'breakfast',
            meal_label: null,
            source: 'manual',
            fdc_id: null,
            custom_food_id: null,
            custom_recipe_id: null,
            description: 'Coffee with milk',
            brand: null,
            amount: 1,
            unit: 'mug',
            grams: null,
            kcal: 35,
            protein_g: 2,
            carbs_g: 3,
            fat_g: 1.5,
            fiber_g: null,
            sugar_g: null,
            sat_fat_g: null,
            cholesterol_mg: null,
            sodium_mg: 30,
            potassium_mg: null,
            calcium_mg: null,
            iron_mg: null,
            vitamin_c_mg: null,
            vitamin_a_ug: null,
            vitamin_d_ug: null,
            logged_at: iso(0, 7, 50),
        },
        {
            id: 'fl3',
            person_id: 'p1',
            day: day(0),
            meal: 'lunch',
            meal_label: null,
            source: 'recipe',
            fdc_id: null,
            custom_food_id: null,
            custom_recipe_id: 'cr1',
            description: 'Chili',
            brand: null,
            amount: 1,
            unit: 'serving',
            grams: null,
            kcal: 412,
            protein_g: 28,
            carbs_g: 34,
            fat_g: 17,
            fiber_g: 9,
            sugar_g: null,
            sat_fat_g: 5,
            cholesterol_mg: 62,
            sodium_mg: 690,
            potassium_mg: null,
            calcium_mg: null,
            iron_mg: null,
            vitamin_c_mg: null,
            vitamin_a_ug: null,
            vitamin_d_ug: null,
            logged_at: iso(0, 12, 20),
        },
        {
            id: 'fl4',
            person_id: 'p1',
            day: day(-1),
            meal: 'dinner',
            meal_label: null,
            source: 'custom',
            fdc_id: null,
            custom_food_id: 'cf1',
            custom_recipe_id: null,
            description: 'Morning shake',
            brand: 'Home',
            amount: 1,
            unit: 'glass',
            grams: 350,
            kcal: 305,
            protein_g: 31,
            carbs_g: 24,
            fat_g: 9,
            fiber_g: 4,
            sugar_g: 12,
            sat_fat_g: 2,
            cholesterol_mg: 12,
            sodium_mg: 210,
            potassium_mg: null,
            calcium_mg: null,
            iron_mg: null,
            vitamin_c_mg: null,
            vitamin_a_ug: null,
            vitamin_d_ug: null,
            logged_at: iso(-1, 18, 40),
        },
    ],
    custom_foods: [
        {
            id: 'cf1',
            person_id: 'p1',
            name: 'Morning shake',
            brand: 'Home',
            serving_amount: 1,
            serving_unit: 'glass',
            grams_per_serving: 350,
            kcal: 305,
            protein_g: 31,
            carbs_g: 24,
            fat_g: 9,
            fiber_g: 4,
            sugar_g: 12,
            sat_fat_g: 2,
            cholesterol_mg: 12,
            sodium_mg: 210,
            potassium_mg: null,
            calcium_mg: null,
            iron_mg: null,
            vitamin_c_mg: null,
            vitamin_a_ug: null,
            vitamin_d_ug: null,
            barcode: null,
            created_at: iso(-30),
            updated_at: iso(-30),
        },
    ],
    custom_recipes: [
        {
            id: 'cr1',
            person_id: 'p1',
            name: 'Chili',
            servings: 4,
            notes: 'Better the next day.',
            created_at: iso(-20),
            updated_at: iso(-20),
        },
    ],
    custom_recipe_ingredients: [
        { id: 'cri1', recipe_id: 'cr1', position: 0, name: 'Minced beef', grams: 500, fdc_id: null, custom_food_id: null, per_100g: { kcal: 250, protein: 26, carbs: 0, fat: 15 } },
        { id: 'cri2', recipe_id: 'cr1', position: 1, name: 'Kidney beans', grams: 400, fdc_id: null, custom_food_id: null, per_100g: { kcal: 127, protein: 8.7, carbs: 22.8, fat: 0.5 } },
        { id: 'cri3', recipe_id: 'cr1', position: 2, name: 'Tomatoes', grams: 800, fdc_id: null, custom_food_id: null, per_100g: { kcal: 18, protein: 0.9, carbs: 3.9, fat: 0.2 } },
    ],
    food_favorites: [
        {
            id: 'ff1',
            person_id: 'p1',
            name: 'Morning shake',
            source: 'custom',
            fdc_id: null,
            custom_food_id: 'cf1',
            custom_recipe_id: null,
            default_amount: 1,
            default_unit: 'glass',
            created_at: iso(-20),
        },
    ],
    // Goals and workouts (health_fitness_phase80)
    health_measurements: [
        { id: 'hm1', person_id: 'p1', day: day(-28), weight_kg: 82.4, waist_cm: 92, body_fat_pct: 21, resting_hr: 58, notes: null },
        { id: 'hm2', person_id: 'p1', day: day(-14), weight_kg: 81.2, waist_cm: 91, body_fat_pct: 20.4, resting_hr: 57, notes: null },
        { id: 'hm3', person_id: 'p1', day: day(-2), weight_kg: 80.4, waist_cm: 90, body_fat_pct: 20, resting_hr: 56, notes: null },
    ],
    health_goals: [
        {
            id: 'hg1',
            person_id: 'p1',
            kind: 'weight',
            title: 'Down to 75 kg by spring',
            start_value: 82.4,
            current_value: 80.4,
            target_value: 75,
            target_unit: 'kg',
            target_date: day(120),
            notes: 'Steady, no rush.',
            status: 'active',
            completed_at: null,
            created_at: iso(-30),
        },
        {
            id: 'hg2',
            person_id: 'p2',
            kind: 'habit',
            title: 'Walk every morning',
            start_value: null,
            current_value: null,
            target_value: null,
            target_unit: null,
            target_date: null,
            notes: null,
            status: 'active',
            completed_at: null,
            created_at: iso(-10),
        },
    ],
    household_goals: [
        {
            id: 'hgh1',
            household_id: H,
            title: 'Everyone outside once a week',
            description: 'A walk, a bike ride, the garden — anything out of doors, together or not.',
            target_date: day(60),
            created_by: 'p1',
            archived_at: null,
            created_at: iso(-8),
        },
    ],
    household_goal_members: [
        { goal_id: 'hgh1', person_id: 'p2', joined_at: iso(-7) },
    ],
    workout_routines: [
        {
            id: 'wr1',
            person_id: 'p1',
            name: 'Suggested week (build strength)',
            goal_kind: 'build_strength',
            days_per_week: 3,
            minutes: 45,
            experience: 'beginner',
            equipment: ['dumbbells'],
            source: 'gymfit',
            created_at: iso(-12),
            updated_at: iso(-12),
        },
        // Ana's own routine, so the member's page (?as=member) has her week and not Sam's
        {
            id: 'wr2',
            person_id: 'p2',
            name: 'Two mornings a week',
            goal_kind: 'build_strength',
            days_per_week: 2,
            minutes: 30,
            experience: 'beginner',
            equipment: [],
            source: 'manual',
            created_at: iso(-6),
            updated_at: iso(-6),
        },
    ],
    workout_routine_items: [
        { id: 'wri1', routine_id: 'wr1', day_index: 0, position: 0, exercise_id: 'goblet-squat', exercise_name: 'Goblet squat', sets: 3, reps: 8, rest_seconds: 90, minutes: null, notes: null },
        { id: 'wri2', routine_id: 'wr1', day_index: 0, position: 1, exercise_id: 'bench-press', exercise_name: 'Dumbbell bench press', sets: 3, reps: 8, rest_seconds: 90, minutes: null, notes: null },
        { id: 'wri3', routine_id: 'wr1', day_index: 1, position: 0, exercise_id: 'row', exercise_name: 'Bent-over row', sets: 3, reps: 8, rest_seconds: 90, minutes: null, notes: null },
        { id: 'wri4', routine_id: 'wr2', day_index: 0, position: 0, exercise_id: 'bodyweight-squat', exercise_name: 'Bodyweight squat', sets: 3, reps: 12, rest_seconds: 60, minutes: null, notes: null },
        { id: 'wri5', routine_id: 'wr2', day_index: 1, position: 0, exercise_id: 'walk', exercise_name: 'Brisk walk', sets: null, reps: null, rest_seconds: null, minutes: 20, notes: null },
    ],
    workout_sessions: [
        { id: 'ws1', person_id: 'p1', day: day(-1), name: 'Suggested week — day 1', minutes: 45, felt: 'good', notes: null, routine_id: 'wr1', created_at: iso(-1, 18) },
        { id: 'ws2', person_id: 'p1', day: day(-4), name: 'Walk and stretch', minutes: 30, felt: 'easy', notes: null, routine_id: null, created_at: iso(-4, 7) },
        { id: 'ws3', person_id: 'p2', day: day(-2), name: 'Two mornings a week — day 1', minutes: 30, felt: 'good', notes: null, routine_id: 'wr2', created_at: iso(-2, 7) },
    ],
    workout_sets: [
        { id: 'wst1', session_id: 'ws1', position: 0, exercise_id: 'goblet-squat', exercise_name: 'Goblet squat', sets: 3, reps: 8, weight_kg: 20, duration_seconds: null, distance_m: null },
        { id: 'wst2', session_id: 'ws1', position: 1, exercise_id: 'bench-press', exercise_name: 'Dumbbell bench press', sets: 3, reps: 8, weight_kg: 16, duration_seconds: null, distance_m: null },
        { id: 'wst3', session_id: 'ws3', position: 0, exercise_id: 'bodyweight-squat', exercise_name: 'Bodyweight squat', sets: 3, reps: 12, weight_kg: null, duration_seconds: null, distance_m: null },
    ],
    garden_settings: NO_LOCATION ? [] : [{ household_id: H, zip: '37203', place_label: '37203, Nashville, Tennessee', radius_miles: 25, zone: '7a', lat: 36.15, lon: -86.79, last_frost: '04-13', first_frost: '10-25', frost_estimated: true, updated_at: iso(-10) }],
    garden_crops: ['tomato', 'pepper', 'lettuce', 'garlic', 'onion', 'kale', 'green-beans'].map((crop_key) => ({ household_id: H, crop_key, added_by: 'p1', created_at: iso(-10) })),
    garden_varieties: [
        { id: 'gv1', household_id: H, crop_key: 'tomato', name: 'Pink Berkeley Tie-Dye', notes: 'From the farmers market seed swap', days: 65, wikidata_id: null, created_by: 'p2', created_at: iso(-30) },
    ],
    garden_beds: [
        { id: 'gb1', household_id: H, name: 'Raised bed 1', notes: null, created_at: iso(-60) },
        { id: 'gb2', household_id: H, name: 'Patio pots', notes: null, created_at: iso(-50) },
    ],
    garden_plantings: [
        { id: 'gp1', household_id: H, bed_id: 'gb1', crop_key: 'garlic', variety: 'Music', method: 'direct_sown', planted_on: day(-35), quantity: '40 cloves', harvest_from: day(205), harvest_to: day(235), status: 'growing', harvested_on: null, notes: 'Mulched with straw', created_by: 'p1', created_at: iso(-35) },
        { id: 'gp4', household_id: H, bed_id: 'gb2', crop_key: 'lettuce', variety: 'Buttercrunch', method: 'direct_sown', planted_on: day(-50), quantity: '1 row', harvest_from: day(-3), harvest_to: day(12), status: 'growing', harvested_on: null, notes: null, created_by: 'p2', created_at: iso(-50) },
        { id: 'gp2', household_id: H, bed_id: 'gb1', crop_key: 'kale', variety: 'Lacinato', method: 'transplanted', planted_on: day(-70), quantity: '6 plants', harvest_from: day(-20), harvest_to: day(-5), status: 'growing', harvested_on: null, notes: null, created_by: 'p2', created_at: iso(-70) },
        { id: 'gp3', household_id: H, bed_id: 'gb2', crop_key: 'lettuce', variety: null, method: 'direct_sown', planted_on: day(-80), quantity: null, harvest_from: day(-35), harvest_to: day(-20), status: 'harvested', harvested_on: day(-25), notes: null, created_by: 'p1', created_at: iso(-80) },
    ],
    deal_settings: [{ household_id: H, kroger_location_id: '02600845', kroger_store_label: 'Kroger, 2201 21st Ave S, Nashville' }],
    deal_runs: [{ household_id: H, last_run_at: iso(0, 6), items_checked: 14, sources: ['kroger', 'open_prices'], last_error: null, ad_run_at: iso(0, 6), ad_location_id: '02600845', ad_store_label: 'Kroger, 2201 21st Ave S, Nashville', ad_items: 59, ad_error: null, flipp_run_at: iso(0, 6), flipp_flyers: 2, flipp_items: 10, flipp_error: null }],
    // Flipp flyers (flipp_flyers_phase68): the Weekly ad tab's Flyers near you
    flipp_settings: [{ household_id: H, enabled: true, zip: '37203', merchants: [], updated_at: iso(0, 6) }],
    flipp_store_requests: [
        { id: 'fr1', household_id: H, merchant: 'Food City', note: null, requested_by: 'p1', created_at: iso(-2) },
    ],
    flipp_flyers: [
        { household_id: H, flyer_id: 8249434, merchant: 'Food Lion', merchant_logo: null, thumbnail: photo('#7a2a2a', '#e08070'), valid_from: iso(-4), valid_to: iso(3), item_count: 3, fetched_at: iso(0, 6) },
        { household_id: H, flyer_id: 8239019, merchant: 'Kroger', merchant_logo: null, thumbnail: photo('#2a4a2a', '#90c080'), valid_from: iso(-4), valid_to: iso(2), item_count: 3, fetched_at: iso(0, 6) },
        { household_id: H, flyer_id: 8235736, merchant: 'ALDI', merchant_logo: null, thumbnail: photo('#1a3a6a', '#70a0e0'), valid_from: iso(-4), valid_to: iso(3), item_count: 2, fetched_at: iso(0, 6) },
        { household_id: H, flyer_id: 8250001, merchant: 'Publix', merchant_logo: null, thumbnail: photo('#2a6a3a', '#80d090'), valid_from: iso(-4), valid_to: iso(1), item_count: 2, fetched_at: iso(0, 6) },
    ],
    flipp_items: [
        { household_id: H, item_id: 9001, flyer_id: 8249434, name: 'Tropical Fruit Bowl', brand: null, price_cents: 399, image_url: photo('#a8502a', '#e8a060'), valid_from: iso(-4), valid_to: iso(3) },
        { household_id: H, item_id: 9002, flyer_id: 8249434, name: 'Whole Milk, Gallon', brand: 'Food Lion', price_cents: 249, image_url: null, valid_from: iso(-4), valid_to: iso(3) },
        { household_id: H, item_id: 9003, flyer_id: 8249434, name: 'Sandwich Bread, 20 oz', brand: 'Food Lion', price_cents: 179, image_url: null, valid_from: iso(-4), valid_to: iso(3) },
        { household_id: H, item_id: 9004, flyer_id: 8239019, name: 'Boneless Skinless Chicken Breast, per lb', brand: 'Kroger', price_cents: 199, image_url: photo('#6a5a3a', '#d0b080'), valid_from: iso(-4), valid_to: iso(2) },
        { household_id: H, item_id: 9005, flyer_id: 8239019, name: 'Hass Avocados, 4 ct bag', brand: null, price_cents: 349, image_url: null, valid_from: iso(-4), valid_to: iso(2) },
        { household_id: H, item_id: 9006, flyer_id: 8239019, name: 'Sparkling Water, 12 pk', brand: 'LaCroix', price_cents: 499, image_url: null, valid_from: iso(-4), valid_to: iso(2) },
        { household_id: H, item_id: 9007, flyer_id: 8235736, name: 'Cheddar Cheese Block, 8 oz', brand: 'Happy Farms', price_cents: 189, image_url: null, valid_from: iso(-4), valid_to: iso(3) },
        { household_id: H, item_id: 9008, flyer_id: 8235736, name: 'Frozen Blueberries, 16 oz', brand: "Season's Choice", price_cents: 279, image_url: null, valid_from: iso(-4), valid_to: iso(3) },
        { household_id: H, item_id: 9009, flyer_id: 8250001, name: 'Ribeye Steak, per lb', brand: 'Publix', price_cents: 999, image_url: photo('#6a2a2a', '#d08080'), valid_from: iso(-4), valid_to: iso(1) },
        { household_id: H, item_id: 9010, flyer_id: 8250001, name: 'Orange Juice, 52 oz', brand: 'Publix', price_cents: 349, image_url: null, valid_from: iso(-4), valid_to: iso(1) },
    ],
    weekly_ad_items: [
        { id: 'wa1', household_id: H, product_id: '0001', department: 'Produce', name: 'Fresh Strawberries', brand: null, size: '1 lb', sale_cents: 199, regular_cents: 399, image_url: photo('#a8302a', '#e8705a'), link: 'https://www.kroger.com/search?query=Fresh%20Strawberries' },
        { id: 'wa2', household_id: H, product_id: '0002', department: 'Produce', name: 'Hass Avocados', brand: null, size: '4 ct bag', sale_cents: 349, regular_cents: 499, image_url: null, link: 'https://www.kroger.com/search?query=Hass%20Avocados' },
        { id: 'wa3', household_id: H, product_id: '0003', department: 'Meat & Seafood', name: 'Kroger® Boneless Skinless Chicken Thighs Family Pack', brand: 'Kroger', size: 'per lb', sale_cents: 199, regular_cents: 349, image_url: null, link: 'https://www.kroger.com/search?query=Kroger%C2%AE%20Boneless%20Skinless%20Chicken%20Thighs%20Family%20Pack' },
        { id: 'wa4', household_id: H, product_id: '0004', department: 'Meat & Seafood', name: 'Private Selection® Atlantic Salmon Fillets', brand: 'Private Selection', size: '1 lb', sale_cents: 899, regular_cents: 1199, image_url: null, link: 'https://www.kroger.com/search?query=Private%20Selection%C2%AE%20Atlantic%20Salmon%20Fillets' },
        { id: 'wa5', household_id: H, product_id: '0005', department: 'Dairy & Eggs', name: 'Kroger® Grade A Large Eggs', brand: 'Kroger', size: '12 ct', sale_cents: 249, regular_cents: 329, image_url: null, link: 'https://www.kroger.com/search?query=Kroger%C2%AE%20Grade%20A%20Large%20Eggs' },
        { id: 'wa6', household_id: H, product_id: '0006', department: 'Dairy & Eggs', name: 'Chobani® Greek Yogurt Variety Pack With An Unusually Long Product Name For Testing Wrapping', brand: 'Chobani', size: '12 ct / 5.3 oz', sale_cents: 899, regular_cents: 1199, image_url: null, link: 'https://www.kroger.com/search?query=Chobani%C2%AE%20Greek%20Yogurt%20Variety%20Pack%20With%20An%20Unusually%20Long%20Product%20Name%20For%20Testing%20Wrapping' },
        { id: 'wa7', household_id: H, product_id: '0007', department: 'Pantry', name: 'Barilla® Spaghetti Pasta', brand: 'Barilla', size: '16 oz', sale_cents: 125, regular_cents: 199, image_url: null, link: 'https://www.kroger.com/search?query=Barilla%C2%AE%20Spaghetti%20Pasta' },
        { id: 'wa8', household_id: H, product_id: '0008', department: 'Snacks', name: 'Tostitos® Scoops! Tortilla Chips', brand: 'Tostitos', size: '10 oz', sale_cents: 299, regular_cents: 549, image_url: null, link: 'https://www.kroger.com/search?query=Tostitos%C2%AE%20Scoops!%20Tortilla%20Chips' },
        { id: 'wa9', household_id: H, product_id: '0009', department: 'Frozen', name: 'DiGiorno® Rising Crust Pepperoni Frozen Pizza', brand: 'DiGiorno', size: '27.5 oz', sale_cents: 599, regular_cents: 899, image_url: null, link: 'https://www.kroger.com/search?query=DiGiorno%C2%AE%20Rising%20Crust%20Pepperoni%20Frozen%20Pizza' },
        { id: 'wa10', household_id: H, product_id: '00010', department: 'Pets', name: 'Purina ONE® Chicken & Rice Dry Dog Food', brand: 'Purina ONE', size: '16.5 lb', sale_cents: 2499, regular_cents: 3299, image_url: photo('#3a5a2a', '#a0c080'), link: 'https://www.kroger.com/search?query=Purina%20ONE%C2%AE%20Chicken%20%26%20Rice%20Dry%20Dog%20Food' },
        // The shapes the real Kroger rows have: all caps, long names, unicode, missing link
        { id: 'wa11', household_id: H, product_id: '00011', department: 'Snacks', name: 'CHOCOLATE PKGD CANDY ASST PARTY PK SUB: REESES PIECES, KIT KAT, HERSHEYS MINIATURS, REESES CUPS', brand: null, size: '20 ct / 22.5 oz', sale_cents: 1499, regular_cents: 1599, image_url: photo('#5a2a1a', '#c07050'), link: 'https://www.kroger.com/search?query=CHOCOLATE%20PKGD%20CANDY' },
        { id: 'wa12', household_id: H, product_id: '00012', department: 'Drinks', name: 'BuzzBallz Fruity Faves Cocktails 6‑Pack, 15% ABV – Pink Lemonsqueezy, Grapes Gone Wild', brand: 'BuzzBallz', size: '6 pk / 200 ml', sale_cents: 2199, regular_cents: 2399, image_url: photo('#3a2a5a', '#a080d0'), link: 'https://www.kroger.com/search?query=BuzzBallz' },
        { id: 'wa13', household_id: H, product_id: '00013', department: 'Deli', name: "Land O'Frost Deli Shaved Oven Roasted Turkey", brand: "Land O'Frost", size: '9 oz', sale_cents: 199, regular_cents: 399, image_url: photo('#6a4a2a', '#d0a070'), link: 'https://www.kroger.com/search?query=Land%20O%27Frost' },
        { id: 'wa14', household_id: H, product_id: '00014', department: 'Baby', name: 'Pampers® Swaddlers Size 4 Diapers', brand: 'Pampers', size: '120 ct', sale_cents: 4299, regular_cents: 5299, image_url: null, link: null },
        { id: 'wa15', household_id: H, product_id: '00015', department: 'Frozen', name: 'Gorton’s Crunchy Breaded Frozen Fish Sticks, Whole Fillet Wild-Caught Alaskan Pollock, Family Pack', brand: 'Gorton’s', size: '18.3 oz', sale_cents: 899, regular_cents: 1199, image_url: photo('#2a4a6a', '#70a0d0'), link: 'https://www.kroger.com/search?query=Gortons' },
        // Enough to go past the 48 a page, so Show more is checked too
        ...Array.from({ length: 44 }, (_, i) => {
            const department = i % 3 === 0 ? 'Pantry' : i % 3 === 1 ? 'Snacks' : 'Frozen';
            const names = SALE_FILLERS[department];
            return {
                id: `wa-x${i}`,
                household_id: H,
                product_id: `x${i}`,
                department,
                name: names[Math.floor(i / 3) % names.length],
                brand: null,
                size: SALE_SIZES[i % SALE_SIZES.length],
                sale_cents: 199 + i,
                regular_cents: 399 + i,
                image_url: null,
                link: null,
            };
        }),
    ],
    deal_watches: [{ id: 'dw1', household_id: H, name: 'Coffee', item_key: 'coffee', created_by: 'p1', created_at: iso(-5) }],
    deals: [
        { id: 'de1', household_id: H, item_key: 'milk', item_name: 'Milk', reason: 'list', source: 'kroger', product_name: 'Kroger® 2% Reduced Fat Milk', brand: 'Kroger', size: '1 gal', store_label: 'Kroger, 2201 21st Ave S, Nashville', sale_cents: 279, regular_cents: 349, seen_on: null, link: 'https://www.kroger.com/search?query=milk', found_at: iso(0, 6), branch_id: 'sb1' },
        { id: 'de2', household_id: H, item_key: 'olive oil', item_name: 'Olive oil', reason: 'list', source: 'kroger', product_name: 'Private Selection® Extra Virgin Olive Oil', brand: 'Private Selection', size: '16.9 fl oz', store_label: 'Kroger, 2201 21st Ave S, Nashville', sale_cents: 699, regular_cents: 999, seen_on: null, link: null, found_at: iso(0, 6), branch_id: 'sb1' },
        { id: 'de3', household_id: H, item_key: 'coffee', item_name: 'Coffee', reason: 'pinned', source: 'open_prices', product_name: 'Folgers Classic Roast Ground Coffee', brand: 'Folgers', size: '25.9 oz', store_label: 'Food Lion, Nashville', sale_cents: 1149, regular_cents: 1499, seen_on: day(-4), link: 'https://prices.openfoodfacts.org/products/0025500000466', found_at: iso(0, 6), branch_id: null },
        { id: 'de4', household_id: H, item_key: 'banana', item_name: 'BANANAS', reason: 'usual', source: 'kroger', product_name: 'Fresh Banana', brand: null, size: '1 lb', store_label: 'Kroger, 2201 21st Ave S, Nashville', sale_cents: 49, regular_cents: 62, seen_on: null, link: null, found_at: iso(0, 6), branch_id: 'sb1' },
    ],
    meal_slots: [
        { household_id: H, meal: 'dinner', weekdays: [0, 1, 2, 3, 4, 5, 6] },
        { household_id: H, meal: 'lunch', weekdays: [0, 6] },
    ],
    meal_plan: [
        { id: 'mp1', household_id: H, day: day(0), meal: 'lunch', recipe_id: 'r3', title: 'Weeknight Chicken Fajitas', notes: 'Ana is cooking', created_by: 'p2', created_at: iso(-2) },
        { id: 'mp2', household_id: H, day: day(1), meal: 'dinner', recipe_id: 'r2', title: 'Mushroom Risotto', notes: null, created_by: 'p1', created_at: iso(-2) },
        { id: 'mp3', household_id: H, day: day(2), meal: 'dinner', recipe_id: null, title: 'Pizza night (takeout)', notes: null, created_by: 'p1', created_at: iso(-1) },
        { id: 'mp4', household_id: H, day: day(-1), meal: 'dinner', recipe_id: 'r1', title: 'Braised Short Ribs', notes: null, created_by: 'p1', created_at: iso(-3) },
        { id: 'mp5', household_id: H, day: day(0), meal: 'breakfast', recipe_id: null, title: 'Pancakes', notes: null, created_by: 'p3', created_at: iso(-1) },
    ],
    one_off_chores: [
        { id: 'oo1', household_id: H, title: 'Biscuit: Morning walk', notes: 'Leash is by the door', assigned_to: 'p3', due_on: day(0), status: 'open', created_by: 'p1', done_at: null, done_by: null, pet_routine_id: 'pr1', points: 0, home_task_id: null },
        { id: 'oo2', household_id: H, title: 'Replace the furnace or AC filter', notes: '20x25x1', assigned_to: 'p2', due_on: day(2), status: 'open', created_by: null, done_at: null, done_by: null, pet_routine_id: null, points: 50, home_task_id: 'ht1' },
    ],
    pets: [
        { id: 'pet1', household_id: H, name: 'Biscuit', species: 'dog', notes: 'Allergic to chicken.', owner_id: 'p1' },
        { id: 'pet2', household_id: H, name: 'Luna', species: 'cat', notes: null, owner_id: 'p2' },
    ],
    health_journal: [
        { id: 'hj1', household_id: H, person_id: 'p1', kind: 'episode', occurred_on: day(-11), title: 'Seizure after breakfast', details: 'Lasted about a minute; rested afterwards.', event_id: null, medication_id: null, resolved_at: null, created_by: 'p1' },
        { id: 'hj2', household_id: H, person_id: 'p1', kind: 'question', occurred_on: day(-14), title: 'Ask about the dizzy spells', details: 'Worse when standing up quickly.', event_id: null, medication_id: 'md1', resolved_at: null, created_by: 'p1' },
    ],
    // The morning nudge is on for Philip, who asked for it (health_journal_links)
    health_nudge_settings: [{ person_id: 'p1', morning_nudge: true, updated_at: iso(-2) }],
    pet_conditions: [
        { id: 'pc1', household_id: H, pet_id: 'pet1', name: 'Arthritis', notes: 'Stiff in the mornings', active: true },
    ],
    pet_medications: [
        { id: 'pm1', household_id: H, pet_id: 'pet1', name: 'Carprofen', dose: '25 mg', instructions: 'Give with food', schedule: 'Every morning', active: true },
    ],
    pet_caregivers: [{ pet_id: 'pet1', person_id: 'p2' }],
    pet_routines: [
        { id: 'pr1', household_id: H, pet_id: 'pet1', kind: 'other', title: 'Morning walk', detail: '20 minutes around the block', time_of_day: 'morning', frequency: 'daily', weekdays: null, sort_order: 1, active: true },
        { id: 'pr2', household_id: H, pet_id: 'pet1', kind: 'feed', title: 'Breakfast', detail: '1 cup kibble', time_of_day: 'morning', frequency: 'daily', weekdays: null, sort_order: 2, active: true, pantry_item_id: 'pa7', pantry_amount: 1 },
        { id: 'pr3', household_id: H, pet_id: 'pet1', kind: 'puppy_pads', title: 'Change the pads', detail: null, time_of_day: 'evening', frequency: 'daily', weekdays: null, sort_order: 3, active: true, pantry_item_id: 'pa8', pantry_amount: 2 },
        { id: 'pr4', household_id: H, pet_id: 'pet2', kind: 'medication', title: 'Morning pill', detail: 'With the morning meal', time_of_day: 'morning', frequency: 'daily', weekdays: null, sort_order: 1, active: true },
        { id: 'pr5', household_id: H, pet_id: 'pet2', kind: 'feed', title: 'Canned food', detail: 'Half a can', time_of_day: 'evening', frequency: 'daily', weekdays: null, sort_order: 2, active: true },
    ],
    pet_logs: [
        { id: 'pl1', household_id: H, routine_id: 'pr2', pet_id: 'pet1', kind: 'feed', title: 'Breakfast', done_at: iso(0, 7, 15), done_by: 'p2', logged_on: day(0), note: null },
        { id: 'pl2', household_id: H, routine_id: 'pr4', pet_id: 'pet2', kind: 'medication', title: 'Morning pill', done_at: iso(0, 7, 30), done_by: 'p1', logged_on: day(0), note: null },
    ],
    conversations: [
        { id: 'cv1', kind: 'household', title: null, household_id: H, created_at: iso(-10) },
        { id: 'cv2', kind: 'direct', title: null, household_id: null, created_at: iso(-5) },
    ],
    // Read positions (messaging_plus_phase42): Ana has read up to the last message
    conversation_reads: [
        { conversation_id: 'cv1', person_id: 'p1', last_read_at: iso(0, 15, 11) },
        { conversation_id: 'cv1', person_id: 'p2', last_read_at: iso(0, 15, 11) },
        { conversation_id: 'cv1', person_id: 'p3', last_read_at: iso(0, 15, 6) },
    ],
    messages: [
        { id: 'ms1', conversation_id: 'cv1', sender_id: 'p2', body: 'Who is picking up Sam from practice?', created_at: iso(0, 15), edited_at: null, ...NO_EXTRAS, pinned_at: iso(0, 15, 9), pinned_by: 'p1' },
        { id: 'ms2', conversation_id: 'cv1', sender_id: 'p1', body: 'I can. Leaving work at 5.', created_at: iso(0, 15, 5), edited_at: null, ...NO_EXTRAS, reply_to_id: 'ms1', reactions: { '👍': ['p2'], '❤️': ['p2', 'p3'] } },
        { id: 'ms3', conversation_id: 'cv1', sender_id: 'p2', body: 'Thank you! Also we are out of milk.', created_at: iso(0, 15, 7), edited_at: iso(0, 15, 8), ...NO_EXTRAS },
        { id: 'ms5', conversation_id: 'cv1', sender_id: 'p2', body: 'Making this Sunday', created_at: iso(0, 15, 10), edited_at: null, ...NO_EXTRAS, shared_kind: 'recipe', shared_id: 'r1', shared_household_id: H, shared_title: 'Braised Short Ribs', shared_detail: 'Main course · serves 6' },
        { id: 'ms4', conversation_id: 'cv2', sender_id: 'p2', body: 'Dinner at 6?', created_at: iso(-1, 16), edited_at: null, ...NO_EXTRAS },
    ],
    message_attachments: [],
    medications: [
        { id: 'md1', household_id: H, person_id: 'p1', name: 'Lisinopril', dose: '10 mg', instructions: 'With water', times: ['08:00:00'], days: null, starts_on: day(-30), ends_on: null, supply: 6, refill_at: 7, active: true },
        { id: 'md2', household_id: H, person_id: 'p3', name: 'Amoxicillin', dose: '5 ml', instructions: 'With food', times: ['08:00:00', '20:00:00'], days: null, starts_on: day(-2), ends_on: day(7), supply: null, refill_at: null, active: true },
        { id: 'md3', household_id: H, person_id: 'p1', name: 'Ibuprofen', dose: '200 mg', instructions: null, times: [], days: null, starts_on: day(-30), ends_on: null, supply: 40, refill_at: 10, active: true },
    ],
    allowance_settings: [{ household_id: H, money_on: true, rewards_on: true }],
    points_ledger: [
        { id: 'pl1', household_id: H, person_id: 'p3', amount: 50, kind: 'chore', note: 'Wash dishes', created_at: iso(0, 9) },
        { id: 'pl2', household_id: H, person_id: 'p3', amount: 100, kind: 'chore', note: 'Vacuum living areas', created_at: iso(-1, 17) },
        { id: 'pl3', household_id: H, person_id: 'p2', amount: 200, kind: 'bonus', note: 'Helped with the garage', created_at: iso(-2, 15) },
        { id: 'pl4', household_id: H, person_id: 'p3', amount: -500, kind: 'payout', note: 'Cash, Friday', created_at: iso(-3, 18) },
    ],
    rewards: [
        { id: 'rw1', household_id: H, title: 'Movie night pick', description: 'Choose the family movie', cost: 300, active: true },
        { id: 'rw2', household_id: H, title: 'Later bedtime', description: '30 minutes, on a weekend', cost: 500, active: true },
    ],
    reward_requests: [
        { id: 'rq1', household_id: H, reward_title: 'Movie night pick', cost: 300, person_id: 'p3', status: 'requested', requested_by: 'p1', requested_at: iso(0, 10), decided_at: null },
    ],
    medication_caregivers: [{ person_id: 'p3', caregiver_id: 'p2' }],
    // Home maintenance (home_maintenance_phase50)
    home_tasks: [
        { id: 'ht1', household_id: H, title: 'Replace the furnace or AC filter', notes: '20x25x1', category: 'Heating and cooling', every_months: 3, repeat_from: 'done', next_due: day(2), lead_days: 3, assigned_to: 'p2', points: 50, minutes: 10, library_key: 'hvac-filter', active: true, last_done_on: day(-88), open_chore_id: 'oo2' },
        { id: 'ht2', household_id: H, title: 'Test the smoke and carbon monoxide alarms', notes: null, category: 'Safety', every_months: 1, repeat_from: 'done', next_due: day(-4), lead_days: 3, assigned_to: null, points: 0, minutes: 10, library_key: 'alarm-test', active: true, last_done_on: day(-34), open_chore_id: null },
        { id: 'ht3', household_id: H, title: 'Clean the gutters', notes: 'Ladder is in the garage', category: 'Outside', every_months: 6, repeat_from: 'schedule', next_due: day(150), lead_days: 7, assigned_to: 'p1', points: 0, minutes: 90, library_key: 'gutters', active: true, last_done_on: day(-30), open_chore_id: null },
        { id: 'ht4', household_id: H, title: 'Flush the water heater', notes: null, category: 'Plumbing', every_months: 12, repeat_from: 'done', next_due: day(20), lead_days: 3, assigned_to: 'p1', points: 0, minutes: 60, library_key: 'water-heater', active: true, last_done_on: null, open_chore_id: null },
    ],
    home_task_log: [
        { id: 'hl1', household_id: H, task_id: 'ht1', done_on: day(-88), done_by: 'p2', note: 'Filtrete 1500', cost_cents: 1899, created_at: iso(-88) },
        { id: 'hl2', household_id: H, task_id: 'ht2', done_on: day(-34), done_by: 'p1', note: null, cost_cents: null, created_at: iso(-34) },
        { id: 'hl3', household_id: H, task_id: 'ht3', done_on: day(-30), done_by: 'p1', note: 'Downspout by the porch was blocked', cost_cents: null, created_at: iso(-30) },
    ],
    // Houseplants (houseplants_phase51)
    houseplants: [
        { id: 'hp1', household_id: H, nickname: 'Dowie', scientific_name: 'Cattleya dowiana', authorship: 'Bateman & Rchb.f.', rank: 'species', common_name: "Dow's Cattleya", cultivar: null, inat_id: 128931, gbif_key: 2803434, classification: [{ rank: 'kingdom', name: 'Plantae' }, { rank: 'phylum', name: 'Tracheophyta' }, { rank: 'subphylum', name: 'Angiospermae' }, { rank: 'class', name: 'Liliopsida' }, { rank: 'order', name: 'Asparagales' }, { rank: 'family', name: 'Orchidaceae' }, { rank: 'subfamily', name: 'Epidendroideae' }, { rank: 'tribe', name: 'Epidendreae' }, { rank: 'subtribe', name: 'Laeliinae' }, { rank: 'genus', name: 'Cattleya' }, { rank: 'species', name: 'Cattleya dowiana' }], care_key: 'cattleya', room: 'Sunroom', light_spot: 'bright_indirect', pot: '5 in clay, bark', acquired_on: day(-400), photo_url: null, photo_credit: null, notes: 'Flowered last August.', status: 'growing', cover_photo_id: 'php2', created_at: iso(-400) },
        { id: 'hp2', household_id: H, nickname: null, scientific_name: 'Monstera deliciosa', authorship: 'Liebm.', rank: 'species', common_name: 'Swiss cheese plant', cultivar: 'Thai Constellation', inat_id: 50659, gbif_key: 2868323, classification: [{ rank: 'kingdom', name: 'Plantae' }, { rank: 'phylum', name: 'Tracheophyta' }, { rank: 'subphylum', name: 'Angiospermae' }, { rank: 'class', name: 'Liliopsida' }, { rank: 'order', name: 'Alismatales' }, { rank: 'family', name: 'Araceae' }, { rank: 'subfamily', name: 'Monsteroideae' }, { rank: 'tribe', name: 'Monstereae' }, { rank: 'genus', name: 'Monstera' }, { rank: 'species', name: 'Monstera deliciosa' }], care_key: 'monstera', room: 'Living room', light_spot: 'medium', pot: '10 in plastic', acquired_on: day(-200), photo_url: null, photo_credit: null, notes: null, status: 'growing', cover_photo_id: null, created_at: iso(-200) },
        { id: 'hp3', household_id: H, nickname: 'Kitchen pothos', scientific_name: 'Epipremnum aureum', authorship: '(Linden & André) G.S.Bunting', rank: 'species', common_name: 'Golden pothos', cultivar: null, inat_id: 167876, gbif_key: 2868328, classification: [{ rank: 'kingdom', name: 'Plantae' }, { rank: 'phylum', name: 'Tracheophyta' }, { rank: 'subphylum', name: 'Angiospermae' }, { rank: 'class', name: 'Liliopsida' }, { rank: 'order', name: 'Alismatales' }, { rank: 'family', name: 'Araceae' }, { rank: 'subfamily', name: 'Monsteroideae' }, { rank: 'tribe', name: 'Monstereae' }, { rank: 'genus', name: 'Epipremnum' }, { rank: 'species', name: 'Epipremnum aureum' }], care_key: 'pothos', room: 'Kitchen', light_spot: 'low', pot: null, acquired_on: null, photo_url: null, photo_credit: null, notes: null, status: 'growing', cover_photo_id: null, created_at: iso(-90) },
    ],
    houseplant_care: [
        { id: 'hc1', household_id: H, plant_id: 'hp1', kind: 'water', label: null, every_days: 7, winter_slower: true, next_due: day(0), assigned_to: 'p2', notes: null, active: true },
        { id: 'hc2', household_id: H, plant_id: 'hp1', kind: 'fertilize', label: null, every_days: 14, winter_slower: true, next_due: day(5), assigned_to: 'p2', notes: null, active: true },
        { id: 'hc3', household_id: H, plant_id: 'hp2', kind: 'water', label: null, every_days: 9, winter_slower: true, next_due: day(-2), assigned_to: 'p1', notes: null, active: true },
        { id: 'hc4', household_id: H, plant_id: 'hp2', kind: 'clean', label: null, every_days: 30, winter_slower: false, next_due: day(12), assigned_to: null, notes: null, active: true },
        { id: 'hc5', household_id: H, plant_id: 'hp3', kind: 'water', label: null, every_days: 8, winter_slower: true, next_due: day(3), assigned_to: null, notes: null, active: true },
    ],
    // The household's own photos (plant_photos_phase53)
    houseplant_photos: [
        { id: 'php1', household_id: H, plant_id: 'hp1', storage_path: 'h1/hp1/a.jpg', taken_on: day(-120), caption: 'Just repotted into bark', created_by: 'p1', created_at: iso(-120) },
        { id: 'php2', household_id: H, plant_id: 'hp1', storage_path: 'h1/hp1/b.jpg', taken_on: day(-9), caption: 'First sheath of the year', created_by: 'p2', created_at: iso(-9) },
    ],
    houseplant_log: [
        { id: 'hpl1', household_id: H, plant_id: 'hp1', care_id: 'hc1', kind: 'water', done_on: day(-7), done_by: 'p2', note: null, created_at: iso(-7) },
        { id: 'hpl2', household_id: H, plant_id: 'hp1', care_id: null, kind: 'note', done_on: day(-20), done_by: 'p1', note: 'New root tip on the left side', created_at: iso(-20) },
        { id: 'hpl3', household_id: H, plant_id: 'hp2', care_id: 'hc3', kind: 'water', done_on: day(-11), done_by: 'p1', note: null, created_at: iso(-11) },
    ],
    notifications: [
        { id: 'n0', person_id: 'p1', household_id: H, kind: 'budget_due', title: 'Internet is due Friday', body: 'Your share is $37.50.', created_at: iso(0, 7), read_at: null, conversation_id: null, recipe_id: null },
        { id: 'n1', person_id: 'p1', household_id: H, title: '2 new messages in Household · McDavid-Hodder', body: 'Ana: Thank you! Also we are out of milk.', created_at: iso(0, 15, 7), read_at: null, conversation_id: 'cv1', recipe_id: null },
        { id: 'n2', person_id: 'p1', household_id: H, title: 'Ana commented on Braised Short Ribs', body: 'Ana: Added a strip of orange peel…', created_at: iso(-2), read_at: null, conversation_id: null, recipe_id: 'r1' },
        { id: 'n3', person_id: 'p1', household_id: H, title: 'Your chore schedule was approved', body: 'Starts this week.', created_at: iso(-3), read_at: iso(-3), conversation_id: null, recipe_id: null },
    ],
    household_roles: [
        { id: 'ro1', household_id: H, name: 'Host', permissions: ['manage_household', 'manage_members', 'manage_roles', 'manage_calendar', 'manage_content'], is_system: true, system_key: 'host' },
        { id: 'ro2', household_id: H, name: 'Manager', permissions: ['manage_members', 'manage_calendar', 'manage_content'], is_system: true, system_key: 'manager' },
        { id: 'ro3', household_id: H, name: 'Member', permissions: [], is_system: true, system_key: 'member' },
    ],
    household_invitations: [
        { id: 'inv1', household_id: H, email: 'joan.hollis@example.com', role_id: 'ro3', expires_at: iso(6) },
    ],
};

const rpcs: Record<string, (args: Row) => unknown> = {
    // Offers and price history (offers build, parts 2 and 3)
    add_offer_to_list: () => 'i2',
    delete_household_offer: () => null,
    delete_flyer_upload: () => 2,
    set_offer_settings: () => null,
    set_count_in_totals: (args) => {
        tables.offer_settings[0].count_in_totals = Boolean(args.count_input);
        return null;
    },
    review_household_price: () => null,
    price_changes: () => [
        { observation_id: 31, item_key: 'strawberry', product_name: 'Strawberries', store_name: 'Kroger', unit: 'lb', kind: 'offer', source: 'manual', previous_cents: 299, price_cents: 199, change_cents: -100, change_percent: -33.4, previous_on: day(-9), observed_on: day(-2), real_drop: true },
        { observation_id: 32, item_key: 'olive oil', product_name: 'Olive oil', store_name: 'Costco', unit: '1 l', kind: 'purchase', source: 'list', previous_cents: 1149, price_cents: 1249, change_cents: 100, change_percent: 8.7, previous_on: day(-40), observed_on: day(-12), real_drop: false },
    ],
    purchase_trends: () => [
        { item_key: 'milk', item_name: 'Milk', times_bought: 6, first_bought: day(-45), last_bought: day(-7), average_gap_days: 7.6, next_likely: day(1), usual_store_id: 's3', window_days: 90 },
        { item_key: 'paper towel', item_name: 'Paper towels', times_bought: 3, first_bought: day(-80), last_bought: day(-30), average_gap_days: 25, next_likely: day(-5), usual_store_id: 's1', window_days: 90 },
    ],
    item_price_history: () => [
        { observation_id: 21, observed_on: day(-60), kind: 'offer', source: 'manual', store_name: 'Kroger', unit: 'each', price_cents: 1099, previous_cents: null, change_cents: null, change_percent: null, real_drop: false, quality: 'ok', quality_reason: null },
        { observation_id: 22, observed_on: day(-40), kind: 'purchase', source: 'list', store_name: 'Costco', unit: 'each', price_cents: 1149, previous_cents: null, change_cents: null, change_percent: null, real_drop: false, quality: 'ok', quality_reason: null },
        { observation_id: 23, observed_on: day(-25), kind: 'offer', source: 'manual', store_name: 'Kroger', unit: 'each', price_cents: 1249, previous_cents: 1099, change_cents: 150, change_percent: 13.6, real_drop: false, quality: 'ok', quality_reason: null },
        { observation_id: 24, observed_on: day(-12), kind: 'purchase', source: 'list', store_name: 'Costco', unit: 'each', price_cents: 1249, previous_cents: 1149, change_cents: 100, change_percent: 8.7, real_drop: false, quality: 'ok', quality_reason: null },
        { observation_id: 25, observed_on: day(0), kind: 'offer', source: 'manual', store_name: 'Kroger', unit: 'each', price_cents: 999, previous_cents: 1249, change_cents: -250, change_percent: -20, real_drop: true, quality: 'ok', quality_reason: null },
        { observation_id: 26, observed_on: day(-3), kind: 'purchase', source: 'list', store_name: 'Costco', unit: 'each', price_cents: 3999, previous_cents: null, change_cents: null, change_percent: null, real_drop: false, quality: 'held', quality_reason: '220% from 1249 cents within 30 days' },
    ],
    // The first-run welcome (?newuser=1): creating a household puts the sample
    // household back, so the smoke walk lands on a real one instead of /h/null
    create_household: (args) => {
        if (tables.households.length === 0) {
            tables.households.push({ id: H, name: String(args.household_name ?? 'The New House'), created_at: day(-3) });
            // The SQL creates the person's own record with the household, and a
            // membership. Without it the app's person id is missing and every
            // tile that needs it reads as a failure (?newuser=1's first run).
            if (!tables.people.some((row) => row.user_id === NEW_USER_ACCOUNT.id)) {
                tables.people.push({ id: 'pnew', user_id: NEW_USER_ACCOUNT.id, display_name: 'Priya', handle: 'vr-0f0f0f0f' });
            }
        }
        return H;
    },
    // Flipp flyers: turning it on, and the function's own bulk replace
    set_flipp_settings: () => null,
    replace_household_flipp: () => ({ flyers: 2, items: 6 }),
    set_flipp_stores: () => null,
    request_flipp_store: () => null,
    // The health journal's whose-journal picker: the signed-in person, and whoever
    // else may open a journal (the Host manages Ana; Ana is Sam's caregiver)
    health_journal_people: () =>
        AS_MEMBER
            ? [
                  { person_id: 'p2', display_name: 'Ana', is_me: true, can_edit: true, morning_nudge: false },
                  { person_id: 'p3', display_name: 'Sam', is_me: false, can_edit: false, morning_nudge: false },
              ]
            : [
                  { person_id: 'p1', display_name: 'Philip', is_me: true, can_edit: true, morning_nudge: true },
                  { person_id: 'p2', display_name: 'Ana', is_me: false, can_edit: true, morning_nudge: false },
              ],
    set_health_morning_nudge: () => null,
    // The overview's setup guide: half done, so the checks see it
    // A household made a moment ago (?newuser=1) has done none of it, so the
    // guide opens as a new Host first sees it: every step waiting, 0 of 6.
    setup_progress: () =>
        NEW_USER
            ? { dismissed: false, people: false, diets: false, store: false, garden: false, calendar: false, push: false }
            : { dismissed: false, people: true, diets: true, store: true, garden: false, calendar: false, push: false },
    dismiss_setup: () => null,
    // The platform admin dashboard (admin_dashboard_phase9): the sample account is an
    // admin so the pages can be checked; metadata only, as in the real functions.
    // A brand-new account is never a platform admin: the sample's admin is the
    // household's own Host
    is_platform_admin: () => !NOT_ADMIN && !NEW_USER,
    // The admin Prices page (price_observations_phase83, store_usage_phase85): totals
    // only, every household group already 10 or more, as the real functions answer.
    admin_analytics_status: () => ({
        min_households: 10,
        hold_change_percent: 60,
        hold_window_days: 30,
        drop_percent: 10,
        drop_window_days: 30,
        observation_months: 24,
        observations: 18240,
        history_rows: 17950,
        waiting: 4,
        rebuilds_waiting: 0,
        held_for_admin: 1,
        oldest_observation: day(-200),
    }),
    admin_offer_sources: () => [
        { source: 'flyer_upload', suppressed: false, last_run_at: `${day(-1)}T14:02:00Z`, last_finished_at: `${day(-1)}T14:02:03Z`, last_offers_found: 12, last_error: null, runs_7d: 31, failed_7d: 1, households_7d: 14, offers_current: 208 },
        { source: 'licensed', suppressed: false, last_run_at: null, last_finished_at: null, last_offers_found: null, last_error: null, runs_7d: 0, failed_7d: 0, households_7d: null, offers_current: 0 },
        { source: 'manual', suppressed: true, last_run_at: null, last_finished_at: null, last_offers_found: null, last_error: null, runs_7d: 0, failed_7d: 0, households_7d: null, offers_current: 0 },
    ],
    // The admin Sources page (data_sources_phase87): the register, as the function
    // answers it. Two rows are unapproved, so the check sees that state too.
    admin_data_sources: () => [
        {
            key: 'osm', kind: 'store_locator', label: 'Stores near you', provider: 'OpenStreetMap (Overpass API)',
            used_for: 'Shopping > Our stores: the stores within the household\u2019s radius.',
            license: 'ODbL 1.0 (OpenStreetMap contributors)', license_url: 'https://www.openstreetmap.org/copyright',
            attribution_text: '© OpenStreetMap contributors', attribution_url: 'https://www.openstreetmap.org/copyright',
            caching_max_days: null,
            display_rules: 'Attribution is printed under every store result.',
            leaves_veldrune: 'The household\u2019s ZIP or a typed place, and the search radius.',
            requires_key: false, secret_names: [], paid: false, approved: true, approved_on: day(-5), notes: null,
            last_run_at: null, last_finished_at: null, last_offers_found: null, last_error: null,
            runs_7d: 0, failed_7d: 0, households_7d: null, households_suppressed: false, offers_current: 0,
            areas_kept: 3, last_fetched_at: `${day(-2)}T14:02:00Z`,
        },
        {
            key: 'nominatim', kind: 'geocode', label: 'ZIP and place lookup', provider: 'OpenStreetMap (Nominatim)',
            used_for: 'Turning the household\u2019s ZIP into a point.',
            license: 'ODbL 1.0 (OpenStreetMap contributors)', license_url: 'https://www.openstreetmap.org/copyright',
            attribution_text: '© OpenStreetMap contributors', attribution_url: 'https://www.openstreetmap.org/copyright',
            caching_max_days: null, display_rules: 'The credit sits with the store list that uses the point.',
            leaves_veldrune: 'A ZIP code, or a city and state.',
            requires_key: false, secret_names: [], paid: false, approved: true, approved_on: day(-5), notes: null,
            last_run_at: null, last_finished_at: null, last_offers_found: null, last_error: null,
            runs_7d: 0, failed_7d: 0, households_7d: null, households_suppressed: false, offers_current: 0,
            areas_kept: null, last_fetched_at: null,
        },
        {
            key: 'flyer_upload', kind: 'offers', label: 'From a flyer', provider: 'Veldrune (read on the member\u2019s phone)',
            used_for: 'Shopping > Offers: the prices a member ticks after their phone reads a flyer.',
            license: 'Veldrune\u2019s own data', license_url: null, attribution_text: null, attribution_url: null,
            caching_max_days: null, display_rules: 'Shown to the household that read the flyer, and to nobody else.',
            leaves_veldrune: 'Nothing: the photo is read on the phone.',
            requires_key: false, secret_names: [], paid: false, approved: true, approved_on: day(-2), notes: null,
            last_run_at: `${day(-1)}T14:02:00Z`, last_finished_at: `${day(-1)}T14:02:03Z`, last_offers_found: 12, last_error: null,
            runs_7d: 31, failed_7d: 1, households_7d: 14, households_suppressed: false, offers_current: 208,
            areas_kept: null, last_fetched_at: null,
        },
        {
            key: 'licensed', kind: 'offers', label: 'Store feed', provider: 'A licensed store feed (not chosen yet)',
            used_for: 'Shopping > Offers: prices from a partner feed, once one is approved.',
            license: 'Not chosen yet', license_url: null, attribution_text: null, attribution_url: null,
            caching_max_days: null, display_rules: 'Whatever the chosen feed\u2019s terms require.',
            leaves_veldrune: 'Not known until a feed is chosen.',
            requires_key: true, secret_names: ['LICENSED_OFFERS_KEY'], paid: true, approved: false, approved_on: null,
            notes: 'A stub: stays off until a feed is approved and its key is set.',
            last_run_at: null, last_finished_at: null, last_offers_found: null, last_error: null,
            runs_7d: 0, failed_7d: 0, households_7d: null, households_suppressed: false, offers_current: 0,
            areas_kept: null, last_fetched_at: null,
        },
        {
            key: 'flipp', kind: 'deals', label: 'Store flyers', provider: 'Flipp',
            used_for: 'Shopping > Weekly ad and Deals: the flyers of the chains near the household.',
            license: 'Not confirmed in writing', license_url: 'https://flipp.com/',
            attribution_text: null, attribution_url: null, caching_max_days: null,
            display_rules: 'Thumbnails and item cutouts are Flipp\u2019s own URLs and are not rehosted.',
            leaves_veldrune: 'The household\u2019s ZIP.',
            requires_key: false, secret_names: [], paid: false, approved: false, approved_on: null,
            notes: 'Flagged: Flipp\u2019s terms have not been confirmed, so nothing new is built on it.',
            last_run_at: `${day(-1)}T12:05:00Z`, last_finished_at: `${day(-1)}T12:05:04Z`, last_offers_found: 0, last_error: null,
            runs_7d: 7, failed_7d: 0, households_7d: null, households_suppressed: true, offers_current: 0,
            areas_kept: null, last_fetched_at: null,
        },
    ],
    admin_held_prices: () => [
        { observation_id: 91, observed_on: day(-1), source: 'flyer_upload', store_name: 'Food Lion', product_name: 'Large eggs', unit: 'dozen', price_cents: 873, previous_cents: 349, quality_reason: '150% from 349 cents within 30 days' },
    ],
    admin_review_price: () => null,
    // One row carrying each analyst view's own columns, matching the four
    // ANALYST_DOWNLOADS names so every CSV download has its columns filled.
    admin_analyst_export: (args) => {
        const dataset = String(args.dataset_input);
        const rows =
            dataset === 'offer_facts'
                ? [{ source: 'flyer_upload', store_name: 'Food Lion', branch_city: 'Nashville', branch_state: 'TN', branch_postal_code: '37203', product_name: 'Large eggs, 12 ct', item_key: 'large egg', price_cents: 299, unit: 'dozen', starts_on: day(-2), ends_on: day(5), seen_on: day(-1) }]
                : dataset === 'store_usage_weekly'
                  ? [{ week_start: day(-10), store_name: 'Aldi', department: 'Produce', households: 19, purchases: 42 }]
                  : dataset === 'price_trends_weekly'
                    ? [{ week_start: day(-10), store_name: 'Kroger', item_key: 'large egg', unit: 'dozen', from_households: false, households: null, prices: 19, low_cents: 279, median_cents: 299, high_cents: 349, real_drops: 2 }]
                    : [{ observed_on: day(-1), source: 'flyer_upload', store_name: 'Food Lion', branch_city: 'Nashville', branch_state: 'TN', branch_postal_code: '37203', item_key: 'large egg', product_name: 'Large eggs, 12 ct', unit: 'dozen', price_cents: 299, quality: 'ok' }];
        return { capped: false, rows };
    },
    admin_analytics_runs: () => [
        { id: 3, job: 'store-usage', started_at: `${day(-3)}T05:00:00Z`, finished_at: `${day(-3)}T05:00:02Z`, rows_read: 1840, rows_written: 46, rows_held: 0, error: null, detail: { groups_hidden: 9, min_households: 10 } },
        { id: 2, job: 'price-history', started_at: `${day(0)}T13:25:00Z`, finished_at: `${day(0)}T13:25:00.4Z`, rows_read: 120, rows_written: 118, rows_held: 2, error: null, detail: null },
        { id: 1, job: 'offers-retention', started_at: `${day(0)}T03:50:00Z`, finished_at: `${day(0)}T03:50:01Z`, rows_read: 0, rows_written: 7, rows_held: 0, error: null, detail: { offers_removed: 6, flyers_removed: 1 } },
    ],
    admin_price_trends: () => [
        { store_name: 'Kroger', item_key: 'large egg', unit: 'dozen', observations: 64, households: 0, first_cents: 349, last_cents: 299, low_cents: 279, high_cents: 349, change_percent: -14.3, real_drops: 2, first_seen: day(-80), last_seen: day(-2) },
        { store_name: 'Aldi', item_key: 'milk', unit: 'gal', observations: 41, households: 13, first_cents: 329, last_cents: 359, low_cents: 319, high_cents: 359, change_percent: 9.1, real_drops: 0, first_seen: day(-85), last_seen: day(-4) },
    ],
    admin_store_usage: () => {
        const monday = (weeksBack: number) => {
            const d = new Date();
            d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * weeksBack);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };
        const rows: Row[] = [];
        [
            ['Aldi', [22, 19, 24]],
            ['Kroger', [18, 21, 17]],
            ['Food Lion', [null, 11, 12]],
        ].forEach(([store, counts]) => {
            (counts as (number | null)[]).forEach((households, i) => {
                if (households === null) return;
                const week_start = monday(3 - i);
                rows.push({ week_start, store_name: store, department: 'All kinds', households, purchases: households * 6 });
                rows.push({ week_start, store_name: store, department: 'Produce', households: Math.max(10, households - 3), purchases: households * 2 });
                if (households >= 15) rows.push({ week_start, store_name: store, department: 'Dairy & Eggs', households: households - 5, purchases: households });
            });
        });
        return rows;
    },
    // The health build's totals (health_sharing_export_phase81): counts only.
    // Counted from the sample rows, so both people's health data shows here
    // exactly as admin_health_counts() counts it; the sample is one household.
    admin_health_counts: () => {
        const lastWeek = day(-6);
        const inWeek = (row: Row) => String(row.day) >= lastWeek;
        return {
            people_tracking: tables.health_settings.length,
            goals_active: tables.health_goals.filter((goal) => goal.status === 'active').length,
            households_with_health: 1,
            sessions_7d: tables.workout_sessions.filter(inWeek).length,
            food_entries_7d: tables.food_log_entries.filter(inWeek).length,
            measurements_7d: tables.health_measurements.filter(inWeek).length,
        };
    },
    admin_overview: () => [
        {
            accounts: 5,
            households: 1,
            open_issues: 1,
            failed_syncs: 2,
            recent_signups: [{ email: 'priya.raman@example.com', created_at: iso(-1) }],
        },
    ],
    admin_users: () => [
        {
            user_id: 'u1',
            email: 'philip@example.com',
            display_name: 'Philip',
            // The day the sample household was created; he has been its Host from then
            created_at: '2026-01-01T12:00:00Z',
            last_sign_in_at: iso(0, 2),
            confirmed: true,
            disabled: false,
            households: [{ id: H, name: 'The Hollis House', role: 'Host', person_id: 'p1' }],
        },
        {
            user_id: 'u2',
            email: 'joan.hollis@example.com',
            display_name: 'Joan Hollis',
            created_at: iso(-3),
            last_sign_in_at: null,
            confirmed: false,
            disabled: false,
            households: [],
        },
        {
            user_id: 'u3',
            email: 'closed.account@example.com',
            display_name: 'Closed account',
            created_at: iso(-40),
            last_sign_in_at: iso(-9),
            confirmed: true,
            disabled: true,
            // Closed: close_my_account() ends their memberships, so none is listed
            households: [],
        },
    ],
    admin_household_members: () => [
        {
            membership_id: 'mb1',
            person_id: 'p1',
            display_name: 'Philip',
            email: 'philip@example.com',
            role_id: 'ro1',
            role_name: 'Host',
            has_login: true,
            started_on: '2026-01-01',
        },
        {
            membership_id: 'mb2',
            person_id: 'p2',
            display_name: 'Ana',
            email: 'ana@example.com',
            role_id: 'ro2',
            role_name: 'Manager',
            has_login: true,
            // The day the sample timeline says she joined The Hollis House
            started_on: day(-39),
        },
        {
            membership_id: 'mb3',
            person_id: 'p3',
            display_name: 'Sam',
            email: null,
            role_id: 'ro3',
            role_name: 'Member',
            has_login: false,
            started_on: '2026-01-01',
        },
    ],
    admin_household_roles: () => [
        { id: 'ro1', name: 'Host' },
        { id: 'ro2', name: 'Manager' },
        { id: 'ro3', name: 'Member' },
    ],
    admin_issues: () => [
        {
            id: 'is1',
            title: 'Shopping total is wrong',
            description: 'The total under the list doubled after I ticked one item.',
            category: 'bug',
            status: 'open',
            created_at: iso(-1),
            updated_at: iso(-1),
            reporter_name: 'Ana',
            reporter_email: 'ana@example.com',
            household_name: 'The Hollis House',
            event_count: 1,
            reopened_at: iso(-1),
        },
    ],
    admin_issue_events: () => [
        {
            id: 'ie1',
            kind: 'note',
            body: 'Sounds like the coupon line. Asking Ana for the receipt total.',
            status: null,
            admin_email: 'philip@example.com',
            created_at: iso(-1),
            delivery: null,
            delivery_at: null,
        },
        {
            id: 'ie2',
            kind: 'reply',
            body: 'Thank you for telling us — we can see what you described and we are looking into it.',
            status: null,
            admin_email: 'philip@example.com',
            created_at: iso(-1),
            delivery: 'sent',
            delivery_at: iso(-1),
        },
    ],
    admin_support_templates: () => [
        {
            id: 'st1',
            name: 'Bug acknowledged',
            body: 'Thank you for telling us — we can see what you described and we are looking into it.',
            updated_at: iso(-9),
        },
        {
            id: 'st2',
            name: 'Fix shipped',
            body: 'This is fixed and live now. Reload Veldrune and the problem should be gone.',
            updated_at: iso(-9),
        },
        {
            id: 'st3',
            name: 'Need more details',
            body: 'Thanks for the report. Could you tell us a little more so we can find it?',
            updated_at: iso(-9),
        },
        {
            id: 'st4',
            name: 'Calendar reconnect steps',
            body: 'Open Veldrune, go to Calendar and choose Reconnect, then allow calendar access.',
            updated_at: iso(-9),
        },
        {
            id: 'st5',
            name: 'Account locked',
            body: "We have re-enabled sign-in for your account. Sign in with your usual email and password.",
            updated_at: iso(-9),
        },
    ],
    admin_save_support_template: () => 'st1',
    admin_invitations: () => [
        {
            id: 'inv1',
            household_id: H,
            household_name: 'The Hollis House',
            email: 'cousin@example.com',
            role_name: 'Member',
            status: 'pending',
            invited_by_name: 'Philip',
            created_at: iso(-2),
            expires_at: iso(5),
        },
    ],
    admin_cancel_invitation: () => null,
    admin_role_permissions: () => ['manage_household', 'manage_members', 'manage_calendar', 'manage_content'],
    admin_set_role_permissions: () => ['manage_household', 'manage_members', 'manage_calendar', 'manage_content'],
    admin_google_disconnect: () => 1,
    admin_schedule_preview: () => ({ shopping_checked: 2, chores_scheduled: 3, chores_pushed: 1, pet_care_today: 2 }),
    admin_reset_schedules: () => ({ shopping_checked: 2, chores_scheduled: 3, chores_pushed: 1, pet_care_today: 2 }),
    admin_user_timeline: () => [
        { kind: 'account', at: iso(-40), title: 'Signed up', detail: 'ana@example.com' },
        { kind: 'household', at: iso(-39), title: 'Joined The Hollis House', detail: 'Manager' },
        { kind: 'support', at: iso(-1), title: 'Reported: Shopping total is wrong', detail: 'open · bug' },
    ],
    admin_export_user: () => ({ account: { email: 'ana@example.com' }, households: [] }),
    admin_close_account: () => ({ households: [] }),
    admin_broadcast_audience: () => 4,
    admin_broadcast: () => 4,
    my_email_notices: () => false,
    set_email_notices: () => true,
    my_support_digest: () => true,
    set_support_digest: () => true,
    admin_send_support_digest: () => ({ bell: 1, email: true }),
    admin_support_digest_status: () => [
        {
            last_run_at: iso(-1),
            last_run_by: 'System',
            last_bell: 4,
            last_manual: false,
            weekly_day: 1,
            weekly_run_at: iso(-3),
            weekly_run_by: 'System',
            weekly_resolved: 2,
            weekly_bell: 2,
            next_daily_at: iso(0, 4),
            next_weekly_at: iso(1, 4),
            last_email_at: iso(-1),
            last_email_kind: 'digest',
            last_email_to: 'admin@example.com',
            last_email_status: 'delivered',
            last_email_detail: 'Support: 4 reports waiting',
        },
    ],
    admin_support_digest_preview: () => [
        { waiting: 4, title: 'Support: 4 reports waiting', body: '4 reports are waiting: Shopping total is wrong; Card charged twice.' },
    ],
    admin_set_support_weekly_day: () => 1,
    admin_send_support_resolved_weekly: () => 1,
    admin_calendar: () => [
        {
            household_id: H,
            household_name: 'The Hollis House',
            member_name: 'Philip',
            google_email: 'philip@gmail.com',
            connected_at: iso(-30),
            last_synced_at: OLD_SYNC ? iso(-9, 12) : iso(0, 1),
            last_error: 'Google answered 401 while refreshing the token.',
            last_error_at: iso(0, 2),
            last_error_function: 'google-calendar-pull',
            failed_24h: 2,
            resync_asked_at: null,
        },
    ],
    // The overview's aggregates (admin_analytics_phase11): shapes as the real
    // functions return them, small enough to read in a screenshot.
    admin_growth: (args: Row) => {
        const days = Number(args.p_days ?? 30);
        const step = days > 31 ? 7 : 1;
        const points: Row[] = [];
        const buckets = days > 31 ? 6 : Math.min(days, 14);
        for (let i = buckets - 1; i >= 0; i -= 1) {
            points.push({
                bucket_start: iso(-i * step),
                new_users: i % 4 === 0 ? 2 : i % 3 === 0 ? 1 : 0,
                // Totals only ever grow, as the real function's do.
                total_users: Math.min(5, 1 + (buckets - 1 - i)),
                new_households: i % 5 === 0 ? 1 : 0,
                total_households: 1 + (i % 2),
                active_users: i % 3 === 0 ? 3 : i % 2 === 0 ? 2 : 1,
            });
        }
        return points;
    },
    admin_feature_use: (args: Row) => {
        const days = Number(args.p_days ?? 30);
        const scale = days >= 90 ? 3 : days >= 30 ? 1 : 0.3;
        const rows = [
            ['shopping', 'Shopping list items', 412, 24],
            ['pantry', 'Pantry items', 188, 18],
            ['recipes', 'Recipes', 96, 15],
            ['calendar', 'Calendar events', 74, 14],
            ['meals', 'Planned meals', 61, 12],
            ['chores', 'Chores', 44, 11],
            ['messages', 'Messages', 39, 10],
            ['pets', 'Pets', 8, 10],
            ['houseplants', 'Houseplants', 6, 10],
            ['garden', 'Garden plantings', 4, 10],
            ['lists', 'Shared lists', 3, 10],
            ['budget', 'Budget bills', 2, 10],
        ] as const;
        return rows.map(([feature, label, records, households]) => ({
            feature,
            label,
            records: Math.round(records * scale),
            households,
        }));
    },
    admin_issue_trends: (args: Row) => {
        const days = Number(args.p_days ?? 30);
        const rows: Row[] = [];
        const buckets = days > 31 ? 5 : Math.min(days, 9);
        for (let i = buckets - 1; i >= 0; i -= 1) {
            rows.push({ bucket_start: iso(-i * (days > 31 ? 7 : 1)), category: 'bug', status: 'open', issues: i % 3 === 0 ? 2 : 0 });
            rows.push({ bucket_start: iso(-i * (days > 31 ? 7 : 1)), category: 'calendar', status: 'in_progress', issues: i === 2 ? 1 : 0 });
            rows.push({ bucket_start: iso(-i * (days > 31 ? 7 : 1)), category: 'account', status: 'resolved', issues: i % 4 === 0 ? 1 : 0 });
        }
        return rows.filter((row) => Number(row.issues) > 0);
    },
    admin_data_used: () => [
        { table_name: 'shopping_items', row_count: 412 },
        { table_name: 'pantry_items', row_count: 188 },
        { table_name: 'messages', row_count: 96 },
        { table_name: 'events', row_count: 74 },
        { table_name: 'people', row_count: 5 },
        { table_name: 'households', row_count: 1 },
        { table_name: 'app_errors', row_count: 0 },
    ],
    admin_database_size: () => 21_458_944,
    admin_recent_errors: () => [
        {
            kind: 'function',
            source: 'function',
            function_name: 'google-calendar-pull',
            page: null,
            message: 'TypeError: fetch failed',
            occurrences: 3,
            last_seen: iso(0, 1),
        },
        {
            kind: 'error',
            source: 'app',
            function_name: null,
            page: '/h/:id/kitchen',
            message: 'TypeError: Cannot read properties of undefined',
            occurrences: 1,
            last_seen: iso(-2),
        },
    ],
    report_function_error: () => null,
    touch_last_active: () => null,
    // stage3b_admin_gaps
    record_screen_view: () => null,
    admin_users_page: (args: Row) => {
        const q = String(args.p_search ?? '').toLowerCase();
        const status = args.p_status as string | null;
        const before = args.p_before as string | null;
        const users = (rpcs.admin_users({}) as Row[]).map((user) => ({
            ...user,
            last_active: user.user_id === 'u1' ? iso(0, 9) : user.user_id === 'u3' ? iso(-9) : null,
            household_count: (user.households as unknown[]).length,
        }));
        return users.filter(
            (user) =>
                (!q || String(user.email).includes(q) || String(user.display_name).toLowerCase().includes(q)) &&
                (!before || String(user.created_at) < before) &&
                (!status ||
                    (status === 'disabled' && user.disabled) ||
                    (status === 'active' && !user.disabled) ||
                    (status === 'unconfirmed' && !user.confirmed) ||
                    (status === 'no_household' && user.household_count === 0)),
        );
    },
    admin_household_search: (args: Row) => {
        const q = String(args.p_search ?? '').trim().toLowerCase();
        if (q.length < 2) return [];
        const house = {
            id: H,
            name: 'The Hollis House',
            created_at: '2026-01-01T12:00:00Z',
            archived_at: null,
            host_name: 'Philip',
            host_email: 'philip@example.com',
            members: 3,
        };
        return house.name.toLowerCase().includes(q) || house.id === q || house.host_email.includes(q) ? [house] : [];
    },
    admin_household_summary: () => [
        { grp: 'size', label: '1 person', households: 14 },
        { grp: 'size', label: '2 people', households: 31 },
        { grp: 'size', label: '3 or 4 people', households: 22 },
        { grp: 'size', label: '5 or more people', households: null },
        { grp: 'age', label: 'Started in the last 30 days', households: 12 },
        { grp: 'age', label: 'Started 30 to 180 days ago', households: 40 },
        { grp: 'age', label: 'Started more than 180 days ago', households: 19 },
        { grp: 'activity', label: 'Active this week', households: 38 },
        { grp: 'activity', label: 'Google Calendar connected', households: 11 },
        { grp: 'status', label: 'Archived', households: null },
    ],
    admin_table_sizes: () => [
        { table_name: 'shopping_items', estimated_rows: 412, total_bytes: 245_760 },
        { table_name: 'pantry_items', estimated_rows: 188, total_bytes: 163_840 },
        { table_name: 'messages', estimated_rows: 96, total_bytes: 131_072 },
        { table_name: 'events', estimated_rows: 74, total_bytes: 98_304 },
        { table_name: 'people', estimated_rows: 5, total_bytes: 49_152 },
        { table_name: 'households', estimated_rows: 1, total_bytes: 32_768 },
        { table_name: 'app_errors', estimated_rows: 0, total_bytes: 16_384 },
    ],
    admin_feature_use_weekly: (args: Row) => {
        const weeks = Math.min(Number(args.p_weeks ?? 12), 12);
        const rows: Row[] = [];
        for (let w = weeks - 1; w >= 0; w -= 1) {
            const week = day(-7 * w - ((today.getDay() + 6) % 7));
            rows.push({ week_start: week, feature: 'shopping', label: 'Shopping', records: 120 + w * 7, households: 20 + (w % 4) });
            rows.push({ week_start: week, feature: 'recipes', label: 'Recipes', records: 30 + (w % 5) * 3, households: 11 + (w % 3) });
        }
        return rows;
    },
    admin_screen_views: () => [
        { screen: '/h/:id/shopping', views: 940, days_seen: 30 },
        { screen: '/h/:id', views: 820, days_seen: 30 },
        { screen: '/h/:id/kitchen', views: 410, days_seen: 29 },
        { screen: '/h/:id/calendar', views: 380, days_seen: 30 },
        { screen: '/messages', views: 150, days_seen: 25 },
        { screen: '/account', views: 40, days_seen: 18 },
    ],
    admin_activity_weekly: (args: Row) => {
        const weeks = Math.min(Number(args.p_weeks ?? 12), 12);
        const rows: Row[] = [];
        for (let w = weeks - 1; w >= 0; w -= 1) {
            const total = 80 - w * 3;
            rows.push({
                week_start: day(-7 * w - ((today.getDay() + 6) % 7)),
                active_households: Math.round(total * 0.55),
                new_households: 3,
                total_households: total,
                total_users: total * 2 + 5,
            });
        }
        return rows;
    },
    admin_retention: () => {
        const rows: Row[] = [];
        const monday = (today.getDay() + 6) % 7;
        for (let c = 3; c >= 0; c -= 1) {
            for (let o = 0; o <= c; o += 1) {
                rows.push({
                    cohort_week: day(-7 * c - monday),
                    households: 20,
                    week_offset: o,
                    active: Math.max(10, 20 - o * 3),
                });
            }
        }
        return rows;
    },
    admin_errors: (args: Row) => {
        const groups = [
            {
                group_key: 'g-function-fetch',
                source: 'function',
                kind: 'function',
                function_name: 'google-calendar-pull',
                page: null,
                message: 'TypeError: fetch failed',
                occurrences: 3,
                variants: 1,
                first_seen: iso(-4),
                last_seen: iso(0, 1),
                status: 'investigating',
                priority: 'high',
                note: 'Google returned 503s overnight.',
                triaged_at: iso(-1),
                seen_again: false,
            },
            {
                group_key: 'g-app-undefined',
                source: 'app',
                kind: 'error',
                function_name: null,
                page: '/h/:id/kitchen',
                message: 'TypeError: Cannot read properties of undefined',
                occurrences: 2,
                variants: 2,
                first_seen: iso(-6),
                last_seen: iso(-2),
                status: 'new',
                priority: 'normal',
                note: null,
                triaged_at: null,
                seen_again: false,
            },
        ];
        const status = args.p_status as string | null;
        const q = String(args.p_search ?? '').toLowerCase();
        return groups.filter(
            (g) => (!status || g.status === status) && (!q || g.message.toLowerCase().includes(q) || String(g.page ?? '').includes(q)),
        );
    },
    admin_error_triage: () => null,
    // stage4_feature_requests
    public_feature_requests: (args: Row) => {
        const rows = [
            { id: 'fr1', title: 'Share a shopping list by text', status: 'planned', votes: 14, my_vote: true, my_notify: true, created_at: iso(-20) },
            { id: 'fr2', title: 'Print the week’s meal plan', status: 'new', votes: 9, my_vote: false, my_notify: false, created_at: iso(-3) },
            { id: 'fr3', title: 'Chore streaks for children', status: 'in_progress', votes: 6, my_vote: false, my_notify: false, created_at: iso(-11) },
            { id: 'fr4', title: 'Dark mode on printouts', status: 'shipped', votes: 4, my_vote: false, my_notify: false, created_at: iso(-40) },
        ];
        return args.p_sort === 'new'
            ? [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))
            : rows;
    },
    similar_feature_requests: (args: Row) =>
        String(args.p_text ?? '').toLowerCase().includes('shop')
            ? [{ id: 'fr1', title: 'Share a shopping list by text', status: 'planned', votes: 14, my_vote: true }]
            : [],
    vote_feature_request: () => 15,
    submit_feature_request: () => 'fr-new',
    my_feature_requests: () => [
        {
            id: 'fr1',
            title: 'Share a shopping list by text',
            description: 'Send the list to someone without the app before they go to the shop.',
            category: 'shopping',
            status: 'planned',
            is_public: true,
            household_name: 'The Hollis House',
            mine: true,
            votes: 14,
            merged_into_title: null,
            has_screenshot: false,
            created_at: iso(-20),
            updated_at: iso(-2),
        },
        {
            id: 'fr5',
            title: 'Pantry expiry reminders',
            description: 'A reminder a few days before something in the pantry goes off.',
            category: 'kitchen',
            status: 'new',
            is_public: false,
            household_name: null,
            mine: true,
            votes: 1,
            merged_into_title: 'Use-by alerts for the pantry',
            has_screenshot: false,
            created_at: iso(-6),
            updated_at: iso(-1),
        },
    ],
    feature_request_thread: () => [
        { id: 'fe1', kind: 'status', status: 'planned', body: 'On the list for January.', created_at: iso(-2) },
    ],
    admin_feature_requests: (args: Row) => {
        const rows = [
            {
                id: 'fr1',
                title: 'Share a shopping list by text',
                description: 'Send the list to someone without the app before they go to the shop.',
                category: 'shopping',
                status: 'planned',
                is_public: true,
                hidden: false,
                votes: 14,
                author_email: 'philip@example.com',
                household_name: 'The Hollis House',
                merged_into: null,
                merged_into_title: null,
                screenshot_path: null,
                created_at: iso(-20),
                updated_at: iso(-2),
            },
            {
                id: 'fr2',
                title: 'Print the week’s meal plan',
                description: 'One page for the fridge.',
                category: 'kitchen',
                status: 'new',
                is_public: true,
                hidden: false,
                votes: 9,
                author_email: 'joan.hollis@example.com',
                household_name: null,
                merged_into: null,
                merged_into_title: null,
                screenshot_path: 'u2/shot.png',
                created_at: iso(-3),
                updated_at: iso(-3),
            },
        ];
        const status = args.p_status as string | null;
        return rows.filter((r) => !status || r.status === status);
    },
    admin_feature_request_events: () => [
        { id: 'fe1', kind: 'status', status: 'planned', body: 'On the list for January.', created_at: iso(-2) },
        { id: 'fe2', kind: 'note', status: null, body: 'Needs SMS pricing first.', created_at: iso(-2) },
    ],
    admin_feature_request_status: () => 14,
    admin_feature_request_reply: () => 'fe3',
    admin_feature_request_merge: () => 9,
    admin_feature_request_hide: () => null,
    admin_expired_request_screenshots: () => [],
    admin_clear_request_screenshots: () => 0,
    admin_audit: () => [
        {
            id: 1,
            admin_email: 'philip@example.com',
            action: 'issue.status',
            target_kind: 'issue',
            target_id: 'is1',
            reason: 'Looking into the doubled total',
            detail: { from: 'open', to: 'in_progress' },
            created_at: iso(-1),
        },
    ],
    my_issues: () => [
        {
            id: 'is1',
            title: 'Shopping total is wrong',
            status: 'open',
            created_at: iso(-1),
            updated_at: iso(-1),
            household_name: 'The Hollis House',
        },
    ],
    my_issue_replies: () => [
        {
            issue_id: 'is1',
            kind: 'reporter',
            body: 'It happens after I tick one item off, in the Shopping list.',
            created_at: iso(-1, 2),
            delivery: null,
        },
        {
            issue_id: 'is1',
            kind: 'reply',
            body: 'Thank you for telling us — we can see what you described and we are looking into it.',
            created_at: iso(-1),
            delivery: 'delivered',
        },
    ],
    reply_to_my_issue: () => 'ie3',
    admin_audit_page: () => [
        {
            id: 1,
            admin_email: 'philip@example.com',
            action: 'issue.status',
            target_kind: 'issue',
            target_id: 'is1',
            reason: 'Looking into the doubled total',
            detail: { from: 'open', to: 'in_progress' },
            created_at: iso(-1),
        },
        {
            id: 0,
            admin_email: 'philip@example.com',
            action: 'user.export',
            target_kind: 'user',
            target_id: 'u2',
            reason: 'Sending a copy of the account for the support request',
            detail: null,
            created_at: iso(-2),
        },
    ],
    report_issue: () => 'is1',
    // Our stores (store_picker_phase73)
    follow_store: () => 's3',
    unfollow_store: () => null,
    add_store_branch: () => 'sb9',
    remove_store_branch: () => null,
    set_current_branch: () => null,
    set_household_location: () => null,
    admin_log: () => 1,
    admin_issue_set_status: () => null,
    admin_issue_note: () => null,
    admin_issue_reply: () => null,
    admin_member_remove: () => null,
    admin_member_role: () => null,
    admin_household_rename: () => null,
    admin_household_archive: () => null,
    admin_calendar_disconnect: () => null,
    admin_calendar_resync: () => null,
    // Emergency info: a shared card, one kept private, and a child's card with medicines.
    // A plain Member (Ana) changes only her own card; the Host manages the child's.
    emergency_cards: () => {
        const cards = [
        {
            person_id: 'p1',
            display_name: 'Philip',
            has_login: true,
            can_edit: true,
            visible: true,
            card: {
                visibility: 'household',
                pronouns: 'he/him',
                language: null,
                communication: null,
                date_of_birth: '1985-06-14',
                blood_type: 'O+',
                organ_donor: true,
                medical_notes: 'Pacemaker (2021). Carries an inhaler in the blue bag.',
                wishes: 'Living will in the study, top drawer.',
                hospital: 'St. Thomas',
                pharmacy: null,
                insurance_provider: 'BlueCross',
                insurance_member_id: 'BC-8842',
                insurance_group: null,
                contacts: [{ name: 'Ana', relation: 'Partner', phone: '615-555-0100' }],
                doctors: [{ name: 'Dr. Lee', relation: 'Family doctor', phone: null }],
                show_meds: false,
                show_conditions: false,
                updated_at: iso(-3),
            },
            diets: ['vegetarian'],
            allergies: ['peanut'],
            avoid: [],
            conditions: [],
            custom_conditions: [],
            medicines: null,
        },
        {
            person_id: 'p2',
            display_name: 'Ana',
            has_login: true,
            can_edit: false,
            visible: false,
            card: null,
            diets: [],
            allergies: ['shellfish'],
            avoid: ['cilantro'],
            conditions: [],
            custom_conditions: [],
            medicines: null,
        },
        {
            person_id: 'p3',
            display_name: 'Sam',
            has_login: false,
            can_edit: true,
            visible: true,
            card: {
                visibility: 'household',
                pronouns: null,
                language: 'Spanish; learning English',
                communication: 'Loud noises are distressing; a weighted blanket helps.',
                date_of_birth: '2017-02-08',
                blood_type: 'A+',
                organ_donor: null,
                medical_notes: null,
                wishes: null,
                hospital: null,
                pharmacy: null,
                insurance_provider: null,
                insurance_member_id: null,
                insurance_group: null,
                contacts: [{ name: 'Ana', relation: 'Mother', phone: '615-555-0100' }],
                doctors: [{ name: 'Dr. Patel', relation: 'Pediatrician', phone: '615-555-0123' }],
                show_meds: true,
                show_conditions: true,
                updated_at: iso(-1),
            },
            diets: [],
            allergies: ['milk'],
            avoid: [],
            conditions: ['celiac'],
            custom_conditions: [],
            medicines: [{ name: 'Cetirizine', dose: '5 mg', instructions: 'One at bedtime', as_needed: false }],
        },
        ];
        return AS_MEMBER ? cards.map((row) => ({ ...row, can_edit: row.person_id === 'p2' })) : cards;
    },
    points_balances: () => [
        { person_id: 'p1', display_name: 'Philip', balance: 0, earned_this_week: 0, pending: 0 },
        { person_id: 'p2', display_name: 'Ana', balance: 850, earned_this_week: 200, pending: 0 },
        { person_id: 'p3', display_name: 'Sam', balance: 650, earned_this_week: 150, pending: 300 },
    ],
    medication_people: () =>
        AS_MEMBER
            ? [
                  { person_id: 'p1', display_name: 'Philip', has_login: true, can_see: false, can_choose_caregivers: false },
                  { person_id: 'p2', display_name: 'Ana', has_login: true, can_see: true, can_choose_caregivers: true },
                  { person_id: 'p3', display_name: 'Sam', has_login: false, can_see: true, can_choose_caregivers: false },
              ]
            : [
                  { person_id: 'p1', display_name: 'Philip', has_login: true, can_see: true, can_choose_caregivers: true },
                  { person_id: 'p2', display_name: 'Ana', has_login: true, can_see: false, can_choose_caregivers: false },
                  { person_id: 'p3', display_name: 'Sam', has_login: false, can_see: true, can_choose_caregivers: true },
              ],
    medication_day: () =>
        [
            { medication_id: 'md1', due_at: iso(0, 8), scheduled: true, status: 'taken', logged_at: iso(0, 8, 5), logged_by: 'p1', name: 'Lisinopril', dose: '10 mg', person_id: 'p1', person_name: 'Philip' },
            { medication_id: 'md2', due_at: iso(0, 8), scheduled: true, status: null, logged_at: null, logged_by: null, name: 'Amoxicillin', dose: '5 ml', person_id: 'p3', person_name: 'Sam' },
            { medication_id: 'md2', due_at: iso(0, 20), scheduled: true, status: null, logged_at: null, logged_by: null, name: 'Amoxicillin', dose: '5 ml', person_id: 'p3', person_name: 'Sam' },
        ].filter((row) => !AS_MEMBER || row.person_id === 'p3'),
    editable_profiles: () => [
        { person_id: 'p1', can_edit: true, has_login: true },
        { person_id: 'p2', can_edit: false, has_login: true },
        { person_id: 'p3', can_edit: true, has_login: false },
    ],
    my_permissions: () => AS_MEMBER ? [] : ['manage_household', 'manage_members', 'manage_roles', 'manage_calendar', 'manage_content'],
    list_household_members: () => [
        { membership_id: 'mb1', person_id: 'p1', display_name: 'Philip', role_id: 'ro1', role_name: 'Host', is_self: !AS_MEMBER },
        { membership_id: 'mb2', person_id: 'p2', display_name: 'Ana', role_id: AS_MEMBER ? 'ro3' : 'ro2', role_name: AS_MEMBER ? 'Member' : 'Manager', is_self: AS_MEMBER },
        { membership_id: 'mb3', person_id: 'p3', display_name: 'Sam', role_id: 'ro3', role_name: 'Member', is_self: false },
    ],
    my_pending_invitations: () =>
        INVITED && !invitationAccepted
            ? [
                  {
                      invitation_id: 'inv1',
                      household_id: 'h2',
                      household_name: 'Lake House',
                      role_name: 'Member',
                      invited_by_name: 'Ana',
                  },
                  // A second, so the list layouts (the card, the menu, the header
                  // panel, the plural sentence) are exercised too
                  {
                      invitation_id: 'inv2',
                      household_id: 'h3',
                      household_name: 'Cedar Cottage',
                      role_name: 'Member',
                      invited_by_name: 'Joan Hollis',
                  },
              ]
            : [],
    // Accepting the sample invitation opens the household it names, and the header
    // stops counting it; declining just clears it
    respond_invitation: (args) => {
        invitationAccepted = true;
        return args.should_accept === false ? null : 'h1';
    },
    watched_items: () => [
        { item_key: 'paper towel', item_name: 'Paper towels', reason: 'list', barcode: null },
        { item_key: 'olive oil', item_name: 'Olive oil', reason: 'list', barcode: null },
        { item_key: 'milk', item_name: 'Milk', reason: 'list', barcode: null },
        { item_key: 'coffee', item_name: 'Coffee', reason: 'pinned', barcode: null },
        { item_key: 'banana', item_name: 'BANANAS', reason: 'usual', barcode: null },
    ],
    my_calendar_status: () => [
        { google_email: 'family.calendar@gmail.com', last_synced_at: OLD_SYNC ? iso(-9, 12) : iso(0, 8) },
    ],
    is_active_admin: () => true,
    search_messages: (a) =>
        tables.messages
            .filter((m) => String(a.query_input ?? '').toLowerCase().split(/s+/).filter(Boolean).every((w) => String(m.body).toLowerCase().includes(w)))
            .map(({ id, conversation_id, sender_id, body, created_at }) => ({ id, conversation_id, sender_id, body, created_at })),
    toggle_reaction: () => true,
    my_unread_counts: () => [{ conversation_id: 'cv1', unread: 2 }],
    conversation_people: (a) =>
        a.cid === 'cv2'
            ? [{ person_id: 'p1', display_name: 'Philip' }, { person_id: 'p2', display_name: 'Ana' }]
            : [{ person_id: 'p1', display_name: 'Philip' }, { person_id: 'p2', display_name: 'Ana' }, { person_id: 'p3', display_name: 'Sam' }],
    plan_recipe_cooking: (a) => {
        const times = Number(a.multiplier_input ?? 1);
        return [
            { ingredient_name: 'Bone-in short ribs', needed: '4 lb', pantry_item_id: null, item_name: null, unit: null, use_amount: null, quantity_before: null, quantity_after: null, status: 'missing' },
            { ingredient_name: 'Dry red wine', needed: '750 ml', pantry_item_id: null, item_name: null, unit: null, use_amount: null, quantity_before: null, quantity_after: null, status: 'missing' },
            { ingredient_name: 'Shallots', needed: '6', pantry_item_id: null, item_name: null, unit: null, use_amount: null, quantity_before: null, quantity_after: null, status: 'missing' },
            { ingredient_name: 'Beef stock', needed: '2 cups', pantry_item_id: 'pa6', item_name: 'Beef stock', unit: 'quart', use_amount: 0.5 * times, quantity_before: 2, quantity_after: 2 - 0.5 * times, status: 'use' },
        ];
    },
    recipe_pantry_stock: () => [
        { ingredient_position: 0, ingredient_name: 'Bone-in short ribs', status: 'missing', have_amount: null, have_unit: null, item_name: null },
        { ingredient_position: 1, ingredient_name: 'Dry red wine', status: 'short', have_amount: 375, have_unit: 'ml', item_name: 'Red wine' },
        { ingredient_position: 2, ingredient_name: 'Shallots', status: 'out', have_amount: null, have_unit: null, item_name: 'Shallots' },
        { ingredient_position: 3, ingredient_name: 'Beef stock', status: 'enough', have_amount: null, have_unit: null, item_name: 'Beef stock' },
    ],
    plan_restock: () => [
        { shopping_item_id: 'i5', item_name: 'Milk', quantity: '1 gallon', pantry_item_id: 'pa4', pantry_name: 'Milk', pantry_unit: 'gallon', pantry_quantity: 0, suggested_amount: 1, new_unit: null, status: 'add' },
        { shopping_item_id: 'i6', item_name: 'Sourdough loaf', quantity: null, pantry_item_id: null, pantry_name: null, pantry_unit: null, pantry_quantity: null, suggested_amount: 1, new_unit: 'each', status: 'new' },
    ],
    restock_from_shopping: () => 2,
    // Writes aren't kept: a variation opens the sample recipe saved in its place
    save_recipe: () => 'r5',
    set_recipe_book: () => null,
    delete_pet: () => null,
    update_recipe: () => null,
    prepare_budget_month: () => null,
    budget_balances: () => [
        { kind: 'net', person_a: 'p1', person_b: null, amount_cents: 33574 },
        { kind: 'net', person_a: 'p2', person_b: null, amount_cents: -33574 },
        { kind: 'owe', person_a: 'p2', person_b: 'p1', amount_cents: 33574 },
    ],
    stock_pantry_from_scan: () => [{ pantry_item_id: 'pa-new', added_to_existing: false }],
    save_receipt: () => 'rc-new',
    delete_receipt: () => null,
    save_pet_routine: () => 'pr-new',
    set_routine_pantry: () => null,
    cook_recipe: () => 'ck-new',
    undo_cooking: () => null,
    list_my_connections: () => [{ connection_id: 'cn1', person_id: 'p9', display_name: 'Jordan (neighbor)', status: 'accepted', incoming: false }],
    // Writes aren't kept: the composer clears, but a reload shows the sample thread
    send_message: (args: Row) => ({
        id: 'ms-new',
        conversation_id: args.conversation_input,
        sender_id: 'p1',
        body: args.body_input,
        created_at: new Date().toISOString(),
        edited_at: null,
        ...NO_EXTRAS,
        reply_to_id: args.reply_to_input ?? null,
        reactions: {},
    }),
};

// ---------- Query builder ----------

type Filter = (row: Row) => boolean;

class Query implements PromiseLike<{ data: unknown; error: null; count?: number }> {
    private filters: Filter[] = [];
    private sorts: { column: string; ascending: boolean }[] = [];
    private max: number | null = null;
    private mode: 'many' | 'single' | 'maybe' = 'many';
    private write: 'insert' | 'update' | 'delete' | 'upsert' | null = null;
    private payload: unknown = null;
    private embeds: string[] = [];

    constructor(private table: string) {}

    select(columns = '*') {
        for (const m of columns.matchAll(/([a-z_]+)\(/g)) this.embeds.push(m[1]);
        return this;
    }
    insert(values: unknown) { this.write = 'insert'; this.payload = values; return this; }
    upsert(values: unknown) { this.write = 'upsert'; this.payload = values; return this; }
    update(values: unknown) { this.write = 'update'; this.payload = values; return this; }
    delete() { this.write = 'delete'; return this; }

    eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
    neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this; }
    in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
    gte(c: string, v: string) { this.filters.push((r) => String(r[c] ?? '') >= v); return this; }
    lte(c: string, v: string) { this.filters.push((r) => String(r[c] ?? '') <= v); return this; }
    gt(c: string, v: string) { this.filters.push((r) => String(r[c] ?? '') > v); return this; }
    lt(c: string, v: string) { this.filters.push((r) => String(r[c] ?? '') < v); return this; }
    is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
    not(c?: string, op?: string, v?: unknown) {
        // Only .not(column, 'is', null) is needed so far (pinned messages)
        if (c && op === 'is') this.filters.push((r) => (r[c] ?? null) !== v);
        return this;
    }
    or() { return this; }
    filter() { return this; }
    ilike(c: string, v: string) { const re = new RegExp(v.replace(/%/g, '.*'), 'i'); this.filters.push((r) => re.test(String(r[c] ?? ''))); return this; }
    order(column: string, opts: { ascending?: boolean; referencedTable?: string } = {}) { if (!opts.referencedTable) this.sorts.push({ column, ascending: opts.ascending !== false }); return this; }
    limit(n: number, opts: { referencedTable?: string } = {}) { if (!opts.referencedTable) this.max = n; return this; }
    range(from: number, to: number) { this.max = to - from + 1; return this; }
    single() { this.mode = 'single'; return this; }
    maybeSingle() { this.mode = 'maybe'; return this; }

    private run(): { data: unknown; error: null } {
        if (this.write) {
            const row = { id: `new-${Math.random().toString(36).slice(2, 8)}`, ...(Array.isArray(this.payload) ? this.payload[0] : (this.payload as Row) ?? {}) };
            return { data: this.mode === 'many' ? [row] : row, error: null };
        }
        let rows = (tables[this.table] ?? []).filter((r) => this.filters.every((f) => f(r)));
        // can_see_meds() is a row-level rule too: your own medicines, and those of
        // someone who chose you as their caregiver. Ana is Sam's, and none are hers.
        if (this.table === 'medications' && AS_MEMBER) {
            const caring = new Set(
                tables.medication_caregivers.filter((c) => c.caregiver_id === 'p2').map((c) => c.person_id),
            );
            rows = rows.filter((r) => r.person_id === 'p2' || caring.has(String(r.person_id)));
        }
        // The food journal is the person's own row-level rule: nobody else's entries
        // load, not even a Host's
        if (this.table === 'food_log_entries') {
            const me = AS_MEMBER ? 'p2' : 'p1';
            rows = rows.filter((r) => r.person_id === me);
        }
        // can_see_health_goals() is a row-level rule, so the stand-in applies it too:
        // your own goals, and another person's only once they have shared theirs
        if (this.table === 'health_goals') {
            const me = AS_MEMBER ? 'p2' : 'p1';
            const shared = new Set(tables.health_settings.filter((s) => s.share_goals === true).map((s) => s.person_id));
            rows = rows.filter((r) => r.person_id === me || shared.has(String(r.person_id)));
        }
        // A routine or a workout is the person's own: only theirs load (?as=member is Ana)
        if (this.table === 'workout_routines' || this.table === 'workout_sessions') {
            const me = AS_MEMBER ? 'p2' : 'p1';
            rows = rows.filter((r) => r.person_id === me);
        }
        for (const s of [...this.sorts].reverse()) {
            rows = [...rows].sort((a, b) => {
                const x = String(a[s.column] ?? '');
                const y = String(b[s.column] ?? '');
                return s.ascending ? x.localeCompare(y) : y.localeCompare(x);
            });
        }
        if (this.max !== null) rows = rows.slice(0, this.max);
        if (this.embeds.includes('message_attachments')) {
            rows = rows.map((r) => ({ ...r, message_attachments: tables.message_attachments.filter((a) => a.message_id === r.id) }));
        }
        for (const child of ['houseplant_care', 'houseplant_log', 'houseplant_photos']) {
            if (this.embeds.some((e) => e.startsWith(child))) rows = rows.map((r) => ({ ...r, [child]: tables[child].filter((c) => c.plant_id === r.id) }));
        }
        if (this.embeds.includes('pantry_usage')) {
            rows = rows.map((r) => ({ ...r, pantry_usage: tables.pantry_usage.filter((u) => u.cook_id === r.id) }));
        }
        if (this.mode === 'single' || this.mode === 'maybe') return { data: rows[0] ?? null, error: null };
        return { data: rows, error: null };
    }

    then<A = { data: unknown; error: null }, B = never>(
        resolve?: ((value: { data: unknown; error: null }) => A | PromiseLike<A>) | null,
        reject?: ((reason: unknown) => B | PromiseLike<B>) | null,
    ): PromiseLike<A | B> {
        const result = Promise.resolve(this.run());
        // ?slow=1 holds every answer for a moment, so the loading state can be
        // looked at and screenshotted (the stand-in otherwise answers at once)
        const slow = typeof location !== 'undefined' && new URLSearchParams(location.search).get('slow') === '1';
        if (!slow) return result.then(resolve, reject);
        return new Promise<void>((wake) => setTimeout(wake, 1200)).then(() => result).then(resolve, reject);
    }
}

// ---------- Realtime, storage, functions, auth ----------

/** The stores near the sample household's ZIP, as store-directory answers from OpenStreetMap. */
const STANDIN_ORIGIN = { label: '37203, Nashville, Tennessee', zip: '37203', lat: 36.15, lon: -86.79 };
const STANDIN_PLACES = [
    { id: 'way/5200', chain: 'Publix', name: 'Publix Super Market at Hillsboro', address: '1810 21st Ave S', city: 'Nashville', state: 'TN', postal: '37212', lat: 36.1384, lon: -86.8003, km: 1.6, hours: 'Mo-Su 07:00-22:00' },
    { id: 'node/4400', chain: 'Kroger', name: 'Kroger', address: '2201 21st Ave S', city: 'Nashville', state: 'TN', postal: '37212', lat: 36.1296, lon: -86.7993, km: 2.4, hours: 'Mo-Su 06:00-23:00' },
    { id: 'node/5100', chain: 'Aldi', name: 'ALDI', address: '2600 Gallatin Pike', city: 'Nashville', state: 'TN', postal: '37216', lat: 36.2061, lon: -86.7297, km: 8.1, hours: null },
    { id: 'node/5300', chain: 'Food Lion', name: 'Food Lion', address: '4101 Hydes Ferry Pike', city: 'Nashville', state: 'TN', postal: '37218', lat: 36.2113, lon: -86.8604, km: 9.3, hours: null },
    { id: 'node/5303', chain: 'Food Lion', name: 'Food Lion', address: '6800 Charlotte Pike', city: 'Nashville', state: 'TN', postal: '37209', lat: 36.1373, lon: -86.9195, km: 11.8, hours: null },
    { id: 'node/5302', chain: 'Food Lion', name: 'Food Lion', address: '660 Old Hickory Blvd', city: 'Brentwood', state: 'TN', postal: '37027', lat: 36.0331, lon: -86.7911, km: 13, hours: null },
    { id: 'node/4401', chain: 'Kroger', name: 'Kroger Marketplace', address: '4560 Lebanon Pike', city: 'Hermitage', state: 'TN', postal: '37076', lat: 36.1909, lon: -86.6213, km: 15.7, hours: null },
    { id: 'node/5301', chain: 'Food Lion', name: 'Food Lion', address: '2731 Old Hickory Blvd', city: 'Nashville', state: 'TN', postal: '37221', lat: 36.0703, lon: -86.9568, km: 17.2, hours: null },
];
/** Kroger's own branch list, as find-deals' locations action answers. */
const STANDIN_KROGER_BRANCHES = [
    { id: '02600845', label: 'Kroger, 2201 21st Ave S, Nashville', name: 'Kroger', address: '2201 21st Ave S', city: 'Nashville', state: 'TN', postal: '37212', lat: 36.1296, lon: -86.7993 },
    { id: '02600871', label: 'Kroger Marketplace, 4560 Lebanon Pike, Hermitage', name: 'Kroger Marketplace', address: '4560 Lebanon Pike', city: 'Hermitage', state: 'TN', postal: '37076', lat: 36.1909, lon: -86.6213 },
    { id: '02600512', label: 'Kroger, 711 Gallatin Ave, Nashville', name: 'Kroger', address: '711 Gallatin Ave', city: 'Nashville', state: 'TN', postal: '37206', lat: 36.1867, lon: -86.7465 },
];

/** What the stand-in's edge functions answer; the rest answer nothing. */
function functionAnswer(name: string, body: Row): unknown {
    // Prices are off under Kroger's terms (source_decisions_phase87f), as deployed
    if (name === 'find-deals' && body.action === 'status') return { kroger: true, krogerPrices: false };
    if (name === 'find-deals' && body.action === 'locations') return { stores: STANDIN_KROGER_BRANCHES };
    if (name === 'store-directory') {
        // A kept answer served while its source rests (the real function marks it stale)
        if (STALE_STORES) {
            return {
                origin: STANDIN_ORIGIN,
                from: 'garden',
                places: STANDIN_PLACES,
                radius: 25,
                source: 'osm',
                credits: [
                    { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
                    { text: '© Zippopotam.us Project, from GeoNames (ODbL)', url: 'https://zippopotam.us/' },
                ],
                fetchedAt: iso(-9),
                cached: true,
                stale: true,
                // With ?nosource=1 the same kept answer is served because no map
                // source is in use at all, which the page words differently
                staleReason: NO_SOURCE ? 'no_source' : 'resting',
            };
        }
        if (body.near === '00000') {
            return { origin: null, reason: 'not_found', places: [], radius: 25, error: "ZIP 00000 wasn't found. Check it, or try a nearby one." };
        }
        // ?near=00001: a real place with no grocery stores inside the radius
        if (body.near === '00001') {
            return { origin: STANDIN_ORIGIN, from: 'typed', places: [], radius: 25, fetchedAt: iso(-3), cached: true };
        }
        // The credits the sources require, as the real function computes them
        return {
            origin: STANDIN_ORIGIN,
            from: body.near ? 'typed' : 'garden',
            places: STANDIN_PLACES,
            radius: 25,
            source: 'osm',
            credits: [
                { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
                { text: '© Zippopotam.us Project, from GeoNames (ODbL)', url: 'https://zippopotam.us/' },
            ],
            fetchedAt: iso(-3),
            cached: true,
        };
    }
    if (name === 'location-lookup') {
        const zip = String(body.zip ?? '37203');
        return zip === '00000'
            ? { error: `ZIP ${zip} wasn't found. Check it, or try a nearby one.` }
            : { zip, lat: 36.15, lon: -86.79, label: `${zip}, Nashville, Tennessee`, zone: '7a', cached: false };
    }
    if (name === 'nutrition-lookup' && body.action === 'search') {
        return { results: [
            { fdcId: 1001, description: `${String(body.query)}, raw`, dataType: 'SR Legacy', per100: { kcal: 120 } },
            { fdcId: 1002, description: `${String(body.query)}, prepared`, dataType: 'Foundation', per100: { kcal: 180 } },
        ] };
    }
    if (name === 'admin-actions' && body.action === 'email_reply') return { delivery: 'sent' };
    if (name === 'admin-actions' && body.action === 'test_support_email') return { to: 'admin@example.com', status: 'sent' };
    if (name === 'admin-actions' && body.action === 'email_status') return { status: 'delivered', to: 'admin@example.com', kind: 'test' };
    if (name === 'admin-actions' && body.action === 'notify_reporter_reply') return { emailed: 1 };
    if (name === 'admin-actions' && (body.action === 'delete_user' || body.action === 'send_password_reset')) {
        return { ok: true };
    }
    if (name === 'offer-sources' && body.action === 'status') return { visionReader: false, licensedFeed: false };
    if (name === 'offer-sources') return { saved: Array.isArray(body.offers) ? body.offers.length : Array.isArray(body.lines) ? body.lines.length : 0, skipped: 0, uploadId: null };
    if (name === 'flipp-flyers') return { enabled: true, flyers: 4, items: 10, error: null };
    if (name === 'nutrition-lookup') return { matches: [], failed: [], match: null };
    // The food journal's USDA reader (health-food), as a search and a detail would answer
    if (name === 'health-food' && body.action === 'search') {
        return {
            results: [
                {
                    fdcId: 173904,
                    description: 'Oats, cooked with water',
                    brand: null,
                    dataType: 'SR Legacy',
                    per100: { kcal: 71, protein: 2.5, carbs: 12, fat: 1.5, fiber: 1.7, sugar: null, satFat: 0.3, cholesterol: 0, sodium: 4, potassium: 70, calcium: 9, iron: 0.9, vitaminC: null, vitaminA: null, vitaminD: null },
                },
                {
                    fdcId: 170148,
                    description: 'Milk, whole',
                    brand: null,
                    dataType: 'SR Legacy',
                    per100: { kcal: 61, protein: 3.2, carbs: 4.8, fat: 3.3, fiber: 0, sugar: 5.1, satFat: 1.9, cholesterol: 10, sodium: 43, potassium: 132, calcium: 113, iron: 0, vitaminC: 0, vitaminA: 46, vitaminD: 1.3 },
                },
            ],
            cached: false,
        };
    }
    if (name === 'health-food' && body.action === 'detail') {
        return {
            food: {
                fdcId: Number(body.fdcId ?? 173904),
                description: 'Oats, cooked with water',
                brand: null,
                dataType: 'SR Legacy',
                per100: { kcal: 71, protein: 2.5, carbs: 12, fat: 1.5, fiber: 1.7, sugar: null, satFat: 0.3, cholesterol: 0, sodium: 4, potassium: 70, calcium: 9, iron: 0.9, vitaminC: null, vitaminA: null, vitaminD: null },
                portions: [
                    { label: '1 cup', grams: 234 },
                    { label: '100 g', grams: 100 },
                ],
            },
            cached: false,
        };
    }
    if (name === 'health-workouts' && body.action === 'search') {
        return {
            results: [
                { id: 'goblet-squat', name: 'Goblet squat', bodyPart: 'legs', equipment: 'dumbbell', level: 'beginner' },
                { id: 'back-squat', name: 'Barbell back squat', bodyPart: 'legs', equipment: 'barbell', level: 'intermediate' },
            ],
            cached: false,
        };
    }
    if (name === 'health-workouts' && body.action === 'suggest') {
        const days = Math.min(6, Math.max(1, Number(body.daysPerWeek) || 3));
        return {
            plan: {
                days: Array.from({ length: days }, (_, index) => ({
                    name: index % 2 === 0 ? 'Full body' : 'Upper body',
                    focuses: index % 2 === 0 ? ['legs', 'chest'] : ['back', 'shoulders'],
                    items: [
                        { exerciseId: 'goblet-squat', slug: 'goblet-squat', name: 'Goblet squat', sets: 3, reps: 8, durationSeconds: null, restSeconds: 90, why: 'Strength: 3 sets of 8.' },
                        { exerciseId: 'bench-press', slug: 'bench-press', name: 'Dumbbell bench press', sets: 3, reps: 8, durationSeconds: null, restSeconds: 90, why: 'A push that pairs with the squat.' },
                    ],
                })),
                reasons: ['Three days is enough to build the habit.', 'Paired movements keep the session short.'],
                note: 'Add a walk on the days between if you feel like it.',
            },
            input: { goal: body.goal ?? 'stay_active', experience: body.experience ?? 'beginner', equipment: body.equipment ?? [], minutes: body.minutes ?? 45, daysPerWeek: days },
            credit: { text: 'Exercise data by GymFit (gymfit-api.com)', href: 'https://gymfit-api.com' },
        };
    }
    return null;
}

const channel = () => {
    // send() carries typing broadcasts; nothing listens to them here
    const c = { on: () => c, subscribe: () => c, unsubscribe: () => Promise.resolve('ok'), send: () => Promise.resolve('ok') };
    return c;
};

const storageBucket = () => ({
    createSignedUrls: (paths: string[]) =>
        Promise.resolve({ data: paths.map((p) => ({ path: p, signedUrl: PHOTOS[p] ?? photo('#999', '#ccc'), error: null })), error: null }),
    createSignedUrl: (p: string) => Promise.resolve({ data: { signedUrl: PHOTOS[p] ?? '#' }, error: null }),
    upload: () => Promise.resolve({ data: { path: 'x' }, error: null }),
    remove: () => Promise.resolve({ data: [], error: null }),
});

const session = { user: person, access_token: 'sample', expires_at: Math.floor(Date.now() / 1000) + 3600 };

export const supabase = {
    from: (table: string) => { count(`table:${table}`); return new Query(table); },
    // ?slowrpc=<name> holds one function's answer, so a loading state that hangs off
    // that call alone (the dashboard's invitation check) can be looked at
    rpc: (name: string, args: Row = {}) => {
        count(`rpc:${name}`);
        const answer = rpcs[name] ? rpcs[name](args) : null;
        const held = SLOW_RPC === name ? new Promise((wake) => setTimeout(wake, SLOW_RPC_MS)) : null;
        const body = { data: answer, error: null };
        return held ? held.then(() => body) : Promise.resolve(body);
    },
    channel,
    removeChannel: () => Promise.resolve('ok'),
    storage: { from: storageBucket },
    // find-deals answers its status check; other functions do nothing
    functions: {
        invoke: (name: string, opts: { body?: Row } = {}) => {
            count(`fn:${name}`);
            // ?nosource=1: the state the app is in since Dec 11, 2026 — both
            // public instances were dropped, so no map is asked. Kroger's own
            // list still answers, and the page says lookups are off.
            if (NO_SOURCE && name === 'store-directory' && !STALE_STORES) {
                return Promise.resolve({
                    data: {
                        origin: null,
                        from: 'garden',
                        reason: 'no_source',
                        places: [],
                        radius: 25,
                        source: null,
                        credits: [],
                        fetchedAt: null,
                        cached: false,
                    },
                    error: null,
                });
            }
            // ?nomap=1: the map is resting, as store-directory answered while the
            // instances refused and a six-hour rest stood in the way.
            if (NO_MAP && name === 'store-directory') {
                return Promise.resolve({
                    data: null,
                    error: new Error('The map is resting right now. Try again in a little while.'),
                });
            }
            return Promise.resolve({ data: functionAnswer(name, opts.body ?? {}), error: null });
        },
    },
    auth: {
        getSession: () => Promise.resolve({ data: { session: SIGNED_OUT ? null : session }, error: null }),
        getUser: () => Promise.resolve({ data: { user: SIGNED_OUT ? null : person }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: () => Promise.resolve({ error: null }),
        signInWithPassword: () => Promise.resolve({ data: { session: SIGNED_OUT ? null : session }, error: null }),
        signInWithOAuth: () => Promise.resolve({ data: {}, error: null }),
        signUp: () => Promise.resolve({ data: {}, error: null }),
        resend: () => Promise.resolve({ data: {}, error: null }),
        resetPasswordForEmail: () => Promise.resolve({ data: {}, error: null }),
        updateUser: () => Promise.resolve({ data: {}, error: null }),
    },
};
