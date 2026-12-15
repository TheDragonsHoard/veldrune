import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Page, Spinner } from '../../components/ui';
import { formatMomentDateTime, formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminActionForm } from './AdminActionForm';
import { AdminHiddenNote } from './AdminHiddenNote';
import { ADMIN_USERS_PAGE, callAdminAction, fetchAdminUsers, type AdminUser } from './adminApi';
import { AdminUserTools } from './AdminUserTools';

const STATUSES = [
    { key: '', label: 'Everyone' },
    { key: 'active', label: 'Active' },
    { key: 'disabled', label: 'Disabled' },
    { key: 'unconfirmed', label: 'Unconfirmed' },
    { key: 'no_household', label: 'No household' },
];

/** Search by email or name, see who they are, disable or bring them back. */
export function AdminUsersPage() {
    const [params, setParams] = useSearchParams();
    const q = params.get('q') ?? '';
    const status = params.get('status') ?? '';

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

            {/* A new search starts again from the newest page. */}
            <UserPage key={`${q}|${status}`} q={q} status={status} before={null} />

            <AdminHiddenNote />
        </Page>
    );
}

/**
 * One page of accounts, newest first. "Load more" adds the next page below it,
 * starting after this page's last account, so the pages already shown stay put.
 */
function UserPage({ q, status, before }: { q: string; status: string; before: string | null }) {
    const [showNext, setShowNext] = useState(false);
    const { data, loading, error, refresh } = useAsyncData(
        ['admin-users', q, status, before],
        () => fetchAdminUsers(q, status, before),
        undefined,
        { staleTime: 0 },
    );
    const users: AdminUser[] = data ?? [];
    const full = users.length >= ADMIN_USERS_PAGE;

    return (
        <>
            {error && <Alert tone="error">{error}</Alert>}
            {loading && !data && <Spinner size="lg" />}

            {data && users.length === 0 && !loading && before === null && <p className="muted">No accounts match.</p>}

            <ul className="admin-list">
                {users.map((user) => (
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
                            {user.last_sign_in_at ? formatMomentDateTime(user.last_sign_in_at) : 'never'} · Last active{' '}
                            {user.last_active ? formatMonthDayYear(user.last_active) : 'never'} ·{' '}
                            {user.household_count} {user.household_count === 1 ? 'household' : 'households'}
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
                            {!user.disabled && user.confirmed && (
                                <AdminActionForm
                                    label="Send a sign-in link"
                                    confirmLabel="Send"
                                    description={`Emails ${user.email} a one-time link that signs them in. It never creates an account.`}
                                    onRun={async (reason) => {
                                        await callAdminAction({ action: 'send_sign_in_link', email: user.email, reason });
                                    }}
                                />
                            )}
                        </div>

                        <AdminUserTools user={user} onChanged={refresh} />
                    </li>
                ))}
            </ul>

            {full &&
                (showNext ? (
                    <UserPage q={q} status={status} before={users[users.length - 1].created_at} />
                ) : (
                    <Button variant="secondary" onClick={() => setShowNext(true)}>
                        Load {ADMIN_USERS_PAGE} more
                    </Button>
                ))}
        </>
    );
}
