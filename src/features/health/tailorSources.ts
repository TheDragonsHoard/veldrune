/**
 * Where tailoring and swaps come from. Paid services stay off until the app
 * makes its own money (owner, Dec 2, 2026), so only the built-in rulebook
 * (rules.ts) and substitution guide (swaps.ts) are used today.
 *
 * When there's money for it, an AI that rewrites a whole recipe for someone's
 * needs goes here: an Edge Function (say, tailor-recipe) holding the API key
 * as a Supabase secret, listed below and offered beside the built-in swaps in
 * SwapDialog. The app shouldn't need any other change.
 */
export interface TailorSource {
    key: string;
    label: string;
    /** Costs money per use. */
    paid: boolean;
    available: boolean;
}

export const TAILOR_SOURCES: TailorSource[] = [{ key: 'builtin', label: 'Veldrune\'s substitution guide', paid: false, available: true }];
