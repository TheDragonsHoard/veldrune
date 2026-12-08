import { useState } from 'react';
import { getErrorMessage } from '../../lib/auth';
import { saveMyEmailNotices, useMyEmailNotices } from './emailNoticeApi';

/**
 * "Email me a copy of support replies" (support_inbox_phase13). A reply always
 * reaches the bell; this only adds the inbox copy, and it is the person's own
 * choice. The dashboard reads it before sending anything by email.
 */
export function EmailNotices() {
    const notices = useMyEmailNotices();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const on = notices.data ?? false;

    async function toggle() {
        setBusy(true);
        setError(null);
        try {
            await saveMyEmailNotices(!on);
            await notices.refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="section">
            <header className="section-head">
                <h3 className="section-head__title">Email notices</h3>
            </header>
            <p className="muted">
                When Veldrune Support replies about a report, also send me a copy to my sign-in address. Replies
                always appear in the bell either way.
            </p>
            {error && <p className="field__error">{error}</p>}
            <label className="share-option">
                <input type="checkbox" checked={on} disabled={busy || notices.loading} onChange={() => void toggle()} />
                <span>Email me support replies</span>
            </label>
        </section>
    );
}
