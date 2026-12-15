/*
  find-deals: looks up sales on what a household buys (deals_phase38.sql).

  Free sources only, as the owner decided (Dec 3, 2026); paid ones stay off
  until the app makes money:
    - Kroger's Products API (developer.kroger.com, free with a developer
      account): regular and sale prices at the household's chosen store.
      Needs the secrets KROGER_CLIENT_ID and KROGER_CLIENT_SECRET; without
      them Kroger is skipped and the app says how to turn it on.
    - Open Prices (prices.openfoodfacts.org, free, no key): sales people have
      reported, for items with a barcode Veldrune remembers.
    - A paid weekly-ad provider (Walmart, Aldi, Dollar General, H.G. Hill,
      Food Lion and the rest) goes in SOURCES below, behind its own secret,
      when there's money for it.
  Only item names, barcodes and the Kroger store number are sent out.

  Kroger branches (store_picker_phase73, Dec 7, 2026): a household picks its
  branches under Shopping > Our stores; every chosen Kroger branch is priced,
  up to three, and each deal row carries the branch it came from. The weekly
  ad stays with the first one chosen (deal_settings, kept in step by the
  database).

  The weekly ad (weekly_ad_phase44.sql, Dec 3, 2026): Kroger's API has no
  circular, so the ad is found by searching about 90 kinds of groceries at the
  household's store (AD_SEARCHES in _shared/weeklyAd.ts) and keeping every
  product with a sale price. It replaces the household's weekly_ad_items.
  Households with the same store share one look in the daily job.

  Actions (POST JSON):
    { action: 'status' }                     signed in: is Kroger set up?
    { action: 'locations', zip | lat, lon }  signed in: Kroger stores near a ZIP code or a point,
                                             with address and position (Shopping > Our stores)
    { action: 'check', householdId }         a member: look now (at most every 10 minutes)
    { action: 'ad', householdId }            a member: fetch the weekly ad (at most hourly)
    { action: 'all' } + x-deals-secret       the daily pg_cron job (run_deal_check): every
                                             household, then the daily digest, then
                                             each weekly ad older than 20 hours, then
                                             the Flipp flyers (flipp-flyers 'all')
  Deployed with --no-verify-jwt: 'all' checks DEALS_HOOK_SECRET, and the
  others check the caller's own sign-in below.
*/
import { serve } from '../_shared/serve.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { flippDeals, krogerDeal, krogerStock, matchesItem, openPricesDeal, bestDeal, searchTerm, type FlyerItem, type FoundDeal, type KrogerProduct, type OpenPrice, type StockLevel } from '../_shared/dealsMatch.ts';
import { AD_SEARCHES, mergeAd, type AdItem, type AdProduct } from '../_shared/weeklyAd.ts';
import { sameSecret } from '../_shared/secret.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';
import { followsMerchant } from '../_shared/storeMatch.ts';
import { adRow, dealRow, stockRow, type StockRow } from '../_shared/dealRows.ts';

const KROGER = 'https://api.kroger.com/v1';
const OPEN_PRICES = 'https://prices.openfoodfacts.org/api/v1/prices';
const USER_AGENT = 'Veldrune/1.0 (household app)';
const TIMEOUT_MS = 8_000;
/** How often a household can ask for a fresh look. */
const CHECK_EVERY_MS = 10 * 60_000;
/** Lookups at once, to stay polite to both services. */
const AT_ONCE = 4;
/** How often a household can ask for a fresh weekly ad, and how old the daily job lets it get. */
const AD_EVERY_MS = 60 * 60_000;
const AD_DAILY_MS = 20 * 60 * 60_000;
/** Fetching a household's flyers takes longer than a price lookup, so give it room. */
const FLIPP_TIMEOUT_MS = 120_000;

async function getJson(url: string, init: RequestInit = {}): Promise<unknown> {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
    return response.json();
}

// ---------- Kroger ----------

const krogerKeys = () => {
    const id = Deno.env.get('KROGER_CLIENT_ID');
    const secret = Deno.env.get('KROGER_CLIENT_SECRET');
    return id && secret ? { id, secret } : null;
};

/*
  Kroger's prices are off unless the owner has written permission for them
  (data_sources_terms_phase87b, Dec 11, 2026).

  Kroger's Acceptable Use prohibits comparing products or prices among other
  retailers, keeping copies of responses longer than the cache header permits,
  and gathering response data into a database. Veldrune's Deals tab does all
  three: it stores sale and regular prices in `deals` and `weekly_ad_items`, and
  it shows "Where it's cheapest for you" across stores. So the price side is
  off, and the store locator — which is what Kroger's `locations` endpoint is
  for, and stores nothing — stays on.

  Set KROGER_PRICE_TERMS=allowed only after Kroger has agreed in writing; the
  register row records the same decision.
*/
const krogerPricesAllowed = () => Deno.env.get('KROGER_PRICE_TERMS') === 'allowed';

/** Said wherever a Kroger price is asked for while the terms don't allow it. */
const KROGER_TERMS =
    "Kroger's terms don't allow Veldrune to keep its prices, so they are off. Its store list still works under Our stores.";

let krogerToken: { value: string; expires: number } | null = null;

async function getKrogerToken(): Promise<string> {
    if (krogerToken && krogerToken.expires > Date.now() + 60_000) return krogerToken.value;
    const keys = krogerKeys();
    if (!keys) throw new Error('Kroger is not set up');
    const data = (await getJson(`${KROGER}/connect/oauth2/token`, {
        method: 'POST',
        headers: {
            Authorization: `Basic ${btoa(`${keys.id}:${keys.secret}`)}`,
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials&scope=product.compact',
    })) as { access_token: string; expires_in: number };
    krogerToken = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
    return data.access_token;
}

interface KrogerLocation {
    locationId: string;
    name?: string;
    chain?: string;
    address?: { addressLine1?: string; city?: string; state?: string; zipCode?: string };
    geolocation?: { latitude?: number; longitude?: number };
}

/** Kroger's own branches near a ZIP or a point, with what the picker shows. */
async function krogerStores(near: { zip: string } | { lat: number; lon: number }) {
    const token = await getKrogerToken();
    const filter =
        'zip' in near
            ? `filter.zipCode.near=${near.zip}`
            : `filter.latLong.near=${near.lat.toFixed(5)},${near.lon.toFixed(5)}`;
    const data = (await getJson(`${KROGER}/locations?${filter}&filter.limit=15`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    })) as { data?: KrogerLocation[] };
    return (data.data ?? []).map((s) => {
        const zip = /^\d{5}/.exec(s.address?.zipCode ?? '')?.[0] ?? null;
        return {
            id: s.locationId,
            label: [s.name ?? s.chain ?? 'Kroger', s.address?.addressLine1, s.address?.city].filter(Boolean).join(', '),
            name: s.name ?? s.chain ?? 'Kroger',
            address: s.address?.addressLine1 ?? null,
            city: s.address?.city ?? null,
            state: s.address?.state ?? null,
            postal: zip,
            lat: typeof s.geolocation?.latitude === 'number' ? s.geolocation.latitude : null,
            lon: typeof s.geolocation?.longitude === 'number' ? s.geolocation.longitude : null,
        };
    });
}

interface KrogerLook {
    /** The best sale for the item at this store, if there is one. */
    deal: FoundDeal | null;
    /** What the store says it has of the matching product, on sale or not. */
    stock: { productName: string | null; level: StockLevel } | null;
}

async function krogerLookup(itemName: string, locationId: string, storeLabel: string | null): Promise<KrogerLook> {
    const term = searchTerm(itemName);
    if (!term) return { deal: null, stock: null };
    const token = await getKrogerToken();
    const data = (await getJson(
        `${KROGER}/products?filter.term=${encodeURIComponent(term)}&filter.locationId=${encodeURIComponent(locationId)}&filter.limit=20`,
        { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } },
    )) as { data?: KrogerProduct[] };
    // Only products that are the watched item, so a banana smoothie's stock
    // never stands in for bananas
    const matching = (data.data ?? []).filter((p) => !!p.description?.trim() && matchesItem(itemName, p.description));
    const deals = matching.map((p) => krogerDeal(itemName, p, storeLabel)).filter((d): d is FoundDeal => d !== null);
    const deal = bestDeal(deals);
    // Stock comes from the product the sale came from, else the first match
    const source = deal ? matching.find((p) => p.description?.trim() === deal.productName) : matching[0];
    const level = source ? krogerStock(source) : null;
    return {
        deal,
        stock: level ? { productName: source?.description?.trim() ?? null, level } : null,
    };
}

/** One kind of grocery at the store: up to 50 products, with their prices there. */
async function krogerAdSearch(term: string, locationId: string): Promise<AdProduct[]> {
    const token = await getKrogerToken();
    const data = (await getJson(
        `${KROGER}/products?filter.term=${encodeURIComponent(term)}&filter.locationId=${encodeURIComponent(locationId)}&filter.limit=50`,
        { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } },
    )) as { data?: AdProduct[] };
    return data.data ?? [];
}

interface FetchedAd {
    items: AdItem[];
    searched: number;
    failed: number;
    error: string | null;
}

/** Everything on sale at one Kroger store, found by searching each kind of grocery. */
async function fetchAd(locationId: string): Promise<FetchedAd> {
    const errors: string[] = [];
    const found = await inBatches(AD_SEARCHES, async ({ term, department }) => {
        try {
            return { department, products: await krogerAdSearch(term, locationId) };
        } catch (err) {
            errors.push(err instanceof Error ? err.message : 'failed');
            throw err;
        }
    });
    const ok = found.filter((f): f is NonNullable<typeof f> => f !== null);
    return {
        items: mergeAd(ok),
        searched: AD_SEARCHES.length,
        failed: AD_SEARCHES.length - ok.length,
        error: errors.length ? `Kroger: ${[...new Set(errors)].slice(0, 3).join('; ')}`.slice(0, 300) : null,
    };
}

/**
 * Fetches the weekly ad for a household's Kroger store and replaces its rows.
 * `shared` holds looks already made in this run, by store, so households
 * with the same store share one.
 */
async function refreshAd(admin: SupabaseClient, householdId: string, shared?: Map<string, Promise<FetchedAd>>) {
    const { data: settings } = await admin
        .from('deal_settings')
        .select('kroger_location_id, kroger_store_label')
        .eq('household_id', householdId)
        .maybeSingle();
    const locationId = settings?.kroger_location_id;
    if (!krogerKeys() || !locationId) return { skipped: true };

    let look = shared?.get(locationId);
    if (!look) {
        look = fetchAd(locationId);
        shared?.set(locationId, look);
    }
    const ad = await look;

    // When every search failed, keep the last ad rather than showing an empty one
    if (ad.failed < ad.searched) {
        const rows = ad.items.map(adRow);
        const { error: replaceError } = await admin.rpc('replace_weekly_ad', {
            household_id_input: householdId,
            rows_input: rows,
        });
        if (replaceError) throw replaceError;
    }
    const fresh = ad.failed < ad.searched;
    await admin.from('deal_runs').upsert({
        household_id: householdId,
        ...(fresh
            ? { ad_run_at: new Date().toISOString(), ad_location_id: locationId, ad_store_label: settings?.kroger_store_label ?? null, ad_items: ad.items.length }
            : {}),
        ad_error: ad.error,
    });
    return { items: ad.items.length, failed: ad.failed, error: ad.error };
}

// ---------- Open Prices ----------

async function openPricesLookup(itemName: string, barcode: string): Promise<FoundDeal | null> {
    const data = (await getJson(`${OPEN_PRICES}?product_code=${encodeURIComponent(barcode)}&order_by=-date&size=20`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    })) as { items?: OpenPrice[] };
    return openPricesDeal(itemName, data.items ?? [], new Date().toISOString().slice(0, 10));
}

// ---------- One household ----------

interface Watched {
    item_key: string;
    item_name: string;
    reason: 'list' | 'pinned' | 'usual';
    barcode: string | null;
}

/** Runs tasks a few at a time; a failed lookup is skipped, not fatal. */
async function inBatches<T, R>(items: T[], task: (item: T) => Promise<R>): Promise<(R | null)[]> {
    const results: (R | null)[] = [];
    for (let i = 0; i < items.length; i += AT_ONCE) {
        const settled = await Promise.allSettled(items.slice(i, i + AT_ONCE).map(task));
        results.push(...settled.map((s) => (s.status === 'fulfilled' ? s.value : null)));
    }
    return results;
}

/** Up to three Kroger branches a household follows, first chosen first. */
const MAX_KROGER_BRANCHES = 3;

interface KrogerBranch {
    branchId: string | null;
    locationId: string;
    label: string | null;
}

async function krogerBranches(admin: SupabaseClient, householdId: string): Promise<KrogerBranch[]> {
    const { data: rows } = await admin
        .from('store_branches')
        .select('id, source_id, name, address, created_at, stores!inner(following)')
        .eq('household_id', householdId)
        .eq('source', 'kroger')
        .eq('stores.following', true)
        .order('created_at')
        .limit(MAX_KROGER_BRANCHES);
    const branches = (rows ?? [])
        .filter((r) => typeof r.source_id === 'string')
        .map((r) => ({
            branchId: r.id as string,
            locationId: r.source_id as string,
            label: [r.name, r.address].filter(Boolean).join(', ') || null,
        }));
    if (branches.length) return branches;
    // A household that chose its store before branches existed
    const { data: settings } = await admin
        .from('deal_settings')
        .select('kroger_location_id, kroger_store_label')
        .eq('household_id', householdId)
        .maybeSingle();
    return settings?.kroger_location_id
        ? [{ branchId: null, locationId: settings.kroger_location_id, label: settings.kroger_store_label }]
        : [];
}

/**
 * The household's priced flyer items (flipp_deals_phase76): what every store
 * whose flyer Flipp sent has on sale, for the stores the household ticked in
 * the flyer picker (an empty list means all of them) and the stores it
 * follows under Our stores. Empty when flyers are off, which is the only free
 * priced source most chains offer.
 */
async function flyerItems(admin: SupabaseClient, householdId: string): Promise<FlyerItem[]> {
    const { data: settings } = await admin
        .from('flipp_settings')
        .select('enabled, merchants')
        .eq('household_id', householdId)
        .maybeSingle();
    if (!settings?.enabled) return [];

    const [{ data: flyers }, { data: followed }] = await Promise.all([
        admin.from('flipp_flyers').select('flyer_id, merchant, valid_to').eq('household_id', householdId),
        admin.from('stores').select('name').eq('household_id', householdId).eq('following', true),
    ]);
    if (!flyers?.length) return [];

    // Only the stores the household follows now: a chain it stopped following
    // stays on old items and receipts, but not in its deals
    const followedNames = (followed ?? []).map((store) => store.name as string);
    if (followedNames.length === 0) return [];

    const chosen = new Set((settings.merchants ?? []) as string[]);
    const byFlyer = new Map<number, { merchant: string; validTo: string | null }>();
    for (const flyer of flyers) {
        if (chosen.size > 0 && !chosen.has(flyer.merchant)) continue;
        if (!followsMerchant(flyer.merchant, followedNames)) continue;
        byFlyer.set(flyer.flyer_id, { merchant: flyer.merchant, validTo: flyer.valid_to });
    }
    if (byFlyer.size === 0) return [];

    const { data: items } = await admin
        .from('flipp_items')
        .select('name, brand, price_cents, flyer_id')
        .eq('household_id', householdId)
        .in('flyer_id', [...byFlyer.keys()]);

    const out: FlyerItem[] = [];
    for (const item of items ?? []) {
        const flyer = byFlyer.get(item.flyer_id);
        if (!flyer) continue;
        out.push({
            name: item.name,
            brand: item.brand,
            priceCents: item.price_cents,
            merchant: flyer.merchant,
            validTo: flyer.validTo,
        });
    }
    return out;
}

async function checkHousehold(admin: SupabaseClient, householdId: string, watched: Watched[]) {
    // No Kroger prices are fetched or kept without written permission for them
    const branches = krogerKeys() && krogerPricesAllowed() ? await krogerBranches(admin, householdId) : [];
    const useKroger = branches.length > 0;
    const flyers = await flyerItems(admin, householdId);
    const sources = [...(useKroger ? ['kroger'] : []), 'open_prices', ...(flyers.length ? ['flipp'] : [])];
    const errors: string[] = [];

    const stockRows: StockRow[] = [];
    const checkedAt = new Date().toISOString();
    const rows = (
        await inBatches(watched, async (item) => {
            const found: { source: string; deal: FoundDeal; branchId: string | null }[] = [];
            for (const branch of branches) {
                try {
                    const look = await krogerLookup(item.item_name, branch.locationId, branch.label);
                    if (look.deal) found.push({ source: 'kroger', deal: look.deal, branchId: branch.branchId });
                    // Stock is kept per store even without a sale (store_stock)
                    if (look.stock) {
                        stockRows.push(stockRow(item, branch.locationId, look.stock.productName, look.stock.level, checkedAt));
                    }
                } catch (err) {
                    errors.push(`Kroger: ${err instanceof Error ? err.message : 'failed'}`);
                }
            }
            if (item.barcode) {
                try {
                    const deal = await openPricesLookup(item.item_name, item.barcode);
                    if (deal) found.push({ source: 'open_prices', deal, branchId: null });
                } catch (err) {
                    errors.push(`Open Prices: ${err instanceof Error ? err.message : 'failed'}`);
                }
            }
            // The stores' own flyers: every chain Flipp carries, not Kroger alone
            for (const deal of flippDeals(item.item_name, flyers)) {
                found.push({ source: 'flipp', deal, branchId: null });
            }
            // A paid weekly-ad provider would add its lookup here, behind its own secret
            return found.map(({ source, deal, branchId }) => dealRow(householdId, item, source, deal, branchId));
        })
    ).flatMap((r) => r ?? []);

    // This look replaces the last one all at once (atomic_deal_replace_phase64):
    // a failed insert leaves the old rows in place instead of an empty tab
    const { error: replaceError } = await admin.rpc('replace_household_deals', {
        household_id_input: householdId,
        rows_input: rows,
    });
    if (replaceError) throw replaceError;

    // What each Kroger store says it has, replaced in the same look
    const { error: stockError } = await admin.rpc('replace_household_stock', {
        household_id_input: householdId,
        rows_input: stockRows,
    });
    if (stockError) throw stockError;

    const lastError = errors.length ? [...new Set(errors)].slice(0, 3).join('; ').slice(0, 300) : null;
    await admin.from('deal_runs').upsert({
        household_id: householdId,
        last_run_at: new Date().toISOString(),
        items_checked: watched.length,
        sources,
        last_error: lastError,
    });
    return { checked: watched.length, found: rows.length, stock: stockRows.length, sources, error: lastError };
}

// ---------- Flipp flyers ----------

/**
 * The daily job also refreshes the flyers of households that turned them on
 * (flipp_flyers_phase68, Dec 7, 2026). The work lives in flipp-flyers, which
 * skips any household looked at in the past 20 hours; it is called here rather
 * than fetched directly so the ZIP and Flipp's answers stay in one place.
 * Without FLIPP_HOOK_SECRET nothing happens, as with the other secrets.
 */
async function refreshFlipp(url: string): Promise<{ looked?: number; error?: string; skipped?: string }> {
    const secret = Deno.env.get('FLIPP_HOOK_SECRET');
    if (!secret) return { skipped: 'FLIPP_HOOK_SECRET is not set' };
    try {
        const response = await fetch(`${url}/functions/v1/flipp-flyers`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-flipp-secret': secret },
            body: JSON.stringify({ action: 'all' }),
            signal: AbortSignal.timeout(FLIPP_TIMEOUT_MS),
        });
        const answer = (await response.json().catch(() => null)) as { looked?: number; error?: string } | null;
        if (!response.ok) return { error: answer?.error ?? `flipp-flyers answered ${response.status}` };
        return { looked: answer?.looked ?? 0 };
    } catch (err) {
        return { error: err instanceof Error ? err.message : 'The flyer refresh failed' };
    }
}

// ---------- Requests ----------

serve('find-deals', async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

    let body: { action?: string; zip?: unknown; lat?: unknown; lon?: unknown; householdId?: unknown };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Bad request' }, 400);
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    // The daily job: every household, then the digest
    if (body.action === 'all') {
        const secret = Deno.env.get('DEALS_HOOK_SECRET');
        if (!secret || !sameSecret(req.headers.get('x-deals-secret') ?? '', secret)) return json({ error: 'Not allowed' }, 401);
        const { data: households, error } = await admin.from('households').select('id');
        if (error) return json({ error: error.message }, 500);
        const summary = [];
        for (const { id } of households ?? []) {
            try {
                const { data: watched } = await admin.rpc('watched_items', { household_id_input: id });
                if (!watched?.length) continue;
                const result = await checkHousehold(admin, id, watched as Watched[]);
                if (result.found) await admin.rpc('notify_household_deals', { household_id_input: id });
                summary.push({ checked: result.checked, found: result.found });
            } catch {
                summary.push({ failed: true });
            }
        }
        // Then the weekly ads, one look per store
        const { data: runs } = await admin.from('deal_runs').select('household_id, ad_run_at');
        const adAge = new Map((runs ?? []).map((r) => [r.household_id as string, r.ad_run_at ? new Date(r.ad_run_at as string).getTime() : 0]));
        const shared = new Map<string, Promise<FetchedAd>>();
        let ads = 0;
        for (const { id } of households ?? []) {
            if (Date.now() - (adAge.get(id) ?? 0) < AD_DAILY_MS) continue;
            try {
                const result = await refreshAd(admin, id, shared);
                if (!('skipped' in result)) ads++;
            } catch {
                // One household's failure doesn't stop the rest
            }
        }
        // Then the flyers, for the households that turned them on
        const flipp = await refreshFlipp(url);
        return json({ households: summary.length, summary, ads, flipp });
    }

    // Everything else is for someone signed in, acting as themselves
    const authorization = req.headers.get('Authorization') ?? '';
    const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
        auth: { persistSession: false },
        global: { headers: { Authorization: authorization } },
    });
    const { data: userData } = await asCaller.auth.getUser();
    if (!userData?.user) return json({ error: 'Sign in first.' }, 401);

    if (body.action === 'status') {
        return json({ kroger: !!krogerKeys(), krogerPrices: krogerPricesAllowed() });
    }

    if (body.action === 'locations') {
        const hasPoint =
            typeof body.lat === 'number' && typeof body.lon === 'number' &&
            Math.abs(body.lat) <= 90 && Math.abs(body.lon) <= 180;
        const hasZip = typeof body.zip === 'string' && /^\d{5}$/.test(body.zip);
        if (!hasPoint && !hasZip) return json({ error: 'Enter a 5-digit ZIP code.' }, 400);
        if (!krogerKeys())
            return json(
                {
                    error: "Kroger's free API isn't turned on yet: KROGER_CLIENT_ID and KROGER_CLIENT_SECRET are not set on the project.",
                    configured: false,
                },
                400,
            );
        const { data: person } = await admin.from('people').select('id').eq('user_id', userData.user.id).maybeSingle();
        if (!person?.id) return json({ error: 'Sign in first.' }, 401);
        const allowed = await takeRateLimit(admin, String(person.id), 'find-deals-locations', 20, 3600);
        if (!allowed) return json({ error: "You've looked up store locations a lot this hour. Try again soon." }, 429);
        try {
            return json({
                stores: await krogerStores(hasPoint ? { lat: body.lat as number, lon: body.lon as number } : { zip: body.zip as string }),
            });
        } catch {
            return json({ error: "Kroger's store list couldn't be reached. Try again in a moment." }, 502);
        }
    }

    if (body.action === 'check') {
        if (typeof body.householdId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.householdId)) return json({ error: 'Bad request' }, 400);
        if (krogerKeys() && !krogerPricesAllowed()) return json({ error: KROGER_TERMS }, 403);
        // watched_items() refuses anyone who isn't a member, so this also checks the caller
        const { data: watched, error } = await asCaller.rpc('watched_items', { household_id_input: body.householdId });
        if (error) return json({ error: error.message }, 403);
        const { data: run } = await admin.from('deal_runs').select('last_run_at').eq('household_id', body.householdId).maybeSingle();
        if (run?.last_run_at && Date.now() - new Date(run.last_run_at).getTime() < CHECK_EVERY_MS) {
            return json({ fresh: true });
        }
        try {
            return json(await checkHousehold(admin, body.householdId, (watched ?? []) as Watched[]));
        } catch (err) {
            return json({ error: err instanceof Error ? err.message : 'The deals check failed.' }, 500);
        }
    }

    if (body.action === 'ad') {
        if (typeof body.householdId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.householdId)) return json({ error: 'Bad request' }, 400);
        // watched_items() refuses anyone who isn't a member, so this checks the caller
        const { error } = await asCaller.rpc('watched_items', { household_id_input: body.householdId });
        if (error) return json({ error: error.message }, 403);
        if (!krogerKeys()) return json({ error: 'Kroger deals are not set up yet.' }, 400);
        if (!krogerPricesAllowed()) return json({ error: KROGER_TERMS }, 403);
        const [{ data: run }, { data: settings }] = await Promise.all([
            admin.from('deal_runs').select('ad_run_at, ad_location_id').eq('household_id', body.householdId).maybeSingle(),
            admin.from('deal_settings').select('kroger_location_id').eq('household_id', body.householdId).maybeSingle(),
        ]);
        if (!settings?.kroger_location_id) return json({ error: 'Choose a Kroger branch under Shopping > Our stores first.' }, 400);
        const sameStore = run?.ad_location_id === settings.kroger_location_id;
        if (sameStore && run?.ad_run_at && Date.now() - new Date(run.ad_run_at).getTime() < AD_EVERY_MS) {
            return json({ fresh: true });
        }
        try {
            return json(await refreshAd(admin, body.householdId));
        } catch (err) {
            return json({ error: err instanceof Error ? err.message : 'The weekly ad could not be fetched.' }, 500);
        }
    }

    return json({ error: 'Unknown action' }, 400);
});
