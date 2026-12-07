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
    if (err instanceof Error && err.message) return err.message;

    if (err && typeof err === 'object' && 'message' in err) {
        const message = (err as { message: unknown }).message;
        if (typeof message === 'string' && message.length > 0) return message;
    }

    return 'Something went wrong. Please try again.';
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
