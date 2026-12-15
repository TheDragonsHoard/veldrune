import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMomentDateTime, formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminActionForm } from './AdminActionForm';
import {
    REQUEST_STATUSES,
    clearExpiredScreenshots,
    fetchAdminRequestEvents,
    fetchAdminRequests,
    fetchExpiredScreenshots,
    hideRequest,
    mergeRequest,
    replyToRequest,
    requestCategoryLabel,
    requestStatusLabel,
    screenshotLink,
    setRequestStatus,
    type AdminRequest,
    type RequestStatus,
} from '../requests/requestsApi';

const FILTERS = [{ key: '', label: 'All' }, ...REQUEST_STATUSES, { key: 'merged', label: 'Merged' }];

/**
 * Feature requests in the support inbox (stage4_feature_requests): change a
 * status (voters who asked are told), reply as Veldrune Support, keep an
 * internal note, merge duplicates, and keep a title off the public board.
 */
export function AdminRequestsInbox() {
    const [params, setParams] = useSearchParams();
    const status = FILTERS.some((f) => f.key === params.get('status')) ? (params.get('status') ?? '') : '';
    const q = params.get('q') ?? '';

    const { data, loading, error, refresh } = useAsyncData(['admin-feature-requests', status, q], () =>
        fetchAdminRequests(status, q),
    );
    // Merge targets: every open request, whatever the filter shows
    const targets = useAsyncData(['admin-feature-requests', '', ''], () => fetchAdminRequests('', ''));

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    async function changed() {
        await refresh();
        await targets.refresh();
    }

    return (
        <>
            <p className="muted">
                What people asked Veldrune to do. Other people see a public request&rsquo;s title, status and votes only.
                Changing a status notifies every voter who asked to hear.
            </p>
            <div className="admin-filters">
                <FormField label="Search" htmlFor="admin-request-search">
                    <Input
                        id="admin-request-search"
                        type="search"
                        value={q}
                        placeholder="Title or description"
                        onChange={(e) => setParam('q', e.target.value)}
                    />
                </FormField>
                <div className="admin-chips" role="group" aria-label="Request status">
                    {FILTERS.map((option) => (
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
            {data && data.length === 0 && !loading && <p className="empty-line">No feature requests here.</p>}

            <ul className="admin-list">
                {(data ?? []).map((request) => (
                    <RequestCard
                        key={request.id}
                        request={request}
                        targets={(targets.data ?? []).filter((t) => t.id !== request.id && !t.merged_into)}
                        onChanged={changed}
                    />
                ))}
            </ul>

            <ExpiredScreenshots />
        </>
    );
}

function RequestCard({
    request,
    targets,
    onChanged,
}: {
    request: AdminRequest;
    targets: AdminRequest[];
    onChanged: () => Promise<void>;
}) {
    const [nextStatus, setNextStatus] = useState<RequestStatus>(request.status);
    const [reply, setReply] = useState('');
    const [note, setNote] = useState('');
    const [chosenInto, setInto] = useState('');
    const into = targets.some((t) => t.id === chosenInto) ? chosenInto : (targets[0]?.id ?? '');
    const [historyOpen, setHistoryOpen] = useState(false);
    const [told, setTold] = useState<number | null>(null);
    const [shotError, setShotError] = useState<string | null>(null);
    const events = useAsyncData(['admin-feature-request-events', request.id], () => fetchAdminRequestEvents(request.id), undefined, {
        enabled: historyOpen,
    });

    async function openScreenshot() {
        if (!request.screenshot_path) return;
        setShotError(null);
        try {
            window.open(await screenshotLink(request.screenshot_path), '_blank', 'noopener');
        } catch (err) {
            setShotError(getErrorMessage(err));
        }
    }

    return (
        <li className="admin-card">
            <div className="admin-card__head">
                <div>
                    <h2 className="admin-card__title">{request.title}</h2>
                    <p className="admin-card__sub">
                        {request.author_email ?? 'Account closed'}
                        {request.household_name ? ` · ${request.household_name}` : ''} ·{' '}
                        {formatMonthDayYear(request.created_at)}
                    </p>
                </div>
                <div className="admin-badges">
                    <span className="admin-badge">{requestStatusLabel(request.status)}</span>
                    <span className="admin-badge">
                        {request.votes} {request.votes === 1 ? 'vote' : 'votes'}
                    </span>
                    {request.is_public ? (
                        request.hidden ? (
                            <span className="admin-badge admin-badge--bad">Hidden from the board</span>
                        ) : (
                            <span className="admin-badge">Public title</span>
                        )
                    ) : (
                        <span className="admin-badge">Private</span>
                    )}
                </div>
            </div>
            <p className="admin-meta">{requestCategoryLabel(request.category)}</p>
            <p className="admin-meta">{request.description}</p>
            {request.merged_into_title && <p className="admin-meta">Merged into “{request.merged_into_title}”.</p>}
            {told !== null && <p className="admin-meta">Done. {told} {told === 1 ? 'voter was' : 'voters were'} told.</p>}
            {shotError && <p className="field__error">{shotError}</p>}

            <div className="admin-actions">
                {request.screenshot_path && (
                    <Button size="sm" variant="secondary" onClick={() => void openScreenshot()}>
                        Open the screenshot
                    </Button>
                )}
                <Button size="sm" variant="secondary" aria-expanded={historyOpen} onClick={() => setHistoryOpen((v) => !v)}>
                    {historyOpen ? 'Hide history' : 'History'}
                </Button>
                <AdminActionForm
                    label="Change status"
                    confirmLabel="Save status"
                    description="Voters who asked to hear get a notification. Use Reply to tell the person who asked more."
                    extra={{ label: 'New status', value: nextStatus, onChange: (v) => setNextStatus(v as RequestStatus) }}
                    choices={REQUEST_STATUSES.map((s) => ({ value: s.key, label: s.label }))}
                    onRun={async (reason) => {
                        setTold(await setRequestStatus(request.id, nextStatus, '', reason));
                        await onChanged();
                    }}
                />
                <AdminActionForm
                    label="Reply"
                    confirmLabel="Send reply"
                    description="Sent as Veldrune Support to the person who asked, and seen by their household if they shared it."
                    extra={{ label: 'Reply', value: reply, onChange: setReply, placeholder: 'Your reply' }}
                    onRun={async (reason) => {
                        await replyToRequest(request.id, reply, false, reason);
                        setReply('');
                        await onChanged();
                    }}
                />
                <AdminActionForm
                    label="Internal note"
                    confirmLabel="Save note"
                    description="Seen by admins only."
                    extra={{ label: 'Note', value: note, onChange: setNote }}
                    onRun={async (reason) => {
                        await replyToRequest(request.id, note, true, reason);
                        setNote('');
                        await onChanged();
                    }}
                />
                {!request.merged_into && targets.length > 0 && (
                    <AdminActionForm
                        label="Merge into…"
                        confirmLabel="Merge"
                        danger
                        description="Its votes move to the request you choose, it leaves the public board, and its voters are told where it went."
                        extra={{ label: 'Merge into', value: into, onChange: setInto }}
                        choices={targets.map((t) => ({ value: t.id, label: `${t.title} (${t.votes})` }))}
                        onRun={async (reason) => {
                            setTold(await mergeRequest(request.id, into, reason));
                            await onChanged();
                        }}
                    />
                )}
                {request.is_public && (
                    <AdminActionForm
                        label={request.hidden ? 'Show on the board' : 'Hide from the board'}
                        confirmLabel={request.hidden ? 'Show' : 'Hide'}
                        description={
                            request.hidden
                                ? 'Its title goes back on the public board.'
                                : 'Use this if the title names someone or holds private information. The person who asked still sees it.'
                        }
                        onRun={async (reason) => {
                            await hideRequest(request.id, !request.hidden, reason);
                            await onChanged();
                        }}
                    />
                )}
            </div>
            {historyOpen && (
                <div className="admin-members">
                    {events.loading && !events.data && <Spinner />}
                    {events.error && <Alert tone="error">{events.error}</Alert>}
                    {events.data && events.data.length === 0 && <p className="muted">Nothing yet.</p>}
                    <ul className="admin-list admin-list--tight">
                        {(events.data ?? []).map((event) => (
                            <li key={event.id} className="admin-row admin-row--stack">
                                <span className="admin-row__main">
                                    {event.kind === 'status' && event.status
                                        ? `Status: ${requestStatusLabel(event.status)}`
                                        : event.kind === 'note'
                                          ? 'Internal note'
                                          : event.kind === 'merge'
                                            ? 'Merged'
                                            : 'Reply'}
                                </span>
                                {event.body && <span>{event.body}</span>}
                                <span className="admin-row__meta muted">{formatMomentDateTime(event.created_at)}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </li>
    );
}

/** Screenshots are kept 90 days. The database can't delete a file, so this does. */
function ExpiredScreenshots() {
    const expired = useAsyncData(['admin-expired-screenshots'], fetchExpiredScreenshots, undefined, { staleTime: 60_000 });
    const count = expired.data?.length ?? 0;

    return (
        <section className="admin-section">
            <h2 className="admin-section__title">Old screenshots</h2>
            <p className="muted">Request screenshots are removed 90 days after they were sent.</p>
            {expired.error && <Alert tone="error">{expired.error}</Alert>}
            {count === 0 ? (
                <p className="empty-line">None waiting to be removed.</p>
            ) : (
                <AdminActionForm
                    label={`Delete ${count} old ${count === 1 ? 'screenshot' : 'screenshots'}`}
                    confirmLabel="Delete"
                    danger
                    description="Deletes the picture files for good. The requests and their replies stay."
                    onRun={async (reason) => {
                        await clearExpiredScreenshots(expired.data ?? [], reason);
                        await expired.refresh();
                    }}
                />
            )}
        </section>
    );
}
