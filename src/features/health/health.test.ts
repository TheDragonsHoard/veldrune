import { describe, expect, it } from 'vitest';
import { fitFor, flagsFor, gardenNotes, problemTags, tagsFor, type Profile } from './rules';
import { applySwaps, formatNumber, parseNumber, reviewSwaps, scaleQuantity, scaleTemplate, swapGroupFor, swapQuantity, swapSteps } from './swaps';
import { CROPS } from '../garden/guide';
import { recipeFit } from './tailor';

function profile(extra: Partial<Profile>): Profile {
    return { personId: 'p1', name: 'Ana', diets: [], allergies: [], avoid: [], conditions: [], ...extra };
}

describe('reading ingredients', () => {
    it('knows dairy, but not the look-alikes', () => {
        expect(tagsFor('2 tbsp unsalted butter').has('dairy')).toBe(true);
        expect(tagsFor('peanut butter').has('dairy')).toBe(false);
        expect(tagsFor('unsweetened almond milk').has('dairy')).toBe(false);
        expect(tagsFor('almond milk').has('tree_nut')).toBe(true);
        expect(tagsFor('coconut milk').has('dairy')).toBe(false);
        expect(tagsFor('cream of tartar').has('dairy')).toBe(false);
        expect(tagsFor('butternut squash').has('dairy')).toBe(false);
    });

    it('tells eggs from eggplant and ham from graham', () => {
        expect(tagsFor('2 large eggs').has('egg')).toBe(true);
        expect(tagsFor('eggplant').has('egg')).toBe(false);
        expect(tagsFor('ham hock').has('pork')).toBe(true);
        expect(tagsFor('graham crackers').has('pork')).toBe(false);
        expect(tagsFor('nutmeg').has('egg')).toBe(false);
    });

    it('treats wheat as gluten and catches hidden sources', () => {
        const flour = tagsFor('all-purpose flour');
        expect(flour.has('wheat') && flour.has('gluten')).toBe(true);
        expect(tagsFor('soy sauce').has('gluten')).toBe(true);
        expect(tagsFor('tamari').has('gluten')).toBe(false);
        expect(tagsFor('almond flour').has('gluten')).toBe(false);
        expect(tagsFor('barley').has('gluten')).toBe(true);
        expect(tagsFor('worcestershire sauce').has('fish')).toBe(true);
    });

    it('knows chicken from chickpeas, and wine from vinegar', () => {
        expect(tagsFor('chickpeas').has('poultry')).toBe(false);
        expect(tagsFor('chicken thighs').has('poultry')).toBe(true);
        expect(tagsFor('red wine vinegar').has('alcohol')).toBe(false);
        expect(tagsFor('dry red wine').has('alcohol')).toBe(true);
    });
});

describe('flags', () => {
    const shortRibs = [{ name: 'Bone-in short ribs' }, { name: 'Dry red wine' }, { name: 'Shallots' }, { name: 'Beef stock' }, { name: 'Butter' }];

    it('puts allergies first and explains each flag', () => {
        const flags = flagsFor(profile({ allergies: ['milk'], diets: ['no_alcohol'] }), shortRibs);
        expect(flags[0]).toMatchObject({ ingredient: 'Butter', severity: 'allergy' });
        expect(flags.some((f) => f.ingredient === 'Dry red wine' && f.severity === 'avoid')).toBe(true);
        expect(fitFor(flags)).toBe('conflict');
    });

    it('flags meat for vegetarians and fits a vegetable dish', () => {
        expect(fitFor(flagsFor(profile({ diets: ['vegetarian'] }), shortRibs))).toBe('conflict');
        expect(fitFor(flagsFor(profile({ diets: ['vegetarian'] }), [{ name: 'Arborio rice' }, { name: 'Mushrooms' }]))).toBe('fits');
    });

    it('marks health conditions as limits, not bans', () => {
        const flags = flagsFor(profile({ conditions: ['high_blood_pressure'] }), [{ name: 'soy sauce' }, { name: 'rice' }]);
        expect(flags).toHaveLength(1);
        expect(fitFor(flags)).toBe('caution');
    });

    it('catches kosher meat with dairy, and free-text avoids', () => {
        const kosher = flagsFor(profile({ diets: ['kosher'] }), [{ name: 'chicken breast' }, { name: 'parmesan' }]);
        expect(kosher.some((f) => f.why.startsWith('Kosher: meat'))).toBe(true);
        const avoid = flagsFor(profile({ avoid: ['cilantro'] }), [{ name: 'Fresh cilantro' }]);
        expect(avoid[0]).toMatchObject({ severity: 'avoid', why: 'Avoids cilantro' });
    });

    it('lists the tags a person needs swapped', () => {
        const tags = problemTags(profile({ diets: ['gluten_free'], allergies: ['egg'], conditions: ['reflux'] }));
        expect([...tags].sort()).toEqual(['egg', 'gluten']);
    });
});

describe('amounts', () => {
    it('reads and writes recipe numbers', () => {
        expect(parseNumber('1 1/2 cups')).toBe(1.5);
        expect(parseNumber('1½ cups')).toBe(1.5);
        expect(parseNumber('¾ cup')).toBe(0.75);
        expect(parseNumber('2.5 lb')).toBe(2.5);
        expect(parseNumber('a pinch')).toBeNull();
        expect(formatNumber(0.75)).toBe('¾');
        expect(formatNumber(1.5)).toBe('1½');
        expect(formatNumber(2)).toBe('2');
    });

    it('scales quantities and templates', () => {
        expect(scaleQuantity('1 cup', 0.75)).toBe('¾ cup');
        expect(scaleQuantity('1/2 cup', 0.5)).toBe('¼ cup');
        expect(scaleQuantity('a pinch', 2)).toBe('a pinch');
        expect(scaleTemplate('1 tbsp ground flaxseed + 3 tbsp water', 2)).toBe('2 tbsp ground flaxseed + 6 tbsp water');
    });
});

describe('swaps', () => {
    it('finds the right group', () => {
        expect(swapGroupFor('unsalted butter')?.key).toBe('butter');
        expect(swapGroupFor('peanut butter')?.key).toBe('peanut-butter');
        expect(swapGroupFor('buttermilk')?.key).toBe('buttermilk');
        expect(swapGroupFor('2 large eggs')?.key).toBe('egg');
        expect(swapGroupFor('eggplant')).toBeNull();
        expect(swapGroupFor('almond flour')).toBeNull();
        expect(swapGroupFor('Dry red wine')?.key).toBe('wine');
    });

    it('works out the new amount', () => {
        const butter = swapGroupFor('butter')!.options.find((o) => o.name === 'Olive oil')!;
        expect(swapQuantity(butter, '1 cup')).toBe('¾ cup');
        const flax = swapGroupFor('egg')!.options[0];
        expect(swapQuantity(flax, '2')).toBe('2 tbsp ground flaxseed + 6 tbsp water');
    });

    it('says what each swap clears and what it brings in', () => {
        const options = swapGroupFor('all-purpose flour')!.options;
        const reviews = reviewSwaps('all-purpose flour', options, new Set(['gluten', 'tree_nut']));
        const gf = reviews.find((r) => r.option.name.startsWith('Gluten-free'))!;
        const almond = reviews.find((r) => r.option.name === 'Almond flour')!;
        expect(gf.clears).toContain('gluten');
        expect(gf.adds).toEqual([]);
        expect(almond.adds).toEqual(['tree_nut']);
    });

    it('applies swaps and writes the steps', () => {
        const egg = swapGroupFor('egg')!.options[0];
        const { ingredients, applied } = applySwaps(
            [{ name: 'Flour', quantity: '2 cups' }, { name: 'Eggs', quantity: '2' }],
            new Map([[1, egg]]),
        );
        expect(ingredients[1]).toEqual({ name: 'Flax egg (ground flaxseed and water)', quantity: '2 tbsp ground flaxseed + 6 tbsp water' });
        const steps = swapSteps(applied);
        expect(steps).toHaveLength(1);
        expect(steps[0]).toContain('Swapped Eggs for Flax egg');
        expect(steps[0]).toContain('gel 5 minutes');
    });

    it('leaves things out and takes your own swap', () => {
        const { ingredients, applied } = applySwaps(
            [{ name: 'Cilantro', quantity: '¼ cup' }, { name: 'Walnuts', quantity: '1 cup' }, { name: 'Salt', quantity: '' }],
            new Map([
                [0, { name: '', omit: true }],
                [1, { name: 'Toasted sunflower seeds', quantity: '¾ cup' }],
            ]),
        );
        expect(ingredients).toEqual([{ name: 'Toasted sunflower seeds', quantity: '¾ cup' }, { name: 'Salt', quantity: '' }]);
        expect(swapSteps(applied)).toEqual(['Leave out the cilantro.', 'Swapped Walnuts for Toasted sunflower seeds (1 cup → ¾ cup).']);
        expect(swapQuantity({ name: 'X', quantity: ' ' }, '2 cups')).toBe('2 cups');
    });
});

describe('garden notes', () => {
    it('only name crops the guide knows', () => {
        const keys = new Set(CROPS.map((c) => c.key));
        const all = ['diabetes', 'high_blood_pressure', 'high_cholesterol', 'kidney_stones', 'kidney_disease', 'gout', 'reflux', 'ibs', 'blood_thinners', 'pregnancy'];
        for (const note of gardenNotes({ conditions: all })) expect(keys.has(note.cropKey), note.cropKey).toBe(true);
    });
});

describe('recipe fit', () => {
    it('tells a swappable recipe from one that is not', () => {
        const dairyFree = profile({ allergies: ['milk'] });
        const cake = [{ name: 'All-purpose flour' }, { name: 'Unsalted butter' }, { name: 'Sugar' }];
        expect(recipeFit([dairyFree], cake)).toBe('swaps');
        expect(recipeFit([profile({ diets: ['vegetarian'] })], [{ name: 'Bone-in short ribs' }, { name: 'Shallots' }])).toBe('conflict');
        expect(recipeFit([dairyFree], [{ name: 'Rice' }, { name: 'Black beans' }])).toBe('fits');
        expect(recipeFit([profile({ conditions: ['high_blood_pressure'] })], [{ name: 'Soy sauce' }])).toBe('caution');
        expect(recipeFit([profile({ avoid: ['cilantro'] })], [{ name: 'Cilantro' }])).toBe('swaps');
    });

    it('skips swaps that bring in a problem for someone else', () => {
        // Flour for someone gluten-free, eaten with someone allergic to tree nuts and eggs: a clean swap still exists
        const fit = recipeFit([profile({ diets: ['gluten_free'] }), profile({ personId: 'p2', allergies: ['tree_nut'] })], [{ name: 'All-purpose flour' }]);
        expect(fit).toBe('swaps');
    });
});
