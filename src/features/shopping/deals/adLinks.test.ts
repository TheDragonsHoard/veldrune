import { describe, expect, it } from 'vitest';
import { adLinks } from './adLinks';

describe('weekly ad links', () => {
    it("puts the household's stores first, each once, then the rest", () => {
        const links = adLinks(['ALDI', 'Walmart Supercenter', 'aldi', 'Farmers market']);
        expect(links.slice(0, 3).map((l) => l.name)).toEqual(['Aldi', 'Walmart', 'Farmers market']);
        expect(links[2].url).toBe('https://www.google.com/search?q=Farmers%20market%20weekly%20ad');
        expect(links.map((l) => l.name)).toEqual(['Aldi', 'Walmart', 'Farmers market', 'Kroger', 'Food Lion', 'Dollar General', 'H.G. Hill']);
    });

    it('knows the stores by their usual spellings', () => {
        expect(adLinks(['HG Hill', 'Food lion', 'Dollar General Market']).slice(0, 3).map((l) => l.name)).toEqual(['H.G. Hill', 'Food Lion', 'Dollar General']);
        expect(adLinks([]).every((l) => l.url.startsWith('https://'))).toBe(true);
    });
});
