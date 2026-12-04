import type { RecipeFit } from '../../health/tailor';
import type { Nutrition } from '../../nutrition/nutritionMath';
import { GROUP_ORDER } from '../courses';
import { totalMinutes, type Recipe } from '../kitchenApi';

/* The recipe book's filters and orders, read from the address (?status=, ?sort=, ?fits=, ?nutrition=). */

export type StatusFilter = 'all' | 'to_try' | 'house';
export type SortKey = 'az' | 'newest' | 'quickest' | 'value';
export type FitFilter = 'all' | 'ok' | 'swaps';

export const FIT_FILTERS: { key: FitFilter; label: string }[] = [
    { key: 'all', label: 'Every recipe' },
    { key: 'ok', label: 'Fits as written' },
    { key: 'swaps', label: 'Fits, or with swaps' },
];

export const FIT_OK: Record<FitFilter, RecipeFit[]> = {
    all: ['fits', 'caution', 'swaps', 'conflict'],
    ok: ['fits', 'caution'],
    swaps: ['fits', 'caution', 'swaps'],
};

// Nutrition per serving (nutrition_phase43); recipes without a serving count are left out while one is on
export const NUTRITION_FILTERS: { key: string; label: string; test: (n: Nutrition) => boolean }[] = [
    { key: 'under400', label: 'Under 400 calories', test: (n) => n.kcal < 400 },
    { key: 'under600', label: 'Under 600 calories', test: (n) => n.kcal < 600 },
    { key: 'protein', label: '20 g protein or more', test: (n) => n.protein >= 20 },
    { key: 'fiber', label: '5 g fiber or more', test: (n) => n.fiber >= 5 },
    { key: 'sodium', label: 'Under 600 mg sodium', test: (n) => n.sodium < 600 },
    { key: 'satfat', label: 'Under 5 g saturated fat', test: (n) => n.satFat < 5 },
];

export const STATUS_TABS: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'Everything' },
    { key: 'house', label: 'House recipes' },
    { key: 'to_try', label: 'To try' },
];

export const SORTS: { key: SortKey; label: string }[] = [
    { key: 'az', label: 'A to Z' },
    { key: 'newest', label: 'Newest first' },
    { key: 'quickest', label: 'Quickest first' },
    { key: 'value', label: 'Best value' },
];

export const COURSE_KEYS: string[] = [...GROUP_ORDER];
export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function sortRecipes(list: Recipe[], sort: SortKey, costs: Map<string, number>): Recipe[] {
    const sorted = [...list];
    if (sort === 'value') {
        // Cost a serving of what isn't in the pantry (suggest/); unknown costs go last
        sorted.sort((a, b) => (costs.get(a.id) ?? Infinity) - (costs.get(b.id) ?? Infinity) || a.title.localeCompare(b.title));
    } else if (sort === 'newest') {
        sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
    } else if (sort === 'quickest') {
        // Recipes without a time go last
        sorted.sort((a, b) => (totalMinutes(a) ?? Infinity) - (totalMinutes(b) ?? Infinity));
    } else {
        sorted.sort((a, b) => a.title.localeCompare(b.title));
    }
    return sorted;
}
