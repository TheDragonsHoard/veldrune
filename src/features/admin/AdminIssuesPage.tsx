import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Page, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminActionForm } from './AdminActionForm';
import { AdminHiddenNote } from './AdminHiddenNote';
import {
    adminAddIssueNote,
    adminReplyToIssue,
    adminSetIssueStatus,
    fetchAdminIssueEvents,
    fetchAdminIssues,
    type AdminIssue,
} from './adminApi';

const STATUSES = [
    { key: '', label: 'All' },
    { key: 'open', label: 'Open' },
    { key: 'in_progress', label: 'In progress' },
    { key: 'resolved', label: 'Resolved' },
];

/** The support queue: what people reported, and what was done about it. */
export function AdminIssuesPage() {
    const [params, setParams] = useSearchParams();
    const status = params.get('status') ?? '';
    const q = params.get('q') ?? '';

    const { data, loading, error, refresh } = useAsyncData(['admin-issues', status, q], () =>
        fetchAdminIssues(status, q),
    );

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    return (
        <Page eyebrow="Admin" title="Issues" purpose="Reports from households, worked through in the open." frame="wide">
            <div className="admin-filters">
                <FormField label="Search" htmlFor="admin-issue-search">
                    <Input
                        id="admin-issue-search"
                        type="search"
                        value={q}
                        placeholder="Title or description"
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
            {data && data.length === 0 && !loading && <p className="muted">Nothing in the queue.</p>}

            <ul className="admin-list">
                {(data ?? []).map((issue) => (
                    <IssueCard key={issue.id} issue={issue} onChanged={refresh} />
                ))}
            </ul>

            <AdminHiddenNote />
        </Page>
    );
}

function IssueCard({ issue, onChanged }: { issue: AdminIssue; onChanged: () => Promise<void> }) {
    const [open, setOpen] = useState(false);
    const [writing, setWriting] = useState<'note' | 'reply' | null>(null);

    const events = useAsyncData(['admin-issue-events', issue.id], () => fetchAdminIssueEvents(issue.id), undefined, {
        enabled: open,
    });

    async function changed() {
        await events.refresh();
        await onChanged();
    }

    return (
        <li className="admin-card">
            <div className="admin-card__head">
                <div>
                    <h2 className="admin-card__title">{issue.title}</h2>
                    <p className="admin-card__sub">
                        {issue.reporter_name}
                        {issue.reporter_email ? ` · ${issue.reporter_email}` : ''} · {issue.household_name} ·{' '}
                        {new Date(issue.created_at).toLocaleDateString()}
                    </p>
                </div>
                <span className={`admin-badge admin-badge--${issue.status}`}>{issue.status.replace('_', ' ')}</span>
            </div>

            <p className="admin-meta">{issue.description}</p>

            <div className="admin-actions">
                <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
                    {open ? 'Hide history' : `History (${issue.event_count})`}
                </Button>

                {(['in_progress', 'resolved', 'open'] as const)
                    .filter((next) => next !== issue.status)
                    .map((next) => (
                        <AdminActionForm
                            key={next}
                            label={`Mark ${next.replace('_', ' ')}`}
                            confirmLabel="Save"
                            onRun={async (reason) => {
                                await adminSetIssueStatus(issue.id, next, reason);
                                await changed();
                            }}
                        />
                    ))}

                <Button size="sm" variant="secondary" onClick={() => setWriting(writing === 'note' ? null : 'note')}>
                    Add a note
                </Button>
                <Button size="sm" variant="primary" onClick={() => setWriting(writing === 'reply' ? null : 'reply')}>
                    Reply to the reporter
                </Button>
            </div>

            {writing && (
                <WriteForm
                    kind={writing}
                    onClose={() => setWriting(null)}
                    onSent={async () => {
                        setWriting(null);
                        await changed();
                    }}
                    send={(body, reason) =>
                        writing === 'note'
                            ? adminAddIssueNote(issue.id, body, reason)
                            : adminReplyToIssue(issue.id, body, reason)
                    }
                />
            )}

            {open && (
                <div className="admin-members">
                    {events.loading && !events.data && <Spinner />}
                    {events.error && <Alert tone="error">{events.error}</Alert>}
                    {(events.data ?? []).length === 0 && <p className="muted">Nothing yet.</p>}
                    <ul className="admin-list admin-list--tight">
                        {(events.data ?? []).map((event) => (
                            <li key={event.id} className="admin-row admin-row--stack">
                                <span className="admin-row__main">
                                    {event.kind === 'status'
                                        ? `Status → ${event.status}`
                                        : event.body}
                                </span>
                                <span className="admin-row__meta muted">
                                    {event.kind} · {event.admin_email ?? 'system'} ·{' '}
                                    {new Date(event.created_at).toLocaleString()}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </li>
    );
}

/** A note or a reply: the words, then the reason that goes in the audit log. */
function WriteForm({
    kind,
    send,
    onClose,
    onSent,
}: {
    kind: 'note' | 'reply';
    send: (body: string, reason: string) => Promise<void>;
    onClose: () => void;
    onSent: () => Promise<void>;
}) {
    const [body, setBody] = useState('');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const ready = body.trim().length > 0 && reason.trim().length >= 10;

    async function run() {
        if (!ready) return;
        setBusy(true);
        setError(null);
        try {
            await send(body, reason);
            await onSent();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="admin-action">
            <p className="admin-action__note">
                {kind === 'note'
                    ? 'Internal note: the household never sees this.'
                    : 'This reaches the person who reported it as a notification in Veldrune.'}
            </p>
            <label className="admin-action__field">
                <span className="admin-action__label">{kind === 'note' ? 'Note' : 'Reply'}</span>
                <textarea
                    className="input admin-action__body"
                    rows={3}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    autoFocus
                />
            </label>
            <label className="admin-action__field">
                <span className="admin-action__label">Reason (kept in the audit log)</span>
                <Input value={reason} placeholder="At least 10 characters" onChange={(e) => setReason(e.target.value)} />
            </label>
            {error && <p className="admin-action__error">{error}</p>}
            <div className="admin-action__buttons">
                <Button size="sm" loading={busy} disabled={!ready} onClick={() => void run()}>
                    {kind === 'note' ? 'Save note' : 'Send reply'}
                </Button>
                <Button size="sm" variant="ghost" onClick={onClose}>
                    Cancel
                </Button>
            </div>
        </div>
    );
}
