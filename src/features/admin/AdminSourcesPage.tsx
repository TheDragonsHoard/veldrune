import { Alert, Page, Spinner, Stat, StatStrip } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminHiddenNote } from './AdminHiddenNote';
import { fetchAdminSources, type AdminDataSource } from './adminSourcesApi';
import {
    activityOf,
    approvalOf,
    cacheOf,
    groupByKind,
    householdsOf,
    keyOf,
    statusOf,
    totalsOf,
} from './adminSourcesMath';

/**
 * /admin/sources (data_sources_phase87, Dec 11, 2026): every outside source
 * Veldrune reads, with the terms it is used under and what has actually run.
 *
 * The point of the page is the question "are we allowed to do this, and is it
 * working?" answered in one place. So each source shows its license and
 * attribution, the caching cap its own terms state (not Veldrune's choice),
 * its display rules, what leaves Veldrune for it, which secret it needs by
 * name, and then counts only: runs, failures, live offers, kept places, and
 * households held to the platform's 10-household minimum.
 *
 * Nothing here can change a source. Terms are edited by migration, so the page
 * that reports a rule can't quietly rewrite it.
 */
export function AdminSourcesPage() {
    const { data, loading, error } = useAsyncData(['admin-sources'], fetchAdminSources, undefined, {
        staleTime: 60_000,
    });

    const rows = data ?? [];
    const totals = totalsOf(rows);
    const groups = groupByKind(rows);

    return (
        <Page
            eyebrow="Admin"
            title="Sources"
            purpose="Every outside source, the terms it is used under, and whether it is running. Counts only."
            frame="wide"
        >
            {error && <Alert tone="error">{error}</Alert>}
            {loading && !data && <Spinner size="lg" />}

            {data && (
                <>
                    <StatStrip>
                        <Stat label="Registered" value={totals.registered} hint="Every source Veldrune reads" />
                        <Stat label="Terms approved" value={totals.approved} hint="Read and agreed by the owner" />
                        <Stat
                            label="Not approved"
                            value={totals.unapproved}
                            hint={totals.unapproved > 0 ? 'Nothing should be running from these' : 'Nothing outstanding'}
                        />
                        <Stat label="Need a key" value={totals.needKey} hint="A Supabase secret, by name only" />
                    </StatStrip>

                    <section className="admin-section">
                        <h2 className="admin-section__title">How to read this page</h2>
                        <p className="muted">
                            A source is only used once its terms have been read and marked approved. The caching figure is
                            the cap the source&rsquo;s own terms state, which can be stricter than what Veldrune keeps; a
                            blank means the terms state none. Household counts follow the platform&rsquo;s minimum, so a
                            source used by a handful of households reads as &ldquo;fewer than 10&rdquo; rather than as a
                            number. No upload&rsquo;s contents, price or product name appears anywhere on this page.
                        </p>
                    </section>

                    {groups.length === 0 ? (
                        <p className="empty-line">No source is registered yet.</p>
                    ) : (
                        groups.map((group) => (
                            <section className="admin-section" key={group.kind} aria-labelledby={`sources-${group.kind}`}>
                                <h2 className="admin-section__title" id={`sources-${group.kind}`}>
                                    {group.label}
                                </h2>
                                <ul className="admin-list">
                                    {group.rows.map((source) => (
                                        <SourceCard key={source.key} source={source} />
                                    ))}
                                </ul>
                            </section>
                        ))
                    )}
                </>
            )}

            <AdminHiddenNote />
        </Page>
    );
}

function SourceCard({ source }: { source: AdminDataSource }) {
    const status = statusOf(source);
    const where = source.license_url ?? null;
    const credit = source.attribution_url ?? null;

    return (
        <li className="admin-card">
            <div className="admin-card__head">
                <div>
                    <h3 className="admin-card__title">{source.label}</h3>
                    <p className="admin-card__sub">
                        {source.provider} · <span className="admin-meta-inline">{source.key}</span>
                    </p>
                </div>
                <div className="admin-badges">
                    <span
                        className={`admin-badge${status.tone === 'good' ? ' admin-badge--resolved' : ''}${
                            status.tone === 'bad' ? ' admin-badge--bad' : ''
                        }`}
                    >
                        {status.label}
                    </span>
                    {source.paid && <span className="admin-badge">Paid</span>}
                    <span className="admin-badge">{source.requires_key ? 'Needs a key' : 'No key'}</span>
                </div>
            </div>

            <dl className="admin-facts">
                <dt>Used for</dt>
                <dd>{source.used_for}</dd>

                <dt>License</dt>
                <dd>
                    {source.license}
                    {where && (
                        <>
                            {' · '}
                            <a className="link" href={where} target="_blank" rel="noreferrer">
                                Read the license
                            </a>
                        </>
                    )}
                </dd>

                <dt>Attribution</dt>
                <dd>
                    {source.attribution_text ?? 'None recorded'}
                    {credit && (
                        <>
                            {' · '}
                            <a className="link" href={credit} target="_blank" rel="noreferrer">
                                Required credit
                            </a>
                        </>
                    )}
                </dd>

                <dt>Caching</dt>
                <dd>{cacheOf(source)}</dd>

                <dt>Display rules</dt>
                <dd>{source.display_rules}</dd>

                <dt>What leaves Veldrune</dt>
                <dd>{source.leaves_veldrune}</dd>

                <dt>Key</dt>
                <dd>{keyOf(source)}</dd>

                <dt>Approval</dt>
                <dd>{approvalOf(source)}</dd>

                <dt>Activity</dt>
                <dd>
                    {activityOf(source)}
                    {source.kind === 'offers' && <> · {householdsOf(source)}</>}
                </dd>
            </dl>

            {source.last_error && (
                <p className="admin-error__text" role="note">
                    Last error: {source.last_error}
                </p>
            )}
            {source.notes && <p className="admin-meta">{source.notes}</p>}
        </li>
    );
}
