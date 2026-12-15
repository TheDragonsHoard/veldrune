import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Page, Spinner } from '../../components/ui';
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

/** Households: who runs them, who is in them, and what they hold. */
export function AdminHouseholdsPage() {
    const [params, setParams] = useSearchParams();
    const q = params.get('q') ?? '';
    const archived = params.get('archived') === '1';

    const { data, loading, error, refresh } = useAsyncData(
        ['admin-households', q, archived],
        () => fetchAdminHouseholds(q, archived),
    );

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    return (
        <Page eyebrow="Admin" title="Households" purpose="Counts and people, never the contents." frame="wide">
            <div className="admin-filters">
                <FormField label="Search" htmlFor="admin-household-search">
                    <Input
                        id="admin-household-search"
                        type="search"
                        value={q}
                        placeholder="Household name"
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

            {error && <Alert tone="error">{error}</Alert>}
            {loading && !data && <Spinner size="lg" />}
            {data && data.length === 0 && !loading && <p className="muted">No households match.</p>}
            {data && data.length >= 100 && (
                <p className="admin-meta">Showing the newest 100 matching households. Use search or the archived filter to narrow the list.</p>
            )}

            <ul className="admin-list">
                {(data ?? []).map((household) => (
                    <HouseholdCard key={household.id} household={household} onChanged={refresh} />
                ))}
            </ul>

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

            <p className="admin-meta">
                {household.shopping} shopping items · {household.recipes} recipes · {household.chores} chores ·{' '}
                {household.pets} pets
            </p>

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
