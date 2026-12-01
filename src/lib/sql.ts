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
