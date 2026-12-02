import { describe, expect, it } from 'vitest';
import { cardCode, daysUntil, expiryText, pointsText, scalableSvg, sortCards } from './rewardsCards';

describe('cardCode', () => {
    it('draws a scanned barcode in the format it was read', () => {
        expect(cardCode({ member_number: '4400 1234', barcode_value: '440012345678', barcode_format: 'upc_a' })).toEqual({
            value: '440012345678',
            format: 'UPCA',
            square: false,
        });
    });

    it('marks QR codes as square', () => {
        expect(cardCode({ member_number: null, barcode_value: 'TGT-998', barcode_format: 'qr_code' })?.square).toBe(true);
    });

    it('falls back to Code 128 for unknown formats', () => {
        expect(cardCode({ member_number: null, barcode_value: 'X1', barcode_format: 'maxi_code' })?.format).toBe('Code128');
    });

    it('uses the typed member number without spaces or dashes', () => {
        expect(cardCode({ member_number: '111 222-333', barcode_value: null, barcode_format: null })).toEqual({
            value: '111222333',
            format: 'Code128',
            square: false,
        });
    });

    it('has nothing to draw without a number', () => {
        expect(cardCode({ member_number: '  ', barcode_value: '', barcode_format: null })).toBeNull();
    });
});

describe('pointsText', () => {
    it('formats the balance with its label', () => {
        expect(pointsText({ points: 1250, points_label: null })).toBe('1,250 points');
        expect(pointsText({ points: 4.5, points_label: 'dollars in rewards' })).toBe('4.50 dollars in rewards');
    });

    it('is empty when no balance was entered', () => {
        expect(pointsText({ points: null, points_label: 'points' })).toBeNull();
    });
});

describe('expiry', () => {
    it('counts days across months', () => {
        expect(daysUntil('2026-12-05', '2026-11-30')).toBe(5);
        expect(daysUntil('2026-11-29', '2026-11-30')).toBe(-1);
    });

    it('says how soon a card runs out', () => {
        expect(expiryText('2026-12-01', '2026-12-02')).toEqual({ text: 'Expired', soon: true });
        expect(expiryText('2026-12-02', '2026-12-02')).toEqual({ text: 'Expires today', soon: true });
        expect(expiryText('2026-12-03', '2026-12-02')).toEqual({ text: 'Expires in 1 day', soon: true });
        expect(expiryText('2027-03-01', '2026-12-02')).toEqual({ text: 'Good until Mar 1, 2027', soon: false });
        expect(expiryText(null, '2026-12-02')).toBeNull();
    });
});

describe('sortCards', () => {
    it('puts your own cards first, then by name', () => {
        const cards = [
            { owner_id: 'p2', program_name: 'Costco' },
            { owner_id: 'p1', program_name: 'target Circle' },
            { owner_id: 'p1', program_name: 'Kroger Plus' },
        ];
        expect(sortCards(cards, 'p1').map((c) => c.program_name)).toEqual(['Kroger Plus', 'target Circle', 'Costco']);
    });
});

describe('scalableSvg', () => {
    it('adds a viewBox so the picture scales', () => {
        const out = scalableSvg('<svg width="121" height="50" version="1.1">');
        expect(out).toContain('viewBox="0 0 121 50"');
        expect(out).toContain('shape-rendering="crispEdges"');
    });
});
