/*
  The weekly offers adapters (offers build, part 3, Dec 10, 2026).

  Every source of offers is an adapter with the same shape: it takes what its
  source gives and returns clean offer lines, or the reason it can't. The
  offer-sources Edge Function runs them on the server only and writes the
  lines as the service role; the browser never writes an offer.

    manual        a deal a member typed in (store, product, price, dates)
    flyer_upload  a flyer read on the member's phone, as the lines they checked;
                  or, when the paid vision reader is turned on, the photo itself
    licensed      a licensed store feed: a stub until one is chosen and its key
                  set (owner's rule: paid services wait until the app earns)

  Pure: no Deno or database code, so Vitest tests it (offerAdapters.test.ts).
*/

export const MAX_TYPED_OFFERS = 20;
export const MAX_FLYER_LINES = 200;
export const MAX_PRICE_CENTS = 9_999_999;
/** Offers with no end date are treated as ending this many days after they start. */
export const DEFAULT_OFFER_DAYS = 7;
export const OFFER_CALLS_PER_HOUR = 60;

/** One offer, ready to be written. */
export interface OfferLine {
    product: string;
    priceCents: number;
    unit: string;
    startsOn: string | null;
    endsOn: string | null;
}

export type AdapterResult =
    | { ok: true; lines: OfferLine[]; skipped: number }
    | { ok: false; error: string };

export interface OfferAdapter {
    source: 'manual' | 'flyer_upload' | 'licensed';
    label: string;
    /** Turns what the caller sent into offer lines. */
    prepare(input: unknown, env: AdapterEnv): AdapterResult;
}

/** What an adapter may know of the server: which secrets are set. Never their values. */
export interface AdapterEnv {
    visionReader: boolean;
    licensedFeed: boolean;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function isRealDay(value: string): boolean {
    if (!DAY.test(value)) return false;
    const date = new Date(`${value}T12:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function cleanText(value: unknown, max: number): string | null {
    if (typeof value !== 'string') return null;
    const text = value.replace(/\s+/g, ' ').trim();
    return text.length > 0 ? text.slice(0, max) : null;
}

function cleanDay(value: unknown): string | null | undefined {
    if (value === null || value === undefined || value === '') return null;
    return typeof value === 'string' && isRealDay(value) ? value : undefined;
}

/** One line as the person sent it, checked; a reason when it can't be used. */
export function readOfferLine(raw: unknown, dates?: { startsOn: unknown; endsOn: unknown }):
    | { ok: true; line: OfferLine }
    | { ok: false; error: string } {
    if (!raw || typeof raw !== 'object') return { ok: false, error: 'A deal needs a product and a price.' };
    const row = raw as Record<string, unknown>;
    const product = cleanText(row.product, 200);
    if (!product) return { ok: false, error: 'A deal needs a product.' };
    const price = row.priceCents;
    if (typeof price !== 'number' || !Number.isInteger(price) || price < 1 || price > MAX_PRICE_CENTS) {
        return { ok: false, error: `${product} needs a price above $0.00.` };
    }
    const unit = cleanText(row.unit, 40) ?? 'each';
    const startsOn = cleanDay(dates ? dates.startsOn : row.startsOn);
    const endsOn = cleanDay(dates ? dates.endsOn : row.endsOn);
    if (startsOn === undefined || endsOn === undefined) {
        return { ok: false, error: 'Use real dates for when the deal starts and ends.' };
    }
    if (startsOn && endsOn && endsOn < startsOn) {
        return { ok: false, error: 'A deal can’t end before it starts.' };
    }
    return { ok: true, line: { product, priceCents: price, unit, startsOn, endsOn } };
}

export const manualAdapter: OfferAdapter = {
    source: 'manual',
    label: 'Typed in',
    prepare(input) {
        const offers = (input as { offers?: unknown } | null)?.offers;
        if (!Array.isArray(offers) || offers.length === 0) return { ok: false, error: 'Add at least one deal.' };
        if (offers.length > MAX_TYPED_OFFERS) {
            return { ok: false, error: `Add up to ${MAX_TYPED_OFFERS} deals at a time.` };
        }
        const lines: OfferLine[] = [];
        for (const raw of offers) {
            const read = readOfferLine(raw);
            if (!read.ok) return read;
            lines.push(read.line);
        }
        return { ok: true, lines, skipped: 0 };
    },
};

export const flyerUploadAdapter: OfferAdapter = {
    source: 'flyer_upload',
    label: 'From a flyer',
    prepare(input, env) {
        const body = (input ?? {}) as { lines?: unknown; image?: unknown; validFrom?: unknown; validTo?: unknown };
        if (body.image !== undefined) {
            // The paid reader: off until its secret is set (owner decision 4)
            return env.visionReader
                ? { ok: false, error: 'Reading flyers on the server isn’t available yet.' }
                : { ok: false, error: 'Flyers are read on your phone for now. Choose the photo again to read it there.' };
        }
        if (!Array.isArray(body.lines) || body.lines.length === 0) {
            return { ok: false, error: 'Tick at least one price from the flyer.' };
        }
        if (body.lines.length > MAX_FLYER_LINES) {
            return { ok: false, error: `A flyer can save up to ${MAX_FLYER_LINES} prices.` };
        }
        const dates = { startsOn: body.validFrom, endsOn: body.validTo };
        const lines: OfferLine[] = [];
        let skipped = 0;
        for (const raw of body.lines) {
            const read = readOfferLine(raw, dates);
            if (read.ok) lines.push(read.line);
            else if (/real dates|end before/.test(read.error)) return read;
            else skipped += 1;
        }
        if (lines.length === 0) return { ok: false, error: 'None of the ticked lines had both a product and a price.' };
        return { ok: true, lines, skipped };
    },
};

export const licensedAdapter: OfferAdapter = {
    source: 'licensed',
    label: 'Store feed',
    prepare(_input, env) {
        return env.licensedFeed
            ? { ok: false, error: 'The store feed is set up but not built yet.' }
            : { ok: false, error: 'No licensed store feed is set up.' };
    },
};

export const ADAPTERS: Record<string, OfferAdapter> = {
    manual: manualAdapter,
    flyer_upload: flyerUploadAdapter,
    licensed: licensedAdapter,
};
