/**
 * Whether the signed-in person has proved they own their email address.
 *
 * Supabase fills email_confirmed_at when someone opens the link in the
 * confirmation email (and straight away for a Google account, which Google has
 * already verified). RequireAuth holds anyone without it at the confirm screen,
 * so an address nobody owns can't open a household even if the project ever
 * lets an unconfirmed sign-in through.
 *
 * Kept free of the database client so it can be tested (see the test beside it).
 */
export interface EmailOwnership {
    email_confirmed_at?: string | null;
    confirmed_at?: string | null;
}

export function isEmailVerified(user: EmailOwnership | null | undefined): boolean {
    if (!user) return false;
    // confirmed_at is the older name for the same moment, still filled on some accounts
    return Boolean(user.email_confirmed_at || user.confirmed_at);
}
