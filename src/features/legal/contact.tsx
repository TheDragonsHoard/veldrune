/**
 * Where people write with privacy questions and requests. Set VITE_CONTACT_EMAIL in
 * Vercel (and .env.local); without it the pages point people to the Account page.
 */
const CONTACT_EMAIL: string = import.meta.env.VITE_CONTACT_EMAIL ?? '';

const UPDATED = 'December 11, 2026';

/** When these pages last changed. Update it with any change that matters. */
export function Updated() {
    return <p className="muted">Updated {UPDATED}</p>;
}

export function ContactLine() {
    return CONTACT_EMAIL ? (
        <p>
            Questions or requests: write to{' '}
            <a className="link" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
            </a>
            .
        </p>
    ) : (
        <p>Questions or requests: you can download or delete everything yourself on the Account page once signed in.</p>
    );
}
