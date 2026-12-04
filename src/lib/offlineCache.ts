import { dehydrate, hydrate, type DehydratedState, type Query } from '@tanstack/react-query';
import { queryClient } from './queryClient';

/**
 * Keeps a copy of the loaded data on the phone, so the app can show the last
 * version of every page with no signal. The copy belongs to one signed-in person:
 * AuthProvider restores it only for that person and forgets it on sign-out or
 * when someone else signs in.
 *
 * Saved in localStorage. Data that's only useful for a moment (search results,
 * previews in dialogs) isn't saved, and nothing older than a week is restored.
 * Bump SCHEMA when cached data changes shape, so old copies are ignored.
 */

const STORAGE_KEY = 'veldrune-offline-cache';
// 2 (Dec 3, 2026): ['meals', id, from, to] became a plain list (slots moved to their own key)
// 3 (Dec 3, 2026): ['garden', id] gained varieties
const SCHEMA = 3;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 1000;

/** Keys not worth keeping: external searches and one-off previews. */
const SKIP = new Set(['recipe-library', 'recipe-import', 'cook-plan', 'restock-plan', 'nutrition-foods', 'nutrition-search', 'suggest-typical', 'library-ingredients', 'suggest-library', 'library-meal']);

interface Saved {
    schema: number;
    userId: string;
    savedAt: number;
    state: DehydratedState;
}

// Some cached values hold Maps and Sets (names by person, counts by recipe), which
// JSON can't hold on its own, so they're tagged on the way out and rebuilt on the way in.
function replacer(_key: string, value: unknown): unknown {
    if (value instanceof Map) return { __map: [...value.entries()] };
    if (value instanceof Set) return { __set: [...value.values()] };
    return value;
}

function reviver(_key: string, value: unknown): unknown {
    if (value && typeof value === 'object') {
        if ('__map' in value) return new Map((value as { __map: [unknown, unknown][] }).__map);
        if ('__set' in value) return new Set((value as { __set: unknown[] }).__set);
    }
    return value;
}

function worthKeeping(query: Query): boolean {
    return query.state.status === 'success' && !SKIP.has(String(query.queryKey[0]));
}

/** Loads the saved copy into the cache, if it belongs to this person and is recent. */
export function restoreCache(userId: string): void {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw, reviver) as Saved;
        if (saved.schema !== SCHEMA || saved.userId !== userId || Date.now() - saved.savedAt > MAX_AGE_MS) {
            localStorage.removeItem(STORAGE_KEY);
            return;
        }
        hydrate(queryClient, saved.state);
    } catch {
        // A damaged copy is simply dropped; the app loads fresh data instead
        forgetCache();
    }
}

/** Saves the cache whenever it changes, a second after the last change. Returns a stop function. */
export function startSavingCache(userId: string): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const save = () => {
        try {
            const state = dehydrate(queryClient, { shouldDehydrateQuery: worthKeeping });
            const saved: Saved = { schema: SCHEMA, userId, savedAt: Date.now(), state };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(saved, replacer));
        } catch {
            // Storage full or unavailable (private browsing): the app works, just not offline
            forgetCache();
        }
    };

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== 'updated' && event.type !== 'removed') return;
        clearTimeout(timer);
        timer = setTimeout(save, SAVE_DELAY_MS);
    });

    return () => {
        clearTimeout(timer);
        unsubscribe();
    };
}

export function forgetCache(): void {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch {
        // Nothing to forget
    }
}
