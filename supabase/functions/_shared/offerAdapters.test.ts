import { describe, expect, it } from 'vitest';
import {
    flyerUploadAdapter,
    licensedAdapter,
    manualAdapter,
    MAX_TYPED_OFFERS,
    readOfferLine,
} from './offerAdapters';

const OFF = { visionReader: false, licensedFeed: false };

describe('readOfferLine', () => {
    it('cleans a typed deal', () => {
        expect(readOfferLine({ product: '  Bananas ', priceCents: 59, unit: ' lb ', startsOn: '2026-12-10', endsOn: '2026-12-16' })).toEqual({
            ok: true,
            line: { product: 'Bananas', priceCents: 59, unit: 'lb', startsOn: '2026-12-10', endsOn: '2026-12-16' },
        });
    });

    it('uses each when no unit is given and allows no dates', () => {
        const read = readOfferLine({ product: 'Eggs', priceCents: 349 });
        expect(read).toEqual({ ok: true, line: { product: 'Eggs', priceCents: 349, unit: 'each', startsOn: null, endsOn: null } });
    });

    it('refuses a missing or zero price', () => {
        expect(readOfferLine({ product: 'Eggs', priceCents: 0 }).ok).toBe(false);
        expect(readOfferLine({ product: 'Eggs', priceCents: 3.5 }).ok).toBe(false);
        expect(readOfferLine({ product: 'Eggs' }).ok).toBe(false);
    });

    it('refuses a date that is not real or ends before it starts', () => {
        expect(readOfferLine({ product: 'Eggs', priceCents: 349, endsOn: '2026-02-30' }).ok).toBe(false);
        const backwards = readOfferLine({ product: 'Eggs', priceCents: 349, startsOn: '2026-12-10', endsOn: '2026-12-01' });
        expect(backwards).toEqual({ ok: false, error: 'A deal can’t end before it starts.' });
    });

    it('cuts a long name to the database limit', () => {
        const read = readOfferLine({ product: 'x'.repeat(300), priceCents: 100 });
        expect(read.ok && read.line.product.length).toBe(200);
    });
});

describe('the adapters', () => {
    it('saves typed deals, up to the limit', () => {
        expect(manualAdapter.prepare({ offers: [{ product: 'Milk', priceCents: 299 }] }, OFF)).toMatchObject({ ok: true, skipped: 0 });
        const many = Array.from({ length: MAX_TYPED_OFFERS + 1 }, () => ({ product: 'Milk', priceCents: 299 }));
        expect(manualAdapter.prepare({ offers: many }, OFF).ok).toBe(false);
        expect(manualAdapter.prepare({ offers: [] }, OFF).ok).toBe(false);
    });

    it('stops at the first bad typed deal', () => {
        const result = manualAdapter.prepare({ offers: [{ product: 'Milk', priceCents: 299 }, { product: 'Bread' }] }, OFF);
        expect(result).toEqual({ ok: false, error: 'Bread needs a price above $0.00.' });
    });

    it('gives every flyer line the flyer’s dates and skips lines without a price', () => {
        const result = flyerUploadAdapter.prepare(
            {
                validFrom: '2026-12-10',
                validTo: '2026-12-16',
                lines: [
                    { product: 'Grapes', priceCents: 199, unit: 'lb' },
                    { product: 'Header text' },
                ],
            },
            OFF,
        );
        expect(result).toEqual({
            ok: true,
            skipped: 1,
            lines: [{ product: 'Grapes', priceCents: 199, unit: 'lb', startsOn: '2026-12-10', endsOn: '2026-12-16' }],
        });
    });

    it('refuses a flyer whose dates run backwards', () => {
        const result = flyerUploadAdapter.prepare(
            { validFrom: '2026-12-16', validTo: '2026-12-10', lines: [{ product: 'Grapes', priceCents: 199 }] },
            OFF,
        );
        expect(result.ok).toBe(false);
    });

    it('keeps the paid reader and the licensed feed off until they are set up', () => {
        expect(flyerUploadAdapter.prepare({ image: 'data:image/png;base64,' }, OFF).ok).toBe(false);
        expect(licensedAdapter.prepare({}, OFF)).toEqual({ ok: false, error: 'No licensed store feed is set up.' });
    });
});
