import { describe, expect, it } from 'vitest';
import { readSpokenItem, readSpokenList, sameItem } from './spokenList';

describe('one spoken item', () => {
    it('reads amounts and units', () => {
        expect(readSpokenItem('two pounds of ground beef')).toEqual({ name: 'Ground beef', quantity: '2 pounds' });
        expect(readSpokenItem('a gallon of milk')).toEqual({ name: 'Milk', quantity: '1 gallon' });
        expect(readSpokenItem('a dozen eggs')).toEqual({ name: 'Eggs', quantity: '1 dozen' });
        expect(readSpokenItem('3 cans of black beans')).toEqual({ name: 'Black beans', quantity: '3 cans' });
        expect(readSpokenItem('half a gallon of orange juice')).toEqual({ name: 'Orange juice', quantity: '½ gallon' });
        expect(readSpokenItem('a couple of lemons')).toEqual({ name: 'Lemons', quantity: '2' });
        expect(readSpokenItem('6 apples')).toEqual({ name: 'Apples', quantity: '6' });
        expect(readSpokenItem('two loaves of bread')).toEqual({ name: 'Bread', quantity: '2 loaves' });
    });
    it('leaves plain items without a quantity', () => {
        expect(readSpokenItem('milk')).toEqual({ name: 'Milk', quantity: null });
        expect(readSpokenItem('an onion')).toEqual({ name: 'Onion', quantity: null });
        expect(readSpokenItem('canola oil')).toEqual({ name: 'Canola oil', quantity: null });
        expect(readSpokenItem('boxed mac and cheese')).toEqual({ name: 'Boxed mac and cheese', quantity: null });
    });
    it('drops filler words', () => {
        expect(readSpokenItem('we need some paper towels')).toEqual({ name: 'Paper towels', quantity: null });
        expect(readSpokenItem('add two bags of rice please')).toEqual({ name: 'Rice', quantity: '2 bags' });
        expect(readSpokenItem('um')).toEqual({ name: 'Um', quantity: null });
        expect(readSpokenItem('a dozen')).toBeNull();
    });
});

describe('a spoken list', () => {
    it('splits on commas, and, then, plus', () => {
        expect(readSpokenList('Two pounds of chicken, milk and a dozen eggs then bananas plus 3 cans of tomatoes')).toEqual([
            { name: 'Chicken', quantity: '2 pounds' },
            { name: 'Milk', quantity: null },
            { name: 'Eggs', quantity: '1 dozen' },
            { name: 'Bananas', quantity: null },
            { name: 'Tomatoes', quantity: '3 cans' },
        ]);
    });
    it('drops repeats', () => {
        expect(readSpokenList('milk, eggs, Milk, egg').map((i) => i.name)).toEqual(['Milk', 'Eggs']);
    });
    it('matches plurals', () => {
        expect(sameItem('Tomatoes', 'tomato')).toBe(true);
        expect(sameItem('Eggs', 'egg')).toBe(true);
        expect(sameItem('Rice', 'Ric')).toBe(false);
    });
});
