import { describe, expect, it } from 'vitest';
import { followsMerchant, storeForMerchant, storeKey } from './storeMatch';

const store = (name: string) => ({ id: name.toLowerCase(), name });

describe('store keys', () => {
    it('drops the words that say what kind of shop it is', () => {
        expect(storeKey('Walmart Supercenter')).toBe('walmart');
        expect(storeKey('Sprouts Farmers Market')).toBe('sprouts');
        expect(storeKey('Costco Wholesale')).toBe('costco');
        expect(storeKey('Kroger Marketplace')).toBe('kroger');
        expect(storeKey('Dollar General Market')).toBe('dollargeneral');
    });

    it('keeps the words that name the shop', () => {
        expect(storeKey('Food Lion')).toBe('foodlion');
        expect(storeKey('Family Dollar')).toBe('familydollar');
        expect(storeKey('Dollar General')).toBe('dollargeneral');
    });

    it('ignores punctuation sponsors and case', () => {
        expect(storeKey('H-E-B')).toBe('heb');
        expect(storeKey('H. E. B.')).toBe('heb');
        expect(storeKey("Trader Joe's")).toBe('traderjoes');
        expect(storeKey('H.G. Hill')).toBe('hghill');
        expect(storeKey('BI-LO')).toBe('bilo');
        expect(storeKey('ALDI')).toBe('aldi');
    });

    it('settles the names whose words differ', () => {
        expect(storeKey('Real Canadian Superstore')).toBe('superstore');
        expect(storeKey('WinCo Foods')).toBe('winco');
        expect(storeKey('CVS Pharmacy')).toBe('cvs');
    });
});

describe('following only the stores a household keeps', () => {
    const followed = ['Kroger', 'Walmart', 'H.G. Hill Food Stores'];

    it('matches a flyer merchant onto the followed names', () => {
        expect(followsMerchant('Kroger', followed)).toBe(true);
        expect(followsMerchant('Walmart Supercenter', followed)).toBe(true);
        expect(followsMerchant('H.G. Hill', followed)).toBe(true);
    });

    it('leaves out a chain the household stopped following', () => {
        expect(followsMerchant('Food Lion', followed)).toBe(false);
        expect(followsMerchant('ALDI', followed)).toBe(false);
        expect(followsMerchant('Kroger', [])).toBe(false);
    });
});

describe('a flyer merchant onto the household stores', () => {
    const ours = [
        store('Kroger'),
        store('Food Lion'),
        store('ALDI'),
        store('Walmart'),
        store('Dollar General'),
        store('H.G. Hill'),
        store('Sprouts'),
        store('H-E-B'),
    ];

    it('finds the same store however it is written', () => {
        expect(storeForMerchant('Kroger', ours)?.name).toBe('Kroger');
        expect(storeForMerchant('Kroger Marketplace', ours)?.name).toBe('Kroger');
        expect(storeForMerchant('Walmart Supercenter', ours)?.name).toBe('Walmart');
        expect(storeForMerchant('Walmart Neighborhood Market', ours)?.name).toBe('Walmart');
        expect(storeForMerchant('Sprouts Farmers Market', ours)?.name).toBe('Sprouts');
        expect(storeForMerchant('Dollar General Market', ours)?.name).toBe('Dollar General');
        expect(storeForMerchant('H-E-B Plus!', ours)?.name).toBe('H-E-B');
        expect(storeForMerchant('ALDI', ours)?.name).toBe('ALDI');
        expect(storeForMerchant('Food Lion', ours)?.name).toBe('Food Lion');
    });

    it('leaves a store the household does not shop at alone', () => {
        expect(storeForMerchant('Publix', ours)).toBeNull();
        expect(storeForMerchant('Costco Wholesale', ours)).toBeNull();
        expect(storeForMerchant("Sam's Club", ours)).toBeNull();
    });

    it('never pairs the dollar stores with each other', () => {
        const dollars = [store('Dollar General'), store('Family Dollar')];
        expect(storeForMerchant('Dollar Tree', dollars)).toBeNull();
        expect(storeForMerchant('Family Dollar', dollars)?.name).toBe('Family Dollar');
        expect(storeForMerchant('Dollar General', dollars)?.name).toBe('Dollar General');
    });

    it('does not match on a very short name', () => {
        expect(storeForMerchant('Maxi', [store("Maxim's Market")])).toBeNull();
        expect(storeForMerchant('IGA', [store('IGA')])?.name).toBe('IGA');
    });

    it('says nothing when the household has no stores', () => {
        expect(storeForMerchant('Kroger', [])).toBeNull();
    });
});
