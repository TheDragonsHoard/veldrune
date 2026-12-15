import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Ledger, Page, Spinner } from '../../components/ui';
import { formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminActionForm } from './AdminActionForm';
import { AdminHiddenNote } from './AdminHiddenNote';
import { AdminHouseholdTools } from './AdminHouseholdTools';
import {
    adminArchiveHousehold,
    adminRemoveMember,
    adminRenameHousehold,
    adminSetMemberRole,
    fetchAdminHouseholdMembers,
    fetchAdminHouseholdRoles,
    fetchAdminHouseholds,
    type AdminHousehold,
} from './adminApi';
import { fetchAdminHouseholdSummary, type HouseholdSummaryRow } from './adminInsightsApi';
import { summaryCount } from './adminMath';

const SUMMARY_GROUPS: { grp: HouseholdSummaryRow['grp']; title: string }[] = [
    { grp: 'size', title: 'By size' },
    { grp: 'age', title: 'By age' },
    { grp: 'activity', title: 'Activity' },
    { grp: 'status', title: 'Archived' },
];

/**
 * Households (stage3b_admin_gaps): counts of households by group first, with any
 * group under 10 shown as "Fewer than 10". A named household is listed only for
 * a search, so support can act on one without the page listing everyone's.
 */
export function AdminHouseholdsPage() {
    const [params, setParams] = useSearchParams();
    const q = params.get('q') ?? '';
    const archived = params.get('archived') === '1';
    const searching = q.trim().length >= 2;

    const summary = useAsyncData(['admin-household-summary'], fetchAdminHouseholdSummary, undefined, {
        staleTime: 60_000,
    });
    const { data, loading, error, refresh } = useAsyncData(
        ['admin-households', q, archived],
        () => fetchAdminHouseholds(q, archived),
        undefined,
        { enabled: searching },
    );

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    return (
        <Page eyebrow="Admin" title="Households" purpose="Counts and people, never the contents." frame="wide">
            <section className="admin-section" aria-labelledby="admin-household-summary">
                <h2 className="admin-section__title" id="admin-household-summary">
                    At a glance
                </h2>
                <p className="muted">
                    Live households grouped by size, age and activity; archived ones are counted only on their own line. A
                    group of fewer than 10 households is not shown as a number.
                </p>
                {summary.error && <Alert tone="error">{summary.error}</Alert>}
                {summary.loading && !summary.data && <Spinner />}
                {summary.data && summary.data.length === 0 && <p className="empty-line">No households yet.</p>}
                {summary.data && summary.data.length > 0 && (
                    <div className="admin-summary">
                        {SUMMARY_GROUPS.map((group) => {
                            const rows = (summary.data ?? []).filter((row) => row.grp === group.grp);
                            if (rows.length === 0) return null;
                            return (
                                <Ledger
                                    key={group.grp}
                                    columns={[
                                        { key: 'group', label: group.title },
                                        { key: 'households', label: 'Households', numeric: true },
                                    ]}
                                    caption={`Households: ${group.title.toLowerCase()}`}
                                >
                                    {rows.map((row) => (
                                        <tr key={row.label}>
                                            <th scope="row">{row.label}</th>
                                            <td className="ledger__num">{summaryCount(row.households)}</td>
                                        </tr>
                                    ))}
                                </Ledger>
                            );
                        })}
                    </div>
                )}
            </section>

            <section className="admin-section" aria-labelledby="admin-household-find">
                <h2 className="admin-section__title" id="admin-household-find">
                    Find a household
                </h2>
                <div className="admin-filters">
                    <FormField
                        label="Search"
                        htmlFor="admin-household-search"
                        hint="A household's name, its id, or its Host's email. At least 2 characters."
                    >
                        <Input
                            id="admin-household-search"
                            type="search"
                            value={q}
                            placeholder="Name, id or Host's email"
                            onChange={(e) => setParam('q', e.target.value)}
                        />
                    </FormField>
                    <div className="admin-chips" role="group" aria-label="Archived">
                        <button type="button" className="admin-chip" aria-pressed={!archived} onClick={() => setParam('archived', '')}>
                            Live
                        </button>
                        <button type="button" className="admin-chip" aria-pressed={archived} onClick={() => setParam('archived', '1')}>
                            With archived
                        </button>
                    </div>
                </div>

                {!searching && <p className="empty-line">Search to open a household. The full list is never shown.</p>}
                {searching && error && <Alert tone="error">{error}</Alert>}
                {searching && loading && !data && <Spinner size="lg" />}
                {searching && data && data.length === 0 && !loading && <p className="muted">No households match.</p>}
                {searching && data && data.length >= 25 && (
                    <p className="admin-meta">Showing the first 25 matches. Type more of the name to narrow it.</p>
                )}

                {searching && (
                    <ul className="admin-list">
                        {(data ?? []).map((household) => (
                            <HouseholdCard key={household.id} household={household} onChanged={refresh} />
                        ))}
                    </ul>
                )}
            </section>

            <AdminHiddenNote />
        </Page>
    );
}

function HouseholdCard({ household, onChanged }: { household: AdminHousehold; onChanged: () => Promise<void> }) {
    const [open, setOpen] = useState(false);
    const [name, setName] = useState(household.name);

    const members = useAsyncData(
        ['admin-members', household.id],
        () => fetchAdminHouseholdMembers(household.id),
        undefined,
        { enabled: open },
    );
    const roles = useAsyncData(['admin-roles', household.id], () => fetchAdminHouseholdRoles(household.id), undefined, {
        enabled: open,
    });

    return (
        <li className="admin-card">
            <div className="admin-card__head">
                <div>
                    <h2 className="admin-card__title">{household.name}</h2>
                    <p className="admin-card__sub">
                        Host: {household.host_name ?? 'nobody'}{' '}
                        {household.host_email ? `· ${household.host_email}` : ''} · Created{' '}
                        {formatMonthDayYear(household.created_at)}
                    </p>
                </div>
                <div className="admin-badges">
                    {household.archived_at && <span className="admin-badge admin-badge--bad">Archived</span>}
                    <span className="admin-badge">{household.members} people</span>
                </div>
            </div>

            <div className="admin-actions">
                <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
                    {open ? 'Hide people' : 'People and roles'}
                </Button>

                <AdminActionForm
                    label="Rename"
                    confirmLabel="Rename"
                    description="Only the name changes."
                    extra={{ label: 'New name', value: name, onChange: setName }}
                    onRun={async (reason) => {
                        await adminRenameHousehold(household.id, name, reason);
                        await onChanged();
                    }}
                />

                <AdminActionForm
                    label={household.archived_at ? 'Unarchive' : 'Archive'}
                    confirmLabel={household.archived_at ? 'Unarchive' : 'Archive'}
                    danger={!household.archived_at}
                    description="Archiving hides the household from the switcher. Nothing is deleted."
                    onRun={async (reason) => {
                        await adminArchiveHousehold(household.id, !household.archived_at, reason);
                        await onChanged();
                    }}
                />
            </div>

            {open && (
                <div className="admin-members">
                    {members.loading && !members.data && <Spinner />}
                    {members.error && <Alert tone="error">{members.error}</Alert>}
                    <ul className="admin-list admin-list--tight">
                        {(members.data ?? []).map((member) => (
                            <MemberRow
                                key={member.membership_id}
                                member={member}
                                roles={roles.data ?? []}
                                onChanged={async () => {
                                    await members.refresh();
                                    await onChanged();
                                }}
                            />
                        ))}
                    </ul>

                    <AdminHouseholdTools household={household} />
                </div>
            )}
        </li>
    );
}

function MemberRow({
    member,
    roles,
    onChanged,
}: {
    member: { membership_id: string; display_name: string; email: string | null; role_id: string; role_name: string };
    roles: { id: string; name: string }[];
    onChanged: () => Promise<void>;
}) {
    const [roleId, setRoleId] = useState(member.role_id);

    return (
        <li className="admin-row admin-row--stack">
            <div>
                <span className="admin-row__main">{member.display_name}</span>
                <span className="admin-row__meta muted"> {member.email ?? 'no login'} · {member.role_name}</span>
            </div>
            <div className="admin-actions">
                <AdminActionForm
                    label="Change role"
                    confirmLabel="Change"
                    extra={{ label: 'New role', value: roleId, onChange: setRoleId }}
                    choices={roles.map((r) => ({ value: r.id, label: r.name }))}
                    description="Only the role changes; what they added stays theirs."
                    onRun={async (reason) => {
                        await adminSetMemberRole(member.membership_id, roleId, reason);
                        await onChanged();
                    }}
                />
                <AdminActionForm
                    label="Remove"
                    confirmLabel="Remove"
                    danger
                    description="Their membership ends yesterday; what they added stays."
                    onRun={async (reason) => {
                        await adminRemoveMember(member.membership_id, reason);
                        await onChanged();
                    }}
                />
            </div>
        </li>
    );
}
