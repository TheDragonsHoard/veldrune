import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Page, Select, Spinner, Tabs } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMomentDateTime, formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminActionForm } from './AdminActionForm';
import { AdminHiddenNote } from './AdminHiddenNote';
import { AdminRequestsInbox } from './AdminRequestsInbox';
import { SupportBroadcast } from './SupportBroadcast';
import { SupportDigestSetting } from './SupportDigestSetting';
import { SupportTemplates } from './SupportTemplates';
import {
    adminAddIssueNote,
    adminReplyToIssue,
    adminSetIssueStatus,
    emailIssueReply,
    fetchAdminIssueEvents,
    fetchAdminIssues,
    fetchAdminTemplates,
    type AdminIssue,
    type AdminTemplate,
} from './adminApi';
import { CATEGORY_LABELS } from './adminMath';

const STATUSES = [
    { key: '', label: 'All' },
    { key: 'open', label: 'Open' },
    { key: 'in_progress', label: 'In progress' },
    { key: 'resolved', label: 'Resolved' },
];

const CATEGORIES = [
    { key: '', label: 'Every category' },
    ...Object.entries(CATEGORY_LABELS).map(([key, label]) => ({ key, label })),
];

function categoryName(category: string): string {
    return CATEGORY_LABELS[category] ?? category;
}

function deliveryWord(delivery: string | null): string {
    if (delivery === 'sent') return 'Emailed';
    if (delivery === 'failed') return 'Email failed';
    if (delivery === 'skipped') return 'No email';
    return '';
}

type InboxKey = 'reports' | 'requests';
const INBOXES: { key: InboxKey; label: string }[] = [
    { key: 'reports', label: 'Problem reports' },
    { key: 'requests', label: 'Feature requests' },
];

/**
 * One support inbox (stage4_feature_requests): problem reports and feature
 * requests side by side, then notices, the digest and the reply templates.
 */
export function AdminIssuesPage() {
    const [params, setParams] = useSearchParams();
    const inbox: InboxKey = params.get('inbox') === 'requests' ? 'requests' : 'reports';

    return (
        <Page
            eyebrow="Admin"
            title="Issues"
            purpose="Problem reports and feature requests, worked through in the open."
            frame="wide"
        >
            <Tabs
                label="Support inbox"
                items={INBOXES}
                value={inbox}
                onChange={(key) => {
                    // Each inbox has its own filters
                    const next = new URLSearchParams();
                    if (key === 'requests') next.set('inbox', 'requests');
                    setParams(next, { replace: true });
                }}
            >
                {inbox === 'reports' ? <ProblemReports /> : <AdminRequestsInbox />}
            </Tabs>

            <SupportDigestSetting manage />
            <SupportBroadcast />
            <SupportTemplates />
            <AdminHiddenNote />
        </Page>
    );
}

/** The problem reports: what people reported, and what was done about it. */
function ProblemReports() {
    const [params, setParams] = useSearchParams();
    const status = params.get('status') ?? '';
    const q = params.get('q') ?? '';
    const category = params.get('category') ?? '';
    const issueId = params.get('issue') ?? '';

    const templates = useAsyncData(['admin-templates'], fetchAdminTemplates);
    const { data, loading, error, refresh } = useAsyncData(['admin-issues', status, q, category], () =>
        fetchAdminIssues(status, q, category),
    );

    const shown = issueId ? (data ?? []).filter((issue) => issue.id === issueId) : (data ?? []);

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    return (
        <>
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
                <FormField label="Category" htmlFor="admin-issue-category">
                    <Select
                        id="admin-issue-category"
                        value={category}
                        onChange={(e) => setParam('category', e.target.value)}
                    >
                        {CATEGORIES.map((option) => (
                            <option key={option.key || 'all'} value={option.key}>
                                {option.label}
                            </option>
                        ))}
                    </Select>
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

            {issueId && (
                <div className="admin-filters">
                    <p className="admin-meta">Showing one report.</p>
                    <Button size="sm" variant="secondary" onClick={() => setParam('issue', '')}>
                        Show the whole queue
                    </Button>
                </div>
            )}

            {shown.length === 0 && !loading && (
                <p className="muted">{issueId ? 'That report is not in this view.' : 'Nothing in the queue.'}</p>
            )}
            {!issueId && (data ?? []).length >= 200 && (
                <p className="admin-meta">Showing the newest 200 matching reports. Use search or a filter to narrow the queue.</p>
            )}

            <ul className="admin-list">
                {shown.map((issue) => (
                    <IssueCard
                        key={issue.id}
                        issue={issue}
                        initialOpen={Boolean(issueId)}
                        templates={templates.data ?? []}
                        onChanged={async () => {
                            await refresh();
                            await templates.refresh();
                        }}
                    />
                ))}
            </ul>

        </>
    );
}

function IssueCard({
    issue,
    templates,
    onChanged,
    initialOpen = false,
}: {
    issue: AdminIssue;
    templates: AdminTemplate[];
    onChanged: () => Promise<void>;
    initialOpen?: boolean;
}) {
    const [open, setOpen] = useState(initialOpen);
    const [writing, setWriting] = useState<'note' | 'reply' | null>(null);
    const [note, setNote] = useState<string | null>(null);

    const events = useAsyncData(['admin-issue-events', issue.id], () => fetchAdminIssueEvents(issue.id), undefined, {
        enabled: open,
    });

    async function changed() {
        await events.refresh();
        await onChanged();
    }

    async function send(body: string, reason: string): Promise<string> {
        if (writing === 'note') {
            await adminAddIssueNote(issue.id, body, reason);
            return 'Note saved. The household never sees it.';
        }

        const eventId = await adminReplyToIssue(issue.id, body, reason);
        try {
            const delivery = await emailIssueReply(eventId, reason);
            if (delivery === 'sent') return 'Reply sent and emailed.';
            if (delivery === 'failed') return 'Reply sent. The email failed; it is still in their bell.';
            if (delivery === 'skipped') {
                return 'Reply sent. No email was sent: either they turned email notices off, or mail is not set up.';
            }
            return 'Reply sent.';
        } catch (err) {
            return `Reply sent. The email could not be attempted (${getErrorMessage(err)}).`;
        }
    }

    return (
        <li className="admin-card">
            <div className="admin-card__head">
                <div>
                    <h2 className="admin-card__title">{issue.title}</h2>
                    <p className="admin-card__sub">
                        {issue.reporter_name}
                        {issue.reporter_email ? ` · ${issue.reporter_email}` : ''} · {issue.household_name} ·{' '}
                        {formatMonthDayYear(issue.created_at)}
                    </p>
                </div>
                <div className="admin-badges">
                    <span className="admin-badge">{categoryName(issue.category)}</span>
                    {issue.reopened_at && (
                        <span
                            className="admin-badge admin-badge--reopened"
                            title="The reporter wrote back after this report was resolved; it is back in the queue."
                        >
                            Reopened {formatMonthDayYear(issue.reopened_at)}
                        </span>
                    )}
                    <span className={`admin-badge admin-badge--${issue.status}`}>{issue.status.replace('_', ' ')}</span>
                </div>
            </div>

            <p className="admin-meta">{issue.description}</p>

            {note && <Alert tone="success">{note}</Alert>}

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

                <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                        setWriting(writing === 'note' ? null : 'note');
                        setNote(null);
                    }}
                >
                    Add a note
                </Button>
                <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                        setWriting(writing === 'reply' ? null : 'reply');
                        setNote(null);
                    }}
                >
                    Reply to the reporter
                </Button>
            </div>

            {writing && (
                <WriteForm
                    kind={writing}
                    templates={templates}
                    onClose={() => setWriting(null)}
                    onSent={async (message) => {
                        setWriting(null);
                        setNote(message);
                        await changed();
                    }}
                    send={send}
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
                                    {event.kind === 'status' ? `Status → ${event.status}` : event.body}
                                </span>
                                <span className="admin-row__meta muted">
                                    {event.kind} · {event.admin_email ?? 'system'} ·{' '}
                                    {formatMomentDateTime(event.created_at)}
                                    {event.delivery && (
                                        <>
                                            {' '}
                                            · <span className="admin-badge">{deliveryWord(event.delivery)}</span>
                                        </>
                                    )}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </li>
    );
}

/**
 * A note or a reply: the words, then the reason that goes in the audit log.
 * A reply offers the stored templates to start from; sending it also asks for
 * the email copy, which the person may have turned off.
 */
function WriteForm({
    kind,
    templates,
    send,
    onClose,
    onSent,
}: {
    kind: 'note' | 'reply';
    templates: AdminTemplate[];
    send: (body: string, reason: string) => Promise<string>;
    onClose: () => void;
    onSent: (note: string) => Promise<void>;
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
            const message = await send(body, reason);
            await onSent(message);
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
                    : 'This reaches the person who reported it as a notification in Veldrune, and by email if they asked for that.'}
            </p>
            {kind === 'reply' && templates.length > 0 && (
                <label className="admin-action__field">
                    <span className="admin-action__label">Start from a template</span>
                    <Select
                        defaultValue=""
                        onChange={(e) => {
                            const chosen = templates.find((template) => template.id === e.target.value);
                            if (chosen) setBody(chosen.body);
                        }}
                    >
                        <option value="">Write it myself</option>
                        {templates.map((template) => (
                            <option key={template.id} value={template.id}>
                                {template.name}
                            </option>
                        ))}
                    </Select>
                </label>
            )}
            <label className="admin-action__field">
                <span className="admin-action__label">{kind === 'note' ? 'Note' : 'Reply'}</span>
                <textarea
                    className="input admin-action__body"
                    rows={kind === 'reply' ? 7 : 3}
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
