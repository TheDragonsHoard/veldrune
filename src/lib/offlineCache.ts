import { dehydrate, hydrate, type DehydratedState, type Query } from '@tanstack/react-query';
import { queryClient } from './queryClient';

/**
 * Keeps a copy of the loaded data on the phone, so the app can show the last
 * version of every page with no signal. The copy belongs to one signed-in person:
 * AuthProvider restores it only for that person and forgets it on sign-out or
 * when someone else signs in.
 *
 * The queries that finish loading are saved together in IndexedDB two seconds
 * after they settle (a spinner starting or stopping isn't worth a write), so a
 * busy session writes far less often.
 * Map/Set values need no tagging, since IndexedDB keeps them as they are. Data
 * that's only useful for a moment (search results, previews in dialogs) isn't
 * saved, and nothing older than a week is restored. Bump SCHEMA when cached
 * data changes shape.
 */

const DB_NAME = 'veldrune-offline';
const STORE = 'queries';
const OLD_STORAGE_KEY = 'veldrune-offline-cache';
// 4 (Dec 5, 2026): each query saved on its own in IndexedDB, not the whole cache in localStorage
const SCHEMA = 4;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 2000;

/**
 * Keys not worth keeping: external searches and one-off previews, and whether
 * this account is a platform admin, which is always asked fresh.
 */
const SKIP = new Set(['is-platform-admin', 'recipe-library', 'recipe-import', 'cook-plan', 'restock-plan', 'nutrition-foods', 'nutrition-search', 'suggest-typical', 'library-ingredients', 'suggest-library', 'library-meal']);

type SavedQuery = DehydratedState['queries'][number];

interface Saved {
    schema: number;
    userId: string;
    savedAt: number;
    query: SavedQuery;
}

function worthKeeping(query: Query): boolean {
    return query.state.status === 'success' && !SKIP.has(String(query.queryKey[0]));
}

let db: Promise<IDBDatabase> | null = null;

/** Opens the database, or resolves null if the phone won't store it (private browsing). */
function openDb(): Promise<IDBDatabase> | null {
    if (db) return db;
    if (typeof indexedDB === 'undefined') return null;
    db = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    return db;
}

function readAll(store: IDBObjectStore): Promise<Saved[]> {
    return new Promise((resolve, reject) => {
        const request = store.getAll();
        request.onsuccess = () => resolve((request.result ?? []) as Saved[]);
        request.onerror = () => reject(request.error);
    });
}

/** Loads the saved copy into the cache, if it belongs to this person and is recent. */
export async function restoreCache(userId: string): Promise<void> {
    try {
        const database = await openDb();
        if (!database) return;
        const store = database.transaction(STORE, 'readonly').objectStore(STORE);
        const saved = await readAll(store);
        const now = Date.now();
        const queries = saved
            .filter((s) => s.schema === SCHEMA && s.userId === userId && now - s.savedAt <= MAX_AGE_MS)
            // A copy saved before its key joined SKIP is left behind too
            .filter((s) => !SKIP.has(String(s.query.queryKey[0])))
            .map((s) => s.query);
        if (queries.length) hydrate(queryClient, { mutations: [], queries });
        // Anything from another person, another schema or an older week isn't of use
        if (queries.length !== saved.length) await forgetCache();
        // The copy from before this version is read once and then dropped
        if (!queries.length) migrateOldCopy(userId);
    } catch {
        // A damaged copy is simply dropped; the app loads fresh data instead
        await forgetCache();
    }
}

/** Reads the localStorage copy once, for phones that last opened the app before this change. */
function migrateOldCopy(userId: string): void {
    try {
        const raw = localStorage.getItem(OLD_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw, (_key, value: unknown) => {
            if (value && typeof value === 'object') {
                if ('__map' in value) return new Map((value as { __map: [unknown, unknown][] }).__map);
                if ('__set' in value) return new Set((value as { __set: unknown[] }).__set);
            }
            return value;
        }) as { schema: number; userId: string; savedAt: number; state: DehydratedState };
        if (parsed.userId === userId && Date.now() - parsed.savedAt <= MAX_AGE_MS) {
            hydrate(queryClient, parsed.state);
        }
    } catch {
        // An old copy that won't read is just dropped
    } finally {
        try {
            localStorage.removeItem(OLD_STORAGE_KEY);
        } catch {
            // Nothing to remove
        }
    }
}

/**
 * Saves the queries whose data changed, all together, two seconds after they
 * settle. Returns a stop function.
 */
export function startSavingCache(userId: string): () => void {
    // The queries waiting to be saved, and the data stamp already written for
    // each, so a refetch that returns the same data writes nothing
    const pending = new Set<string>();
    const written = new Map<string, number>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const flush = async () => {
        timer = undefined;
        for (const hash of [...pending]) {
            const query = queryClient.getQueryCache().get(hash);
            if (!query || !worthKeeping(query) || written.get(hash) === query.state.dataUpdatedAt) {
                pending.delete(hash);
            }
        }
        if (pending.size === 0) return;

        const hashes = new Set(pending);
        pending.clear();
        try {
            const database = await openDb();
            if (!database) return;
            const state = dehydrate(queryClient, {
                shouldDehydrateQuery: (query) => hashes.has(query.queryHash) && worthKeeping(query),
            });
            if (state.queries.length === 0) return;

            // One transaction for every query that changed, rather than one
            // write per query
            const transaction = database.transaction(STORE, 'readwrite');
            const store = transaction.objectStore(STORE);
            const savedAt = Date.now();
            for (const query of state.queries) {
                const record: Saved = { schema: SCHEMA, userId, savedAt, query };
                store.put(record, query.queryHash);
            }
            await new Promise<void>((resolve, reject) => {
                transaction.oncomplete = () => resolve();
                transaction.onerror = () => reject(transaction.error);
                transaction.onabort = () => reject(transaction.error);
            });
            for (const query of state.queries) {
                written.set(query.queryHash, query.state.dataUpdatedAt);
            }
        } catch {
            // Storage full or unavailable (private browsing): the app works, just not offline
        }
    };

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
        if (event.type === 'removed') {
            const hash = event.query.queryHash;
            pending.delete(hash);
            written.delete(hash);
            void openDb()
                ?.then((database) => {
                    if (!database) return;
                    database.transaction(STORE, 'readwrite').objectStore(STORE).delete(hash);
                })
                .catch(() => {
                    // Storage unavailable: there is no saved copy to forget
                });
            return;
        }
        if (event.type !== 'updated') return;

        const query = event.query;
        // Only a finished load is worth a write; a spinner starting or
        // stopping isn't
        if (!worthKeeping(query) || written.get(query.queryHash) === query.state.dataUpdatedAt) {
            pending.delete(query.queryHash);
            return;
        }
        pending.add(query.queryHash);
        if (timer === undefined && !stopped) {
            timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
        }
    });

    return () => {
        stopped = true;
        if (timer !== undefined) clearTimeout(timer);
        unsubscribe();
    };
}

export async function forgetCache(): Promise<void> {
    try {
        const database = await openDb();
        if (database) database.transaction(STORE, 'readwrite').objectStore(STORE).clear();
    } catch {
        // Nothing to forget
    }
    try {
        localStorage.removeItem(OLD_STORAGE_KEY);
    } catch {
        // Nothing to forget
    }
}
