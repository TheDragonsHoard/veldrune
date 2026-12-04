import { describe, expect, it } from 'vitest';
import { builtInFor, plainText, readConditions, readTopics } from './conditionLookup';
import { ALLERGY_OPTIONS, CHOOSABLE_TAGS, CONDITION_OPTIONS, DIET_OPTIONS, fitFor, flagsFor, problemTags, tagLabel, tagsFor, type Profile } from './rules';

function person(extra: Partial<Profile>): Profile {
    return { personId: 'p1', name: 'Ana', diets: [], allergies: [], avoid: [], conditions: [], ...extra };
}

const has = (name: string, tag: Parameters<typeof tagLabel>[0]) => tagsFor(name).has(tag);

describe('the fuller lists', () => {
    it('has unique keys that match the database checks in health_lists_phase55', () => {
        for (const list of [DIET_OPTIONS, ALLERGY_OPTIONS, CONDITION_OPTIONS]) {
            const keys = list.map((o) => o.key);
            expect(new Set(keys).size).toBe(keys.length);
        }
        expect(DIET_OPTIONS.length).toBe(28);
        expect(ALLERGY_OPTIONS.length).toBe(17);
        expect(CONDITION_OPTIONS.length).toBe(29);
    });

    it('gives every choosable food a label', () => {
        for (const tag of CHOOSABLE_TAGS) expect(tagLabel(tag)).toBeTruthy();
    });
});

describe('new ingredient tags', () => {
    it('reads beef and red meat', () => {
        expect(has('1 lb ground beef', 'beef')).toBe(true);
        expect(has('pork shoulder', 'red_meat')).toBe(true);
        expect(has('lamb chops', 'red_meat')).toBe(true);
        expect(has('hamburger buns', 'beef')).toBe(false);
        expect(has('chicken thighs', 'red_meat')).toBe(false);
    });

    it('reads alliums, roots and nightshades', () => {
        expect(has('2 cloves garlic', 'allium')).toBe(true);
        expect(has('sweet potato', 'nightshade')).toBe(false);
        expect(has('russet potato', 'nightshade')).toBe(true);
        expect(has('black pepper', 'nightshade')).toBe(false);
        expect(has('smoked paprika', 'nightshade')).toBe(true);
        expect(has('carrots', 'root_veg')).toBe(true);
    });

    it("doesn't confuse a bunch, a pearl or a teaspoon", () => {
        expect(has('1 bunch cilantro', 'grain')).toBe(false);
        expect(has('1 bunch kale', 'gluten')).toBe(false);
        expect(has('pearl onions', 'high_fructose')).toBe(false);
        expect(has('teaspoon vanilla', 'caffeine')).toBe(false);
        expect(has('green tea', 'caffeine')).toBe(true);
        expect(has('decaf coffee', 'caffeine')).toBe(false);
    });

    it('reads grains and legumes for paleo', () => {
        expect(has('rolled oats', 'grain')).toBe(true);
        expect(has('black beans', 'legume')).toBe(true);
        expect(has('green beans', 'legume')).toBe(false);
        expect(has('vanilla bean', 'legume')).toBe(false);
    });

    it('reads the newer allergens', () => {
        expect(has('dijon mustard', 'mustard')).toBe(true);
        expect(has('mustard greens', 'mustard')).toBe(false);
        expect(has('celery stalks', 'celery')).toBe(true);
        expect(has('cornstarch', 'corn')).toBe(true);
        expect(has('corned beef', 'corn')).toBe(false);
        expect(has('dried apricots', 'sulfite')).toBe(true);
        expect(has('soba noodles', 'buckwheat')).toBe(true);
    });

    it('splits food safety, mercury and vitamin A', () => {
        expect(has('smoked salmon', 'food_safety')).toBe(true);
        expect(has('swordfish steak', 'high_mercury')).toBe(true);
        expect(has('chicken liver', 'pregnancy_risk')).toBe(true);
    });
});

describe('new diets, allergies and conditions', () => {
    it('Jain avoids root vegetables and eggs', () => {
        const flags = flagsFor(person({ diets: ['jain'] }), [{ name: 'potatoes' }, { name: 'eggs' }, { name: 'rice' }]);
        expect(flags.map((f) => f.ingredient).sort()).toEqual(['eggs', 'potatoes']);
        expect(fitFor(flags)).toBe('conflict');
    });

    it('a red-meat (alpha-gal) allergy catches beef, pork and gelatin', () => {
        const flags = flagsFor(person({ allergies: ['alpha_gal'] }), [{ name: 'bacon' }, { name: 'beef broth' }, { name: 'gelatin' }, { name: 'chicken' }]);
        expect(flags.filter((f) => f.severity === 'allergy').map((f) => f.ingredient).sort()).toEqual(['bacon', 'beef broth', 'gelatin']);
    });

    it('an MAOI makes aged cheese a conflict', () => {
        expect(fitFor(flagsFor(person({ conditions: ['maoi'] }), [{ name: 'aged cheddar' }]))).toBe('conflict');
    });

    it('a grapefruit-sensitive medicine flags grapefruit', () => {
        const [flag] = flagsFor(person({ conditions: ['grapefruit_meds'] }), [{ name: 'grapefruit juice' }]);
        expect(flag.severity).toBe('avoid');
    });

    it('pregnancy still avoids raw fish, mercury and alcohol', () => {
        const flags = flagsFor(person({ conditions: ['pregnancy'] }), [{ name: 'sushi rice and sashimi' }, { name: 'swordfish' }, { name: 'white wine' }]);
        expect(flags.filter((f) => f.severity === 'avoid')).toHaveLength(3);
    });
});

describe('looked-up conditions', () => {
    const custom = person({ custom: [{ name: 'Gaucher disease', code: 'E75.22', rules: [{ tag: 'alcohol', severity: 'avoid' }, { tag: 'caffeine', severity: 'watch' }] }] });

    it('flags the foods the person chose, by the condition name', () => {
        const flags = flagsFor(custom, [{ name: 'red wine' }, { name: 'coffee' }]);
        expect(flags[0].why).toBe('Gaucher disease: avoid alcohol');
        expect(flags[1].why).toBe('Gaucher disease: watch caffeine');
        expect(problemTags(custom).has('alcohol')).toBe(true);
        expect(problemTags(custom).has('caffeine')).toBe(false);
    });

    it('maps ICD-10 codes onto built-in conditions', () => {
        expect(builtInFor('E11.65')).toEqual(['diabetes']);
        expect(builtInFor('O24.419').sort()).toEqual(['diabetes', 'pregnancy']);
        expect(builtInFor('K76.0')).toEqual(['fatty_liver']);
        expect(builtInFor('K74.60')).toEqual(['liver_disease']);
        expect(builtInFor('i10')).toEqual(['high_blood_pressure']);
        expect(builtInFor('E75.22')).toEqual([]);
        expect(builtInFor(null)).toEqual([]);
    });

    it('reads the Clinical Tables answer', () => {
        const answer = [
            2,
            ['10180', '19942'],
            {
                icd10cm_codes: ['E11.9', 'E13.621, L97.509'],
                synonyms: [['NIDDM'], ['DFU']],
                info_link_data: [[['http://www.nlm.nih.gov/medlineplus/diabetes.html', 'Diabetes']], []],
            },
            [
                ['Diabetes - type 2 (adult, non-insulin-independent)', 'Diabetes mellitus - non insulin dependent'],
                ['Foot ulcer - diabetic', 'Foot ulcer - diabetic'],
            ],
        ];
        const [first, second] = readConditions(answer);
        expect(first.codes).toEqual(['E11.9']);
        expect(first.medicalName).toBe('Diabetes mellitus - non insulin dependent');
        expect(first.links[0].url).toBe('https://www.nlm.nih.gov/medlineplus/diabetes.html');
        expect(second.codes).toEqual(['E13.621', 'L97.509']);
        expect(second.medicalName).toBeNull();
        expect(readConditions({ nope: true })).toEqual([]);
    });

    it('reads MedlinePlus topics as plain text', () => {
        const topics = readTopics({
            feed: {
                entry: [
                    {
                        title: { _value: 'Diabetes Type 2' },
                        link: [{ href: 'https://medlineplus.gov/diabetestype2.html?utm_source=mplusconnect' }],
                        summary: { _value: '<h3>What is it?</h3> <p>Type 2 <a href="x">diabetes</a> &amp; you.</p>' },
                    },
                ],
            },
        });
        expect(topics).toEqual([{ title: 'Diabetes Type 2', url: 'https://medlineplus.gov/diabetestype2.html', summary: 'What is it?\nType 2 diabetes & you.' }]);
        expect(plainText('<p>a</p><p>b</p>')).toBe('a\nb');
    });
});
