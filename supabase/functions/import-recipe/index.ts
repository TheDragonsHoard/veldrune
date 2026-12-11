import { serve } from '../_shared/serve.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';
import {
    isAddressLiteral,
    isPrivateAddress,
    isPrivateName,
    parseTarget,
} from '../_shared/importTarget.ts';

const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 8_000;

/** Errors whose messages are safe to show to the person who pasted the link. */
class PageError extends Error {}

const DNS_TYPES = ['A', 'AAAA'] as const;

/**
 * Looks the name up right before connecting and checks every answer. Checking
 * only the address in the link would miss a name that later points somewhere
 * else (DNS rebinding). The lookup runs at each hop, just before the request,
 * so the name would have to change between the two to get through.
 */
async function assertPublicTarget(url: URL): Promise<void> {
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (isPrivateAddress(host) || isPrivateName(host)) {
        throw new PageError("That link points inside the network, which Veldrune can't reach.");
    }
    if (isAddressLiteral(host)) return;

    let answered = false;
    for (const type of DNS_TYPES) {
        let addresses: string[];
        try {
            addresses = await Deno.resolveDns(host, type);
        } catch {
            continue; // No record of that type
        }
        answered = true;
        if (addresses.some(isPrivateAddress)) {
            throw new PageError("That link points inside the network, which Veldrune can't reach.");
        }
    }
    if (!answered) throw new PageError("Couldn't find that page.");
}


async function readLimited(res: Response): Promise<string> {
    const reader = res.body?.getReader();
    if (!reader) return '';

    const chunks: Uint8Array[] = [];
    let total = 0;

    while (total < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;

        const remaining = MAX_BYTES - total;
        const piece = value.byteLength > remaining ? value.subarray(0, remaining) : value;
        chunks.push(piece);
        total += piece.byteLength;
    }
    await reader.cancel().catch(() => {
        // Only freeing the connection; the answer is already decided
    });

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return new TextDecoder().decode(merged);
}

function isTimeout(err: unknown): boolean {
    return err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
}

/** Fetches a page, checking every redirect hop against the same rules. */
async function fetchPage(start: URL): Promise<{ url: URL; html: string }> {
    let current = start;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        await assertPublicTarget(current);

        let res: Response;
        try {
            res = await fetch(current, {
                redirect: 'manual',
                signal: AbortSignal.timeout(TIMEOUT_MS),
                headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; VeldruneRecipeImport/1.0)',
                    Accept: 'text/html,application/xhtml+xml',
                },
            });
        } catch (err) {
            throw new PageError(
                isTimeout(err) ? 'That page took too long to load.' : "Couldn't open that page.",
            );
        }

        // Look the name up again: a name that repointed at a private address
        // between the check and the connection is caught here, before the answer
        // is read. Only a blind request in that window is still possible.
        await assertPublicTarget(current);

        if (res.status >= 300 && res.status < 400) {
            const location = res.headers.get('location');
            await res.body?.cancel().catch(() => {
                // Only freeing the connection; the answer is already decided
            });
            if (!location) throw new PageError("That page redirected without a destination.");

            const next = parseTarget(new URL(location, current).toString());
            if (!next) throw new PageError("That link redirects somewhere Veldrune can't open.");
            current = next;
            continue;
        }

        if (!res.ok) {
            await res.body?.cancel().catch(() => {
                // Only freeing the connection; the answer is already decided
            });

            if (res.status === 401 || res.status === 403 || res.status === 429) {
                throw new PageError(
                    "This site doesn't allow automatic recipe reading. Enter the recipe by hand and add the link in Source link.",
                );
            }
            throw new PageError(`That page returned an error (${res.status}).`);
        }

        const type = res.headers.get('content-type') ?? '';
        if (!type.includes('text/html') && !type.includes('application/xhtml')) {
            await res.body?.cancel().catch(() => {
                // Only freeing the connection; the answer is already decided
            });
            throw new PageError("That link isn't a web page.");
        }

        return { url: current, html: await readLimited(res) };
    }

    throw new PageError('That link redirected too many times.');
}

/** Finds every schema.org Recipe object in the page's JSON-LD blocks. */
function extractRecipeNodes(html: string): Record<string, unknown>[] {
    const nodes: Record<string, unknown>[] = [];
    const pattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

    for (const match of html.matchAll(pattern)) {
        let parsed: unknown;
        try {
            parsed = JSON.parse(match[1].trim());
        } catch {
            continue;
        }
        collectRecipes(parsed, nodes);
    }
    return nodes;
}

function isRecipeType(type: unknown): boolean {
    if (typeof type === 'string') return type === 'Recipe';
    if (Array.isArray(type)) return type.includes('Recipe');
    return false;
}

function collectRecipes(value: unknown, out: Record<string, unknown>[]): void {
    if (Array.isArray(value)) {
        for (const item of value) collectRecipes(item, out);
        return;
    }
    if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        if (isRecipeType(obj['@type'])) out.push(obj);
        if (obj['@graph']) collectRecipes(obj['@graph'], out);
    }
}

/** Strips tags, decodes common entities, and collapses whitespace. */
function cleanText(text: string): string {
    return text
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&#x27;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function parseServings(value: unknown): number | null {
    const first = Array.isArray(value) ? value[0] : value;
    const match = String(first ?? '').match(/\d+/);
    if (!match) return null;
    const amount = Number(match[0]);
    return amount > 0 && amount <= 500 ? amount : null;
}

/** Steps can be plain strings, HowToStep objects, or HowToSection groups. */
function flattenInstructions(value: unknown): string[] {
    if (typeof value === 'string') return [cleanText(value)];
    if (Array.isArray(value)) return value.flatMap(flattenInstructions);
    if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        if (obj.itemListElement) return flattenInstructions(obj.itemListElement);
        if (typeof obj.text === 'string') return [cleanText(obj.text)];
        if (typeof obj.name === 'string') return [cleanText(obj.name)];
    }
    return [];
}

/**
 * Splits a leading amount from an ingredient line, e.g. "2 cups flour"
 * becomes quantity "2 cups" and name "flour". Lines without an amount stay whole.
 */
const LEADING_AMOUNT =
    /^((?:\d+\s+)?\d+(?:[/.]\d+)?|[¼½¾⅓⅔⅛])(\s*(?:-|–|to)\s*\d+(?:[/.]\d+)?)?\s*(?:cups?|tbsps?|tablespoons?|tsps?|teaspoons?|lbs?|pounds?|oz|ounces?|g|grams?|kg|ml|l|liters?|cans?|cloves?|pieces?|slices?|sticks?|packages?|pkgs?|bunches?)?\s+(.+)$/i;

function parseIngredient(raw: string): { name: string; quantity: string } {
    const text = cleanText(raw);
    const match = text.match(LEADING_AMOUNT);
    if (match && match[3]) {
        return {
            name: match[3].slice(0, 120),
            quantity: text.slice(0, text.length - match[3].length).trim().slice(0, 60),
        };
    }
    return { name: text.slice(0, 120), quantity: '' };
}

/** Minutes from an ISO 8601 duration such as PT1H15M or P0DT45M, or null. */
function parseDuration(value: unknown): number | null {
    if (typeof value !== 'string') return null;
    const match = value.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
    if (!match) return null;
    const minutes =
        Number(match[1] ?? 0) * 1440 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0) + Math.round(Number(match[4] ?? 0) / 60);
    return minutes > 0 && minutes <= 2880 ? minutes : null;
}

/** The recipe's main image address: a string, a list, or an ImageObject. */
function pickImageUrl(value: unknown, pageUrl: string): string | null {
    let raw: unknown = value;
    if (Array.isArray(raw)) raw = raw[0];
    if (raw && typeof raw === 'object') raw = (raw as Record<string, unknown>).url;
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
        return new URL(raw.trim(), pageUrl).toString();
    } catch {
        return null;
    }
}

const IMAGE_MAX_BYTES = 3_000_000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Downloads the recipe's photo with the same address and redirect checks as the page,
 * and returns it as a data URL. Any problem returns null; the recipe imports without it.
 */
async function fetchImage(raw: string): Promise<string | null> {
    const start = parseTarget(raw);
    if (!start) return null;
    let current: URL = start;

    try {
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
            await assertPublicTarget(current);

            const res: Response = await fetch(current, {
                redirect: 'manual',
                signal: AbortSignal.timeout(TIMEOUT_MS),
                headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; VeldruneRecipeImport/1.0)',
                    Accept: 'image/jpeg,image/png,image/webp',
                },
            });

            // Look the name up again for the same reason as the page's fetch
            await assertPublicTarget(current);

            if (res.status >= 300 && res.status < 400) {
                const location = res.headers.get('location');
                await res.body?.cancel().catch(() => {
                    // Only freeing the connection; the answer is already decided
                });
                const next: URL | null = location ? parseTarget(new URL(location, current).toString()) : null;
                if (!next) return null;
                current = next;
                continue;
            }

            const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
            const declared = Number(res.headers.get('content-length') ?? 0);
            if (!res.ok || !IMAGE_TYPES.includes(type) || declared > IMAGE_MAX_BYTES) {
                await res.body?.cancel().catch(() => {
                    // Only freeing the connection; the answer is already decided
                });
                return null;
            }

            const bytes = new Uint8Array(await res.arrayBuffer());
            if (bytes.byteLength === 0 || bytes.byteLength > IMAGE_MAX_BYTES) return null;

            let binary = '';
            for (let i = 0; i < bytes.length; i += 0x8000) {
                binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            }
            return `data:${type};base64,${btoa(binary)}`;
        }
    } catch {
        return null;
    }
    return null;
}

function toRecipe(node: Record<string, unknown>, sourceUrl: string) {
    const title = cleanText(String(node.name ?? '')).slice(0, 120);
    const description = cleanText(String(node.description ?? '')).slice(0, 500);
    const prepMinutes = parseDuration(node.prepTime);
    const totalMinutes = parseDuration(node.totalTime);
    // Some sites give only total time; the rest after prep counts as cooking
    const cookMinutes =
        parseDuration(node.cookTime) ??
        (totalMinutes !== null && prepMinutes !== null && totalMinutes > prepMinutes ? totalMinutes - prepMinutes : null);

    const rawIngredients = Array.isArray(node.recipeIngredient) ? node.recipeIngredient : [];
    const ingredients = rawIngredients
        .filter((item): item is string => typeof item === 'string')
        .map(parseIngredient)
        .filter((item) => item.name.length > 0)
        .slice(0, 80);

    const instructions = flattenInstructions(node.recipeInstructions)
        .filter(Boolean)
        .join('\n')
        .slice(0, 10000);

    return {
        title: title || 'Imported recipe',
        servings: parseServings(node.recipeYield),
        ingredients,
        instructions,
        sourceUrl,
        description: description || null,
        prepMinutes,
        cookMinutes,
        imageUrl: pickImageUrl(node.image, sourceUrl),
    };
}

serve('import-recipe', async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }
    if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '');
    if (!jwt) return json({ error: 'Please sign in first.' }, 401);

    const admin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { persistSession: false } },
    );

    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData.user) return json({ error: 'Please sign in first.' }, 401);

    // The body and the link are checked before the person is looked up and
    // counted, so a typo or a private link doesn't spend the hour's imports
    let body: { url?: unknown };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Invalid request.' }, 400);
    }
    if (typeof body.url !== 'string') {
        return json({ error: 'Paste a link to a recipe.' }, 400);
    }

    const start = parseTarget(body.url);
    if (!start) {
        return json({ error: "That link can't be opened. Use a full http or https address." }, 400);
    }

    // Rate-limited per person, so one sign-in can't hammer recipe sites
    const { data: person } = await admin
        .from('people')
        .select('id')
        .eq('user_id', userData.user.id)
        .maybeSingle();
    if (!person) return json({ error: 'Create a household before importing a recipe.' }, 400);
    try {
        if (!(await takeRateLimit(admin, person.id, 'import_recipe', 20, 3600))) {
            return json({ error: "You've imported a lot of recipes this hour. Try again soon." }, 429);
        }
    } catch (err) {
        // Never log the address someone pasted; its error message can carry the link
        console.error('Rate limit check failed:', err instanceof Error ? err.name : typeof err);
        return json({ error: 'Something went wrong importing that recipe.' }, 500);
    }

    try {
        const page = await fetchPage(start);
        const node = extractRecipeNodes(page.html)[0];

        if (!node) {
            return json(
                { error: 'No recipe was found on that page. You can fill it in by hand.' },
                422,
            );
        }

        const recipe = toRecipe(node, page.url.toString());
        // The photo is a bonus: if it can't be fetched, the recipe imports without it
        const imageData = recipe.imageUrl ? await fetchImage(recipe.imageUrl) : null;
        return json({ recipe: { ...recipe, imageData } });
    } catch (err) {
        if (err instanceof PageError) return json({ error: err.message }, 422);
        // Never log the address someone pasted; its error message can carry the link
        console.error('Recipe import failed:', err instanceof Error ? err.name : typeof err);
        return json({ error: 'Something went wrong importing that recipe.' }, 500);
    }
});
