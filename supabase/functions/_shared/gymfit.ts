/**
 * GymFit's exercise catalog, as Veldrune reads it (health_foundation_phase78).
 *
 * GymFit has no routine, program or workout endpoint: it is an exercise
 * catalog (search, one exercise, alternatives, a muscle heatmap) plus
 * calculators. The routine itself is built by workoutPlan.ts from the
 * exercises it returns.
 *
 * What their terms allow, and what this file therefore does:
 *   - an answer may be kept for one hour at most, so every read goes through
 *     gymfit_cache and anything older is ignored;
 *   - a person's saved routine may keep exercise ids and names, nothing else,
 *     so the app stores only those and fetches instructions when asked;
 *   - no bulk export, no feed, no AI training, and the key never appears in a
 *     message, a log or a reply.
 *
 * The key is GYMFIT_API_KEY, a Supabase secret. This module must only ever run
 * inside an Edge Function.
 */

export const GYMFIT_BASE = 'https://api.gymfit-api.com';

/** How long an answer may be reused. GymFit's terms cap a technical cache at one hour. */
export const CACHE_SECONDS = 60 * 60;

const TIMEOUT_MS = 8_000;

export type GymfitFailure = 'busy' | 'quota' | 'denied' | 'missing' | 'down';

/** A refusal, in terms the app can act on, with words a person can read. */
export class GymfitError extends Error {
    readonly kind: GymfitFailure;
    readonly status: number;
    /** Seconds GymFit asked us to wait, when it said so. */
    readonly retryAfter: number | null;

    constructor(kind: GymfitFailure, status: number, message: string, retryAfter: number | null = null) {
        super(message);
        this.name = 'GymfitError';
        this.kind = kind;
        this.status = status;
        this.retryAfter = retryAfter;
    }
}

function header(headers: Headers, name: string): string | null {
    const value = headers.get(name);
    return value === null ? null : value.trim();
}

/**
 * What a non-2xx answer means. Pure, so the cases are tested without a network
 * and without a key: it never sees the request, only the status and headers.
 *
 * A monthly quota that has run out and a per-minute limit both answer 429;
 * only the quota header tells them apart, and the difference matters because
 * one clears in a minute and the other on the first of the month.
 */
export function readGymfitFailure(status: number, headers: Headers, body: unknown): GymfitError {
    const retryHeader = header(headers, 'retry-after');
    const retryAfter = retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : null;
    const quotaLeft = header(headers, 'x-quota-remaining');
    const detail =
        typeof body === 'object' && body !== null && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
            ? String((body as { detail: string }).detail)
            : '';

    if (status === 401 || status === 403) {
        return new GymfitError(
            'denied',
            status,
            "GymFit turned the request away. Veldrune's GymFit key may need checking.",
        );
    }
    if (status === 404) {
        return new GymfitError('missing', status, "GymFit doesn't have that exercise any more.");
    }
    if (status === 429) {
        if (quotaLeft === '0') {
            return new GymfitError(
                'quota',
                status,
                "GymFit's free plan is used up for this month. Your saved routines still work.",
            );
        }
        return new GymfitError(
            'busy',
            status,
            'GymFit is busy right now. Try again in a moment.',
            retryAfter,
        );
    }
    return new GymfitError(
        'down',
        status,
        detail && detail.length < 160 ? `GymFit answered: ${detail}` : "GymFit isn't answering right now.",
    );
}

function apiKey(): string {
    const key = Deno.env.get('GYMFIT_API_KEY');
    if (!key) {
        throw new GymfitError('denied', 0, 'GymFit is not set up yet. An administrator needs to add its key.');
    }
    return key;
}

/**
 * One GET against the catalog. The key travels in the header, never the URL,
 * so it can't reach a log or a browser history; a timeout is treated as the
 * service being down rather than as data.
 */
export async function gymfitGet<T>(
    path: string,
    params: Record<string, string | number | undefined> = {},
): Promise<T> {
    const url = new URL(`${GYMFIT_BASE}${path}`);
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
    }

    // Read the key before the try: a missing secret threw inside it, and the
    // fetch catch turned "not set up" into "isn't answering", which told an
    // owner nothing about what to fix (found by npm run probe, Dec 8, 2026).
    const key = apiKey();

    let response: Response;
    try {
        response = await fetch(url, {
            headers: {
                'X-API-Key': key,
                Accept: 'application/json',
                'User-Agent': 'Veldrune/1.0 (household app; health)',
            },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch {
        throw new GymfitError('down', 0, "GymFit isn't answering right now.");
    }

    if (!response.ok) {
        let body: unknown;
        try {
            body = await response.json();
        } catch {
            body = null;
        }
        throw readGymfitFailure(response.status, response.headers, body);
    }

    // Quota left is a count, so it is safe to say out loud; the key never is
    const left = header(response.headers, 'x-quota-remaining');
    if (left !== null) console.log('gymfit quota remaining:', left);

    return (await response.json()) as T;
}

// ---------- The shapes, kept small on purpose ----------

export interface GymfitExerciseSummary {
    id: string;
    slug: string | null;
    name: string;
    equipment?: string | null;
    difficulty?: string | null;
    primaryGroups?: string[];
}

export interface GymfitSearch {
    total?: number;
    count?: number;
    results?: GymfitExerciseSummary[];
}

export interface GymfitMuscle {
    id?: string;
    name?: string;
    commonName?: string | null;
    group?: string | null;
}

export interface GymfitExercise {
    id: string;
    slug?: string | null;
    name: string;
    difficulty?: string | null;
    instructions?: { order?: number; description?: string }[];
    targetMuscles?: GymfitMuscle[];
    secondaryMuscles?: GymfitMuscle[];
    tips?: string[];
}

/** An exercise as the app may keep it: only the id, slug and name, as their terms allow. */
export interface ExerciseRef {
    exerciseId: string;
    slug: string | null;
    name: string;
}

export function toRef(exercise: { id: string; slug?: string | null; name: string }): ExerciseRef {
    return { exerciseId: exercise.id, slug: exercise.slug ?? null, name: String(exercise.name ?? '').slice(0, 120) };
}

/** An exercise for the picker and the routine planner. */
export interface Candidate {
    id: string;
    slug: string | null;
    name: string;
    equipment: string | null;
    difficulty: string | null;
    primaryGroups: string[];
}

export function toCandidate(summary: GymfitExerciseSummary): Candidate | null {
    if (!summary?.id || !summary?.name) return null;
    return {
        id: String(summary.id),
        slug: summary.slug ?? null,
        name: String(summary.name).slice(0, 120),
        equipment: summary.equipment ?? null,
        difficulty: summary.difficulty ?? null,
        primaryGroups: Array.isArray(summary.primaryGroups) ? summary.primaryGroups.slice(0, 8) : [],
    };
}

/** The muscle names worth showing, without duplicates or empty entries. */
export function muscleNames(muscles: GymfitMuscle[] | undefined): string[] {
    const names = (muscles ?? [])
        .map((m) => m.commonName?.trim() || m.name?.trim() || '')
        .filter(Boolean);
    return [...new Set(names)].slice(0, 8);
}
