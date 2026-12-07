import { useSearchParams } from 'react-router-dom';
import { Alert, FormField, Input, Page, Spinner } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchAdminAudit } from './adminApi';

/** Every admin action, with who, what, why and when. Append-only. */
export function AdminAuditPage() {
    const [params, setParams] = useSearchParams();
    const q = params.get('q') ?? '';

    const { data, loading, error } = useAsyncData(['admin-audit', q], () => fetchAdminAudit(q));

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
                        onChange={(e) => {
                            const next = new URLSearchParams(params);
                            if (e.target.value) next.set('q', e.target.value);
                            else next.delete('q');
                            setParams(next, { replace: true });
                        }}
                    />
                </FormField>
            </div>

            {error && <Alert tone="error">{error}</Alert>}
            {loading && !data && <Spinner size="lg" />}
            {data && data.length === 0 && !loading && <p className="muted">No actions recorded yet.</p>}

            <ul className="admin-list">
                {(data ?? []).map((entry) => (
                    <li key={entry.id} className="admin-card admin-card--tight">
                        <div className="admin-card__head">
                            <div>
                                <h2 className="admin-card__title">{entry.action}</h2>
                                <p className="admin-card__sub">{entry.reason}</p>
                            </div>
                            <span className="admin-badge">{entry.target_kind}</span>
                        </div>
                        <p className="admin-meta">
                            {entry.admin_email ?? 'unknown admin'} · target {entry.target_id} ·{' '}
                            {new Date(entry.created_at).toLocaleString()}
                        </p>
                    </li>
                ))}
            </ul>

            <p className="muted admin-footnote">
                The log is append-only: no policy allows an update or a delete, so an entry cannot be changed after
                the fact.
            </p>
        </Page>
    );
}
