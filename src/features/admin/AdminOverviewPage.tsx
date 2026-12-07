import { Link } from 'react-router-dom';
import { Alert, Page, Spinner } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchAdminOverview } from './adminApi';
import { AdminHiddenNote } from './AdminHiddenNote';

/** What a platform admin sees first: the numbers, and who just arrived. */
export function AdminOverviewPage() {
    const { data, loading, error } = useAsyncData(['admin-overview'], fetchAdminOverview);

    if (loading && !data) return <Spinner size="lg" />;
    if (error) return <Alert tone="error">{error}</Alert>;
    if (!data) return null;

    const figures = [
        { label: 'Accounts', value: data.accounts, to: '/admin/users' },
        { label: 'Households', value: data.households, to: '/admin/households' },
        { label: 'Open issues', value: data.open_issues, to: '/admin/issues?status=open' },
        { label: 'Failed Google syncs, 24 h', value: data.failed_syncs, to: '/admin/integrations' },
    ];

    return (
        <Page eyebrow="Admin" title="Overview" purpose="The service at a glance, without anyone's private content.">
            <div className="admin-grid">
                {figures.map((figure) => (
                    <Link key={figure.label} className="admin-card admin-figure" to={figure.to}>
                        <span className="admin-figure__value">{figure.value}</span>
                        <span className="admin-figure__label">{figure.label}</span>
                    </Link>
                ))}
            </div>

            <section className="admin-section">
                <h2 className="admin-section__title">Recent sign-ups</h2>
                {data.recent_signups.length === 0 ? (
                    <p className="muted">Nobody new in the last 7 days.</p>
                ) : (
                    <ul className="admin-list">
                        {data.recent_signups.map((signup) => (
                            <li key={signup.email} className="admin-row">
                                <span className="admin-row__main">{signup.email}</span>
                                <span className="admin-row__meta muted">{new Date(signup.created_at).toLocaleDateString()}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <AdminHiddenNote />
        </Page>
    );
}
