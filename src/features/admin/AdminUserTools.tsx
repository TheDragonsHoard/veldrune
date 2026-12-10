import { useState } from 'react';
import { Alert, Button, Input, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMomentDateTime } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminActionForm } from './AdminActionForm';
import {
    adminExportUser,
    callAdminAction,
    fetchAdminUserTimeline,
    type AdminTimelineRow,
    type AdminUser,
} from './adminApi';

function downloadJson(name: string, data: unknown) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

/**
 * The account actions on a user (admin_accounts_phase14): send a password
 * reset, export their account's metadata, see the timeline, and close the
 * account in two steps. Every action needs a reason and is audited.
 */
export function AdminUserTools({ user, onChanged }: { user: AdminUser; onChanged: () => Promise<void> }) {
    const [timelineOpen, setTimelineOpen] = useState(false);
    const timeline = useAsyncData(['admin-timeline', user.user_id], () => fetchAdminUserTimeline(user.user_id), undefined, {
        enabled: timelineOpen,
    });

    return (
        <>
            <div className="admin-actions">
                <AdminActionForm
                    label="Send password reset"
                    confirmLabel="Send"
                    description={`Emails a password reset link to ${user.email}.`}
                    onRun={async (reason) => {
                        await callAdminAction({ action: 'send_password_reset', email: user.email, reason });
                    }}
                />
                <AdminActionForm
                    label="Export account data"
                    confirmLabel="Download"
                    description="A JSON file of their account metadata, households, settings and support reports. Never messages, events, recipes or health records."
                    onRun={async (reason) => {
                        const data = await adminExportUser(user.user_id, reason);
                        downloadJson(`veldrune-account-${user.user_id.slice(0, 8)}.json`, data);
                    }}
                />
                <Button size="sm" variant="secondary" onClick={() => setTimelineOpen((v) => !v)} aria-expanded={timelineOpen}>
                    {timelineOpen ? 'Hide timeline' : 'Timeline'}
                </Button>
                <DeleteAccountUser user={user} onChanged={onChanged} />
            </div>

            {timelineOpen && (
                <div className="admin-members">
                    {timeline.loading && !timeline.data && <Spinner />}
                    {timeline.error && <Alert tone="error">{timeline.error}</Alert>}
                    {(timeline.data ?? []).length === 0 && !timeline.loading && <p className="muted">Nothing recorded.</p>}
                    <ul className="admin-list admin-list--tight">
                        {(timeline.data ?? []).map((row: AdminTimelineRow, index) => (
                            <li key={`${row.at}-${index}`} className="admin-row admin-row--stack">
                                <span className="admin-row__main">{row.title}</span>
                                <span className="admin-row__meta muted">
                                    {row.detail ? `${row.detail} · ` : ''}
                                    {row.kind} · {formatMomentDateTime(row.at)}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </>
    );
}

function DeleteAccountUser({ user, onChanged }: { user: AdminUser; onChanged: () => Promise<void> }) {
    const [step, setStep] = useState<0 | 1 | 2>(0);
    const [typed, setTyped] = useState('');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);

    if (done) return <p className="admin-action__done">Account deleted.</p>;

    if (step === 0) {
        return (
            <Button size="sm" variant="danger" onClick={() => setStep(1)}>
                Delete account…
            </Button>
        );
    }

    async function remove() {
        setBusy(true);
        setError(null);
        try {
            await callAdminAction({ action: 'delete_user', userId: user.user_id, reason });
            setDone(true);
            await onChanged();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    const ready = typed.trim().toLowerCase() === user.email.toLowerCase() && reason.trim().length >= 10;

    return (
        <div className="admin-action admin-action--danger">
            <p className="admin-action__note">
                {step === 1
                    ? `This is the first step. It does nothing yet. The next screen asks for a final confirmation before ${user.email} is closed.`
                    : 'This cannot be undone. The account is closed with the same rules as their own Delete my account, then the sign-in is removed. A household that would be left without a Host is refused.'}
            </p>

            <label className="admin-action__field">
                <span className="admin-action__label">Reason (kept in the audit log)</span>
                <Input value={reason} placeholder="At least 10 characters" onChange={(e) => setReason(e.target.value)} />
            </label>

            {step === 1 ? (
                <>
                    <label className="admin-action__field">
                        <span className="admin-action__label">Type the account's email to continue</span>
                        <Input value={typed} placeholder={user.email} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
                    </label>
                    {error && <p className="admin-action__error">{error}</p>}
                    <div className="admin-action__buttons">
                        <Button size="sm" variant="danger" disabled={!ready} onClick={() => setStep(2)}>
                            Continue
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                                setStep(0);
                                setTyped('');
                                setError(null);
                            }}
                        >
                            Cancel
                        </Button>
                    </div>
                </>
            ) : (
                <>
                    <p className="admin-action__note">
                        Final check: delete <strong>{user.email}</strong> now?
                    </p>
                    {error && <p className="admin-action__error">{error}</p>}
                    <div className="admin-action__buttons">
                        <Button size="sm" variant="danger" loading={busy} onClick={() => void remove()}>
                            Delete permanently
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setStep(1)}>
                            Back
                        </Button>
                    </div>
                </>
            )}
        </div>
    );
}
