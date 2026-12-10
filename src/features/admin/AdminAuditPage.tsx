import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Page, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMomentDateTime } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchAdminAuditPage, type AdminAuditRow } from './adminApi';
import { AUDIT_DATE_SHORTCUTS, auditDateRange } from './adminMath';

const GROUPS = [
    { key: '', label: 'Everything' },
    { key: 'accounts', label: 'Accounts' },
    { key: 'support', label: 'Support' },
    { key: 'households', label: 'Households' },
    { key: 'integrations', label: 'Calendar' },
];

const PAGE = 50;

/** Every admin action, with who, what, why and when. Append-only. */
export function AdminAuditPage() {
    const [params, setParams] = useSearchParams();
    const q = params.get('q') ?? '';
    const group = params.get('group') ?? '';
    const from = params.get('from') ?? '';
    const to = params.get('to') ?? '';
    const target = params.get('target') ?? '';

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    return (
        <Page
            eyebrow="Admin"
            title="Audit log"
            purpose="Every action taken from this dashboard, and the reason given for it."
            frame="wide"
        >
            <div className="admin-filters">
                <FormField label="Search" htmlFor="admin-audit-search">
                    <Input
                        id="admin-audit-search"
                        type="search"
                        value={q}
                        placeholder="Action, admin, target or reason"
                        onChange={(e) => setParam('q', e.target.value)}
                    />
                </FormField>
                <div className="admin-chips" role="group" aria-label="Action group">
                    {GROUPS.map((option) => (
                        <button
                            key={option.key || 'all'}
                            type="button"
                            className="admin-chip"
                            aria-pressed={group === option.key}
                            onClick={() => setParam('group', option.key)}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
                <FormField label="From" htmlFor="admin-audit-from">
                    <Input
                        id="admin-audit-from"
                        type="date"
                        value={from}
                        max={to || undefined}
                        onChange={(e) => setParam('from', e.target.value)}
                    />
                </FormField>
                <FormField label="To" htmlFor="admin-audit-to">
                    <Input
                        id="admin-audit-to"
                        type="date"
                        value={to}
                        min={from || undefined}
                        onChange={(e) => setParam('to', e.target.value)}
                    />
                </FormField>
                <FormField label="Account" htmlFor="admin-audit-target" hint="An email or user id">
                    <Input
                        id="admin-audit-target"
                        type="search"
                        value={target}
                        placeholder="Email or user id"
                        onChange={(e) => setParam('target', e.target.value)}
                    />
                </FormField>
            </div>

            <div className="admin-chips" role="group" aria-label="Date shortcuts">
                {AUDIT_DATE_SHORTCUTS.map((option) => {
                    const range = auditDateRange(option.key);
                    return (
                        <button
                            key={option.key}
                            type="button"
                            className="admin-chip"
                            aria-pressed={from === range.from && to === range.to}
                            onClick={() => {
                                const next = new URLSearchParams(params);
                                next.set('from', range.from);
                                next.set('to', range.to);
                                setParams(next, { replace: true });
                            }}
                        >
                            {option.label}
                        </button>
                    );
                })}
                {(from || to) && (
                    <button
                        type="button"
                        className="admin-chip"
                        onClick={() => {
                            const next = new URLSearchParams(params);
                            next.delete('from');
                            next.delete('to');
                            setParams(next, { replace: true });
                        }}
                    >
                        Clear dates
                    </button>
                )}
            </div>

            <AuditList
                key={`${group}:${q}:${from}:${to}:${target}`}
                group={group}
                search={q}
                from={from}
                to={to}
                target={target}
            />

            <p className="muted admin-footnote">
                The log is append-only: no policy allows an update or a delete, so an entry cannot be changed after
                the fact.
            </p>
        </Page>
    );
}

/**
 * The first page, then "Load older" by id. The parent gives this a key per
 * filter pair, so changing a filter starts again at the newest entry instead of
 * mixing two lists.
 */
function AuditList({
    group,
    search,
    from,
    to,
    target,
}: {
    group: string;
    search: string;
    from: string;
    to: string;
    target: string;
}) {
    const first = useAsyncData(['admin-audit', group, search, from, to, target], () =>
        fetchAdminAuditPage(group, search, null, PAGE, from, to, target),
    );
    const [older, setOlder] = useState<AdminAuditRow[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const rows = [...(first.data ?? []), ...older];
    const last = rows.length > 0 ? rows[rows.length - 1].id : null;
    const mayHaveMore = (first.data?.length ?? 0) === PAGE || (older.length > 0 && older.length % PAGE === 0);

    async function loadOlder() {
        if (last === null) return;
        setBusy(true);
        setError(null);
        try {
            const next = await fetchAdminAuditPage(group, search, last, PAGE, from, to, target);
            setOlder((current) => [...current, ...next]);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            {(first.error || error) && <Alert tone="error">{first.error ?? error}</Alert>}
            {first.loading && !first.data && <Spinner size="lg" />}
            {first.data && rows.length === 0 && !first.loading && <p className="muted">No actions recorded yet.</p>}

            <ul className="admin-list">
                {rows.map((entry) => (
                    <li key={entry.id} className="admin-card admin-card--tight">
                        <div className="admin-card__head">
                            <div>
                                <h2 className="admin-card__title">{entry.action}</h2>
                                <p className="admin-card__sub">{entry.reason}</p>
                            </div>
                            <span className="admin-badge">{entry.target_kind}</span>
                        </div>
                        <p className="admin-meta">
                            {entry.admin_email ?? 'System'} · target {entry.target_id} ·{' '}
                            {formatMomentDateTime(entry.created_at)}
                        </p>
                    </li>
                ))}
            </ul>

            {rows.length > 0 && (
                <div className="admin-filters">
                    {mayHaveMore ? (
                        <Button size="sm" variant="secondary" loading={busy} onClick={() => void loadOlder()}>
                            Load older
                        </Button>
                    ) : (
                        <p className="muted">That is the whole log for this filter.</p>
                    )}
                </div>
            )}
        </>
    );
}
