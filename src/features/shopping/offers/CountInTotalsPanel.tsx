import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { useAccess } from '../../members';
import { saveCountInTotals, useCountInTotals } from './offersApi';

/**
 * Manage > Veldrune's totals (store_usage_phase85, Dec 11, 2026). The Host's
 * one switch for whether the household is counted in the totals Veldrune works
 * out across households: price trends and how many households shop at each
 * store. Every total covers at least 10 households, so it never describes this
 * one; the switch is there for a household that would rather not be counted at
 * all. Everyone sees the choice; only the Host changes it.
 */
export function CountInTotalsPanel({ householdId }: { householdId: string }) {
    const access = useAccess(householdId);
    const counted = useCountInTotals(householdId);
    const canEdit = access.can('manage_household');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState('');
    const on = counted.data ?? true;

    async function toggle() {
        setBusy(true);
        setError(null);
        setSaved('');
        try {
            await saveCountInTotals(householdId, !on);
            setSaved(
                on
                    ? 'Your household is left out of price totals now, and out of store counts from next Monday.'
                    : 'Your household is counted again.',
            );
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="section" aria-labelledby="count-in-totals-title">
            <div className="section-head">
                <h2 className="section-head__title" id="count-in-totals-title">
                    Veldrune&rsquo;s totals
                </h2>
            </div>
            <p className="section__note">
                Veldrune adds up prices and how many households shop at each store, across at least 10 households at a
                time, so a total never describes one household. Your household&rsquo;s own price history works either way.{' '}
                <Link className="link" to="/privacy#totals">
                    What&rsquo;s counted
                </Link>
            </p>
            {counted.error && <Alert tone="error">{counted.error}</Alert>}
            {error && <Alert tone="error">{error}</Alert>}
            {canEdit ? (
                <label className="share-option">
                    <input type="checkbox" checked={on} disabled={busy || counted.loading} onChange={() => void toggle()} />
                    <span>Count our household in Veldrune&rsquo;s totals</span>
                </label>
            ) : (
                <p className="muted">
                    {on ? 'Your household is counted.' : 'Your household is left out.'} The Host chooses.
                </p>
            )}
            <p className="muted" role="status">
                {saved}
            </p>
        </section>
    );
}
