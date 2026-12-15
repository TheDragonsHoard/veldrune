import { Link, useSearchParams } from 'react-router-dom';
import { Alert, FormField, Input, Page, Spinner } from '../../components/ui';
import { formatMomentDateTime, formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminActionForm } from './AdminActionForm';
import { AdminHiddenNote } from './AdminHiddenNote';
import { callAdminAction, fetchAdminUsers } from './adminApi';
import { AdminUserTools } from './AdminUserTools';

const STATUSES = [
    { key: '', label: 'Everyone' },
    { key: 'active', label: 'Active' },
    { key: 'disabled', label: 'Disabled' },
    { key: 'no_household', label: 'No household' },
];

/** Search by email or name, see who they are, disable or bring them back. */
export function AdminUsersPage() {
    const [params, setParams] = useSearchParams();
    const q = params.get('q') ?? '';
    const status = params.get('status') ?? '';

    const { data, loading, error, refresh } = useAsyncData(['admin-users', q, status], () => fetchAdminUsers(q, status), undefined, {
        staleTime: 0,
    });

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    return (
        <Page eyebrow="Admin" title="Users" purpose="Every sign-in, and what it belongs to." frame="wide">
            <div className="admin-filters">
                <FormField label="Search" htmlFor="admin-user-search">
                    <Input
                        id="admin-user-search"
                        type="search"
                        value={q}
                        placeholder="Email or display name"
                        onChange={(e) => setParam('q', e.target.value)}
                    />
                </FormField>
                <div className="admin-chips" role="group" aria-label="Status">
                    {STATUSES.map((option) => (
                        <button
                            key={option.key || 'all'}
                            type="button"
                            className="admin-chip"
                            aria-pressed={status === option.key}
                            onClick={() => setParam('status', option.key)}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
            </div>

            {error && <Alert tone="error">{error}</Alert>}
            {loading && !data && <Spinner size="lg" />}

            {data && data.length === 0 && !loading && <p className="muted">No accounts match.</p>}
            {data && data.length >= 100 && (
                <p className="admin-meta">Showing the newest 100 matching accounts. Search to narrow the list.</p>
            )}

            <ul className="admin-list">
                {(data ?? []).map((user) => (
                    <li key={user.user_id} className="admin-card">
                        <div className="admin-card__head">
                            <div>
                                <h2 className="admin-card__title">{user.display_name || user.email}</h2>
                                <p className="admin-card__sub">{user.email}</p>
                            </div>
                            <div className="admin-badges">
                                {user.disabled && <span className="admin-badge admin-badge--bad">Disabled</span>}
                                {!user.confirmed && <span className="admin-badge">Unconfirmed</span>}
                                {user.households.length === 0 && <span className="admin-badge">No household</span>}
                            </div>
                        </div>

                        <p className="admin-meta">
                            Joined {formatMonthDayYear(user.created_at)} · Last sign-in{' '}
                            {user.last_sign_in_at ? formatMomentDateTime(user.last_sign_in_at) : 'never'}
                        </p>

                        {user.households.length > 0 && (
                            <p className="admin-meta">
                                Households: {user.households.map((h) => `${h.name} (${h.role})`).join(' · ')}
                            </p>
                        )}

                        <p className="admin-meta">
                            <Link to={`/admin/audit?target=${encodeURIComponent(user.user_id)}`}>
                                Open their audit trail
                            </Link>
                        </p>

                        <div className="admin-actions">
                            {user.disabled ? (
                                <AdminActionForm
                                    label="Re-enable login"
                                    confirmLabel="Re-enable"
                                    description="Their password and history are kept; they can sign in again."
                                    onRun={async (reason) => {
                                        await callAdminAction({ action: 'enable_user', userId: user.user_id, reason });
                                        await refresh();
                                    }}
                                />
                            ) : (
                                <AdminActionForm
                                    label="Disable login"
                                    confirmLabel="Disable"
                                    danger
                                    description="They can't sign in until this is undone. Their household's data stays as it is."
                                    onRun={async (reason) => {
                                        await callAdminAction({ action: 'disable_user', userId: user.user_id, reason });
                                        await refresh();
                                    }}
                                />
                            )}
                            <AdminActionForm
                                label="Resend sign-up email"
                                confirmLabel="Send"
                                description="Sends the confirmation link again to this address."
                                onRun={async (reason) => {
                                    await callAdminAction({ action: 'resend_signup', email: user.email, reason });
                                }}
                            />
                        </div>

                        <AdminUserTools user={user} onChanged={refresh} />
                    </li>
                ))}
            </ul>

            <AdminHiddenNote />
        </Page>
    );
}
