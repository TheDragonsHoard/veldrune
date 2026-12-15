import { isNetworkError } from './online';
import { supabase } from './supabase';

const origin = () => window.location.origin;

/**
 * Turns any thrown value into a readable message. Supabase returns its own error
 * objects, which aren't instances of Error, so their message is read directly.
 */
export function getErrorMessage(err: unknown): string {
    // No signal: say so, rather than the browser's "Failed to fetch"
    if (isNetworkError(err)) {
        return "You're offline. This needs a connection, so try again when you're back online.";
    }
    const code =
        err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string'
            ? (err as { code: string }).code
            : '';
    if (err instanceof Error && err.message) return plainDatabaseMessage(err.message, code);

    if (err && typeof err === 'object' && 'message' in err) {
        const message = (err as { message: unknown }).message;
        if (typeof message === 'string' && message.length > 0) return plainDatabaseMessage(message, code);
    }

    return 'Something went wrong. Please try again.';
}

/**
 * The database's own wording (a constraint or policy name, "JWT expired") means
 * nothing to the person and can name tables. Those become plain sentences. A
 * message Veldrune wrote itself (`raise exception '…'`) is already plain and is
 * kept, even when it shares a code such as 42501 with a policy refusal.
 */
export function plainDatabaseMessage(message: string, code = ''): string {
    if (/violates row-level security policy|^permission denied for /i.test(message)) {
        return "You don't have permission to do that. Ask your household's Host if you think you should.";
    }
    if (code === '23505' || /duplicate key value violates unique constraint/i.test(message)) {
        return 'That already exists. Refresh to see it.';
    }
    if (code === '23503' || /violates foreign key constraint/i.test(message)) {
        return 'Something this needs was removed. Refresh and try again.';
    }
    if (code === '23514' || /violates check constraint/i.test(message)) {
        return "Something you entered isn't allowed. Check the details and try again.";
    }
    if (code === '23502' || /violates not-null constraint/i.test(message)) {
        return 'Something required is missing. Check the details and try again.';
    }
    if (/^(JWT expired|invalid JWT)/i.test(message) || code === 'PGRST301' || code === 'PGRST303') {
        return 'Your sign-in has expired. Sign in again to carry on.';
    }
    if (code === 'PGRST116') {
        return "That item isn't there any more. Refresh and try again.";
    }
    return message;
}

export async function signUpWithEmail(input: {
    email: string;
    password: string;
    fullName: string;
}) {
    const { data, error } = await supabase.auth.signUp({
        email: input.email,
        password: input.password,
        options: {
            data: { full_name: input.fullName },
            emailRedirectTo: `${origin()}/app`,
        },
    });
    if (error) throw error;
    // data.session is null when email confirmation is required
    return data;
}

/**
 * Sends the confirmation link again, to the app once it is opened. Supabase's own
 * mail service allows only a few emails an hour, so the button is the person's to
 * press: nothing here retries on its own.
 */
export async function resendConfirmation(email: string) {
    const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: `${origin()}/app` },
    });
    if (error) throw error;
}

/** The signed-in person as the server has them now (used after confirming an email). */
export async function fetchSignedInUser() {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    return data.user;
}

export async function signInWithEmail(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
}

/** Redirects the browser to Google. Control returns via the callback URL. */
export async function signInWithGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/app` },
    });
    if (error) throw error;
}

export async function requestPasswordReset(email: string) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
}

export async function updatePassword(password: string) {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
}

export async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
}
