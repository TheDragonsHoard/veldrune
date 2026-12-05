import type { Json } from './database.types';

/**
 * Marks a deliberate NULL passed to a database function.
 *
 * Postgres functions accept NULL for any argument, and ours rely on it (no id when
 * creating, no store, no photo). The generated types can't express that, so they type
 * every argument as non-null. Wrapping a value here says "null is intended" at the call
 * site, without turning off type checking for the rest of the call.
 */
export function sqlNull<T>(value: T | null | undefined): T {
    return (value ?? null) as T;
}

/**
 * A value sent as a json/jsonb function argument. Supabase types those arguments as
 * Json, which an app object isn't directly assignable to; this states the intent once
 * instead of a double cast at every call site.
 */
export function jsonArg(value: unknown): NonNullable<Json> {
    return value as NonNullable<Json>;
}

/**
 * The rows a select returned, where the generated types don't describe the shape
 * (a select with an embedded table, for example).
 */
export function asRows<T>(data: unknown): T[] {
    return (data ?? []) as T[];
}

/** One row from a select whose exact shape the generated types don't describe. */
export function asRow<T>(data: unknown): T {
    return data as T;
}

/** A json object read field by field; anything else reads as no fields at all. */
export function jsonObject(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
}
