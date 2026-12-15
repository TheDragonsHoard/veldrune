import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Page, Select, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMomentDateTime } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminHiddenNote } from './AdminHiddenNote';
import {
    fetchAdminErrors,
    triageAdminError,
    type ErrorGroup,
    type ErrorPriority,
    type ErrorStatus,
} from './adminInsightsApi';

const ERROR_STATUSES: { key: ErrorStatus; label: string }[] = [
    { key: 'new', label: 'New' },
    { key: 'investigating', label: 'Investigating' },
    { key: 'fixed', label: 'Fixed' },
    { key: 'wont_fix', label: "Won't fix" },
];

const ERROR_PRIORITIES: { key: ErrorPriority; label: string }[] = [
    { key: 'urgent', label: 'Urgent' },
    { key: 'high', label: 'High' },
    { key: 'normal', label: 'Normal' },
    { key: 'low', label: 'Low' },
];

const FILTERS = [{ key: '', label: 'All' }, ...ERROR_STATUSES];

function statusName(status: ErrorStatus): string {
    return ERROR_STATUSES.find((s) => s.key === status)?.label ?? status;
}

/**
 * Errors (stage3b_admin_gaps): crashes and function failures grouped by what
 * they say, once numbers and quoted values are set aside, with a status, a
 * priority and an internal note for each group. The text is scrubbed of emails,
 * phone numbers, ids and tokens before it is ever stored.
 */
export function AdminErrorsPage() {
    const [params, setParams] = useSearchParams();
    const status = FILTERS.some((f) => f.key === params.get('status')) ? (params.get('status') ?? '') : '';
    const q = params.get('q') ?? '';

    const { data, loading, error, refresh } = useAsyncData(['admin-errors', status, q], () => fetchAdminErrors(status, q), undefined, {
        staleTime: 0,
    });

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    return (
        <Page
            eyebrow="Admin"
            title="Errors"
            purpose="What has failed, grouped, so each problem is triaged once."
            frame="wide"
        >
            <p className="muted">
                Similar errors are grouped: two messages that differ only in a number or a quoted value count as one
                problem. Emails, phone numbers, ids, tokens and query strings are removed before an error is stored, and
                the log keeps 90 days. A group marked fixed that happens again is flagged.
            </p>

            <div className="admin-filters">
                <FormField label="Search" htmlFor="admin-error-search">
                    <Input
                        id="admin-error-search"
                        type="search"
                        value={q}
                        placeholder="Message, page or function"
                        onChange={(e) => setParam('q', e.target.value)}
                    />
                </FormField>
                <div className="admin-chips" role="group" aria-label="Status">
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
            {data && data.length === 0 && !loading && (
                <p className="empty-line">{status || q ? 'No errors match.' : 'Nothing has failed in the last 90 days.'}</p>
            )}

            <ul className="admin-list">
                {(data ?? []).map((group) => (
                    <ErrorCard key={group.group_key} group={group} onChanged={refresh} />
                ))}
            </ul>

            <AdminHiddenNote />
        </Page>
    );
}

function ErrorCard({ group, onChanged }: { group: ErrorGroup; onChanged: () => Promise<void> }) {
    const [open, setOpen] = useState(false);
    const [nextStatus, setNextStatus] = useState<ErrorStatus>(group.status);
    const [priority, setPriority] = useState<ErrorPriority>(group.priority);
    const [note, setNote] = useState(group.note ?? '');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    const id = `error-${group.group_key}`;
    const where = group.source === 'function' ? `Function ${group.function_name ?? 'unknown'}` : `Page ${group.page ?? 'unknown'}`;

    async function save() {
        if (reason.trim().length < 10) return;
        setBusy(true);
        setFailure(null);
        try {
            await triageAdminError({ group: group.group_key, status: nextStatus, priority, note, reason });
            setOpen(false);
            setReason('');
            await onChanged();
        } catch (err) {
            setFailure(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <li className="admin-card">
            <div className="admin-card__head">
                <p className="admin-error__message">{group.message}</p>
                <div className="admin-badges">
                    {group.seen_again && <span className="admin-badge admin-badge--bad">Seen again</span>}
                    {(group.priority === 'urgent' || group.priority === 'high') && (
                        <span className="admin-badge admin-badge--bad">
                            {ERROR_PRIORITIES.find((p) => p.key === group.priority)?.label}
                        </span>
                    )}
                    <span className="admin-badge">{statusName(group.status)}</span>
                    <span className="admin-badge">{group.kind}</span>
                </div>
            </div>
            <p className="admin-meta">
                {where} · {group.occurrences} {group.occurrences === 1 ? 'time' : 'times'}
                {group.variants > 1 ? ` in ${group.variants} variants` : ''} · first {formatMomentDateTime(group.first_seen)} ·
                last {formatMomentDateTime(group.last_seen)}
            </p>
            {group.note && <p className="admin-meta">Note: {group.note}</p>}

            {open ? (
                <div className="admin-action">
                    <div className="admin-error__triage">
                        <FormField label="Status" htmlFor={`${id}-status`}>
                            <Select
                                id={`${id}-status`}
                                value={nextStatus}
                                onChange={(e) => setNextStatus(e.target.value as ErrorStatus)}
                            >
                                {ERROR_STATUSES.map((option) => (
                                    <option key={option.key} value={option.key}>
                                        {option.label}
                                    </option>
                                ))}
                            </Select>
                        </FormField>
                        <FormField label="Priority" htmlFor={`${id}-priority`}>
                            <Select
                                id={`${id}-priority`}
                                value={priority}
                                onChange={(e) => setPriority(e.target.value as ErrorPriority)}
                            >
                                {ERROR_PRIORITIES.map((option) => (
                                    <option key={option.key} value={option.key}>
                                        {option.label}
                                    </option>
                                ))}
                            </Select>
                        </FormField>
                        <FormField label="Internal note" htmlFor={`${id}-note`} hint="Only admins see this.">
                            <Input id={`${id}-note`} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
                        </FormField>
                        <FormField
                            label="Reason (kept in the audit log)"
                            htmlFor={`${id}-reason`}
                            error={failure ?? undefined}
                        >
                            <Input
                                id={`${id}-reason`}
                                value={reason}
                                placeholder="At least 10 characters"
                                onChange={(e) => setReason(e.target.value)}
                            />
                        </FormField>
                        <div className="admin-action__buttons">
                            <Button
                                size="sm"
                                loading={busy}
                                disabled={reason.trim().length < 10}
                                onClick={() => void save()}
                            >
                                Save triage
                            </Button>
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                    setOpen(false);
                                    setFailure(null);
                                    setReason('');
                                }}
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="admin-actions">
                    <Button size="sm" variant="secondary" onClick={() => setOpen(true)} aria-expanded={false}>
                        Triage
                    </Button>
                </div>
            )}
        </li>
    );
}
