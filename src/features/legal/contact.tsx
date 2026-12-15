/**
 * Where people write with privacy questions and requests. Set VITE_CONTACT_EMAIL in
 * Vercel (and .env.local); without it the pages point people to the Account page.
 */
const CONTACT_EMAIL: string = import.meta.env.VITE_CONTACT_EMAIL ?? '';

const UPDATED = 'December 15, 2026';

/** Shown on Privacy and Terms until a lawyer has read them (CLAUDE.md: legal text is a draft). */
export const LEGAL_DRAFT_NOTE = 'Draft: requires legal review before publishing.';

/** When these pages last changed, and that they are still a draft. Update it with any change that matters. */
export function Updated() {
    return (
        <>
            <p className="muted">Updated {UPDATED}</p>
            <p>
                <strong>{LEGAL_DRAFT_NOTE}</strong>
            </p>
        </>
    );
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
