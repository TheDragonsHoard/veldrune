import { Alert, Page, Spinner } from '../../components/ui';
import { formatMomentDateTime } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminActionForm } from './AdminActionForm';
import { AdminHiddenNote } from './AdminHiddenNote';
import { adminDisconnectCalendar, adminQueueResync, fetchAdminCalendar } from './adminApi';
import { syncAge } from '../calendar/syncStatus';

/** Google Calendar, household by household: connected, when, and what failed. */
export function AdminIntegrationsPage() {
    const { data, loading, error, refresh } = useAsyncData(['admin-calendar'], fetchAdminCalendar);

    return (
        <Page
            eyebrow="Admin"
            title="Integrations"
            purpose="Google Calendar per household: connected, last sync, last failure. No tokens."
            frame="wide"
        >
            {error && <Alert tone="error">{error}</Alert>}
            {loading && !data && <Spinner size="lg" />}
            {(data ?? []).length === 0 && !loading && <p className="muted">No households yet.</p>}

            <ul className="admin-list">
                {(data ?? []).map((row) => {
                    // A household nobody has opened lately stops syncing with no failure to show for
                    // it, so the age is read here as it is on their own Calendar tab
                    const age = syncAge(row.last_synced_at);
                    return (
                        <li key={row.household_id} className="admin-card">
                            <div className="admin-card__head">
                                <div>
                                    <h2 className="admin-card__title">{row.household_name}</h2>
                                    <p className="admin-card__sub">
                                        {row.google_email ? `Connected as ${row.google_email}` : 'Not connected'}
                                        {row.member_name ? ` · ${row.member_name}` : ''}
                                    </p>
                                </div>
                                <div className="admin-badges">
                                    <span className={`admin-badge ${row.failed_24h > 0 ? 'admin-badge--bad' : ''}`}>
                                        {row.failed_24h} failed in 24 h
                                    </span>
                                    {row.resync_asked_at && <span className="admin-badge">Resync asked</span>}
                                    {age.stale && <span className="admin-badge admin-badge--bad">Sync stopped</span>}
                                </div>
                            </div>

                            <p className="admin-meta">
                                Last sync: {row.last_synced_at ? formatMomentDateTime(row.last_synced_at) : 'never'}
                                {age.days !== null && ` (${age.ago})`}
                            </p>

                            {age.stale && (
                                <p className="admin-meta admin-sync-stopped">
                                    Google signs a testing connection out after seven days. Their Host has to
                                    reconnect from the Calendar tab, and Queue a re-sync tells them.
                                </p>
                            )}

                            {row.last_error && (
                                <div className="admin-error">
                                    <p className="admin-error__text">{row.last_error}</p>
                                    <p className="admin-meta muted">
                                        {row.last_error_function ?? 'unknown function'} ·{' '}
                                        {row.last_error_at ? formatMomentDateTime(row.last_error_at) : ''}
                                    </p>
                                </div>
                            )}

                            <div className="admin-actions">
                                <AdminActionForm
                                    label="Queue a re-sync"
                                    confirmLabel="Ask for a sync"
                                    description="Their Host is notified and the next pull marks this done."
                                    onRun={async (reason) => {
                                        await adminQueueResync(row.household_id, reason);
                                        await refresh();
                                    }}
                                />
                                <AdminActionForm
                                    label="Disconnect calendar"
                                    confirmLabel="Disconnect"
                                    danger
                                    description="The household's Google link is removed. They can reconnect from Calendar."
                                    onRun={async (reason) => {
                                        await adminDisconnectCalendar(row.household_id, reason);
                                        await refresh();
                                    }}
                                />
                            </div>
                        </li>
                    );
                })}
            </ul>

            <AdminHiddenNote />
        </Page>
    );
}
