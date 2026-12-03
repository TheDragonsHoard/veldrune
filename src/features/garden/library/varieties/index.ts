import { useCallback } from 'react';
import { useAsyncData } from '../../../../lib/useAsyncData';
import type { Variety, VarietyBook } from '../types';

/**
 * The curated variety library, one file per crop family, each downloaded only
 * when one of its crops is opened. Crops with no file yet have no curated list;
 * the Wikidata search and the household's own varieties still work for them.
 */
const FAMILY_FILES: { keys: string[]; load: () => Promise<VarietyBook> }[] = [
    {
        keys: ['tomato', 'tomatillo', 'pepper', 'hot-pepper', 'eggplant', 'potato'],
        load: () => import('./nightshades').then((m) => m.NIGHTSHADE_VARIETIES),
    },
    {
        keys: ['broccoli', 'cabbage', 'cauliflower', 'brussels-sprouts', 'kale', 'collards', 'kohlrabi', 'bok-choy', 'mustard-greens', 'arugula', 'lettuce', 'spinach', 'chard', 'celery'],
        load: () => import('./greens').then((m) => m.GREENS_VARIETIES),
    },
    {
        keys: ['carrot', 'beet', 'radish', 'turnip', 'rutabaga', 'parsnip', 'onion', 'garlic', 'leek', 'shallot', 'asparagus', 'rhubarb', 'artichoke', 'horseradish', 'sweet-potato'],
        load: () => import('./roots').then((m) => m.ROOTS_VARIETIES),
    },
    {
        keys: ['peas', 'green-beans', 'lima-beans', 'edamame', 'southern-peas', 'cucumber', 'summer-squash', 'winter-squash', 'pumpkin', 'corn', 'okra', 'watermelon', 'cantaloupe'],
        load: () => import('./vines').then((m) => m.VINE_VARIETIES),
    },
    {
        keys: ['strawberry', 'blueberry', 'raspberry', 'blackberry', 'grape', 'muscadine', 'apple', 'pear', 'peach', 'plum', 'cherry', 'fig', 'persimmon', 'pawpaw', 'elderberry', 'meyer-lemon'],
        load: () => import('./fruit').then((m) => m.FRUIT_VARIETIES),
    },
    {
        keys: ['basil', 'cilantro', 'parsley', 'dill', 'fennel', 'chives', 'mint', 'oregano', 'thyme', 'rosemary', 'sage', 'lavender', 'lemon-balm', 'chamomile', 'tarragon', 'marjoram', 'lemongrass', 'bay', 'catnip', 'stevia', 'echinacea', 'calendula', 'nasturtium', 'borage', 'comfrey', 'ginger', 'turmeric', 'yarrow'],
        load: () => import('./herbs').then((m) => m.HERB_VARIETIES),
    },
];

export async function loadVarieties(cropKey: string): Promise<Variety[]> {
    const file = FAMILY_FILES.find((f) => f.keys.includes(cropKey));
    if (!file) return [];
    return (await file.load())[cropKey] ?? [];
}

/** Whether a crop has a curated list yet. */
export function hasCuratedVarieties(cropKey: string): boolean {
    return FAMILY_FILES.some((f) => f.keys.includes(cropKey));
}

const NONE: Variety[] = [];

export function useVarieties(cropKey: string) {
    const load = useCallback(() => loadVarieties(cropKey), [cropKey]);
    const query = useAsyncData(['garden-variety-library', cropKey], load, undefined, { staleTime: Infinity, refetchOnWindowFocus: false });
    return { varieties: query.data ?? NONE, loading: query.loading };
}
