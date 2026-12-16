/**
 * The address Google sends the consent answer back to.
 *
 * By default it is the callback function's Supabase address, which is what the
 * app has always used. GOOGLE_REDIRECT_URI moves it to the public domain when
 * Google verification asks for it (docs/google-app-verification.md); both the
 * connect and callback functions read it here so they always agree.
 */
export function googleRedirectUri(supabaseUrl: string, override?: string | null): string {
    const clean = override?.trim().replace(/\/+$/, '');
    if (clean) return clean;
    return `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/google-calendar-callback`;
}
