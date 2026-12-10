import { useState } from 'react';
import { Alert, Button, FormField, Input, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminActionForm } from './AdminActionForm';
import {
    adminCancelInvitation,
    adminGoogleDisconnect,
    adminResetSchedules,
    callAdminAction,
    fetchAdminHouseholdRoles,
    fetchAdminInvitations,
    fetchAdminRolePermissions,
    fetchAdminSchedulePreview,
    setAdminRolePermissions,
    type AdminHousehold,
    type AdminSchedulePreview,
} from './adminApi';

const PERMISSIONS = [
    { key: 'manage_household', label: 'Household settings' },
    { key: 'manage_members', label: 'Members' },
    { key: 'manage_roles', label: 'Roles' },
    { key: 'manage_calendar', label: 'Calendar' },
    { key: 'manage_content', label: 'Content (recipes, chores, pets)' },
];

/**
 * The household-level support actions (admin_accounts_phase14): invitations,
 * roles (with a before/after preview), Google, and a previewed schedule reset.
 */
export function AdminHouseholdTools({ household }: { household: AdminHousehold }) {
    return (
        <div className="admin-members">
            <Invitations householdId={household.id} />
            <RolePermissions householdId={household.id} />
            <HouseholdSupport householdId={household.id} />
        </div>
    );
}

function Invitations({ householdId }: { householdId: string }) {
    const invitations = useAsyncData(
        ['admin-invitations', householdId],
        () => fetchAdminInvitations(householdId),
        undefined,
        { staleTime: 0 },
    );

    return (
        <section className="admin-subsection">
            <h3 className="admin-subsection__title">Pending invitations</h3>
            {invitations.error && <Alert tone="error">{invitations.error}</Alert>}
            {invitations.loading && !invitations.data && <Spinner />}
            {(invitations.data ?? []).length === 0 && !invitations.loading && (
                <p className="muted">No invitations are waiting.</p>
            )}
            <ul className="admin-list admin-list--tight">
                {(invitations.data ?? []).map((invitation) => (
                    <li key={invitation.id} className="admin-row admin-row--stack">
                        <span className="admin-row__main">
                            {invitation.email} · {invitation.role_name}
                        </span>
                        <span className="admin-row__meta muted">
                            Invited by {invitation.invited_by_name ?? 'someone'} · expires{' '}
                            {formatMonthDayYear(invitation.expires_at)}
                        </span>
                        <span className="admin-actions">
                            <AdminActionForm
                                label="Resend"
                                confirmLabel="Send"
                                description={`Sends the invitation email again to ${invitation.email}.`}
                                onRun={async (reason) => {
                                    await callAdminAction({ action: 'resend_invite', email: invitation.email, reason });
                                }}
                            />
                            <AdminActionForm
                                label="Cancel"
                                confirmLabel="Cancel invitation"
                                danger
                                description="The invitation stops working. They can be invited again later."
                                onRun={async (reason) => {
                                    await adminCancelInvitation(invitation.id, reason);
                                    await invitations.refresh();
                                }}
                            />
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
}

function RolePermissions({ householdId }: { householdId: string }) {
    const roles = useAsyncData(['admin-roles', householdId], () => fetchAdminHouseholdRoles(householdId));
    const [roleId, setRoleId] = useState('');
    const chosen = roleId || roles.data?.[0]?.id || '';

    const permissions = useAsyncData(
        ['admin-role-perms', chosen],
        () => fetchAdminRolePermissions(chosen),
        undefined,
        { enabled: Boolean(chosen), staleTime: 0 },
    );

    return (
        <section className="admin-subsection">
            <h3 className="admin-subsection__title">Role permissions</h3>
            <p className="muted">Changes apply at once to everyone with the role. Preview first; the reason is logged.</p>
            {roles.error && <Alert tone="error">{roles.error}</Alert>}
            {roles.loading && !roles.data && <Spinner />}
            {roles.data && roles.data.length > 0 && (
                <FormField label="Role" htmlFor={`role-${householdId}`}>
                    <select
                        id={`role-${householdId}`}
                        className="input"
                        value={chosen}
                        onChange={(e) => setRoleId(e.target.value)}
                    >
                        {roles.data.map((role) => (
                            <option key={role.id} value={role.id}>
                                {role.name}
                            </option>
                        ))}
                    </select>
                </FormField>
            )}
            {permissions.error && <Alert tone="error">{permissions.error}</Alert>}
            {permissions.loading && !permissions.data && <Spinner />}
            {chosen && permissions.data && (
                <RoleEditor
                    key={`${chosen}:${[...permissions.data].sort().join(',')}`}
                    roleId={chosen}
                    initial={permissions.data}
                    onSaved={permissions.refresh}
                />
            )}
        </section>
    );
}

function RoleEditor({
    roleId,
    initial,
    onSaved,
}: {
    roleId: string;
    initial: string[];
    onSaved: () => Promise<void>;
}) {
    const [selected, setSelected] = useState<string[]>(initial);
    const [preview, setPreview] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState<string | null>(null);

    const added = selected.filter((key) => !initial.includes(key));
    const removed = initial.filter((key) => !selected.includes(key));
    const changed = added.length + removed.length > 0;
    const ready = changed && reason.trim().length >= 10;

    function toggle(key: string) {
        setSelected((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]));
        setPreview(false);
        setSaved(null);
    }

    async function save() {
        if (!ready) return;
        setBusy(true);
        setError(null);
        try {
            await setAdminRolePermissions(roleId, selected, reason);
            await onSaved();
            setSaved('Saved.');
            setReason('');
            setPreview(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="admin-action">
            <fieldset className="admin-action__field">
                <legend className="admin-action__label">Permissions now and after</legend>
                {PERMISSIONS.map((permission) => (
                    <label key={permission.key} className="share-option">
                        <input
                            type="checkbox"
                            checked={selected.includes(permission.key)}
                            onChange={() => toggle(permission.key)}
                        />
                        <span>{permission.label}</span>
                    </label>
                ))}
            </fieldset>

            {changed && (
                <p className="admin-action__note">
                    Before: {initial.length} · After: {selected.length}
                    {added.length > 0 ? ` · Adding ${added.join(', ')}` : ''}
                    {removed.length > 0 ? ` · Removing ${removed.join(', ')}` : ''}
                </p>
            )}

            <label className="admin-action__field">
                <span className="admin-action__label">Reason (kept in the audit log)</span>
                <Input value={reason} placeholder="At least 10 characters" onChange={(e) => setReason(e.target.value)} />
            </label>

            {error && <p className="admin-action__error">{error}</p>}
            {saved && <p className="admin-action__done">{saved}</p>}

            <div className="admin-action__buttons">
                {preview ? (
                    <>
                        <Button size="sm" loading={busy} disabled={!ready} onClick={() => void save()}>
                            Save permission change
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setPreview(false)}>
                            Back
                        </Button>
                    </>
                ) : (
                    <Button size="sm" variant="secondary" disabled={!ready} onClick={() => setPreview(true)}>
                        Preview and save…
                    </Button>
                )}
            </div>
        </div>
    );
}

function HouseholdSupport({ householdId }: { householdId: string }) {
    const preview = useAsyncData(
        ['admin-schedule', householdId],
        () => fetchAdminSchedulePreview(householdId),
        undefined,
        { staleTime: 0 },
    );

    return (
        <>
            <section className="admin-subsection">
                <h3 className="admin-subsection__title">Google Calendar</h3>
                <p className="muted">
                    Disconnect the household's calendars and tell its Hosts the reconnect steps. Nothing else changes.
                </p>
                <AdminActionForm
                    label="Disconnect Google"
                    confirmLabel="Disconnect"
                    danger
                    description="Removes the stored Google connections for this household's people and clears the event links. Hosts are told how to reconnect."
                    onRun={async (reason) => {
                        await adminGoogleDisconnect(householdId, reason);
                    }}
                />
            </section>

            <ScheduleReset householdId={householdId} preview={preview.data} loading={preview.loading} onReset={preview.refresh} />
        </>
    );
}

function ScheduleReset({
    householdId,
    preview,
    loading,
    onReset,
}: {
    householdId: string;
    preview: AdminSchedulePreview | null;
    loading: boolean;
    onReset: () => Promise<void>;
}) {
    const [shopping, setShopping] = useState(false);
    const [chores, setChores] = useState(false);
    const [pets, setPets] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<AdminSchedulePreview | null>(null);

    const any = shopping || chores || pets;
    const ready = any && reason.trim().length >= 10;

    async function reset() {
        if (!ready) return;
        setBusy(true);
        setError(null);
        try {
            const answer = await adminResetSchedules(householdId, { shopping, chores, pets }, reason);
            setResult(answer);
            setConfirming(false);
            setReason('');
            setShopping(false);
            setChores(false);
            setPets(false);
            await onReset();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="admin-subsection">
            <h3 className="admin-subsection__title">Reset schedules</h3>
            <p className="muted">
                For a household whose lists or schedules are stuck. The preview shows exactly how many rows each choice
                removes, and the choice is logged with its reason.
            </p>

            {loading && !preview && <Spinner />}
            {preview && (
                <div className="admin-action">
                    <label className="share-option">
                        <input type="checkbox" checked={shopping} onChange={(e) => setShopping(e.target.checked)} />
                        <span>Shopping: clear {preview.shopping_checked} checked items</span>
                    </label>
                    <label className="share-option">
                        <input type="checkbox" checked={chores} onChange={(e) => setChores(e.target.checked)} />
                        <span>
                            Chores: {preview.chores_scheduled} scheduled and {preview.chores_pushed} pushed chores
                        </span>
                    </label>
                    <label className="share-option">
                        <input type="checkbox" checked={pets} onChange={(e) => setPets(e.target.checked)} />
                        <span>Pet care: {preview.pet_care_today} entries logged today</span>
                    </label>

                    {result && (
                        <Alert tone="success">
                            Removed {result.shopping_checked} checked items, {result.chores_scheduled} scheduled and{' '}
                            {result.chores_pushed} pushed chores, and {result.pet_care_today} pet care entries.
                        </Alert>
                    )}
                    {error && <Alert tone="error">{error}</Alert>}

                    <label className="admin-action__field">
                        <span className="admin-action__label">Reason (kept in the audit log)</span>
                        <Input value={reason} placeholder="At least 10 characters" onChange={(e) => setReason(e.target.value)} />
                    </label>

                    {confirming ? (
                        <div className="admin-action__note">
                            <p>Clear the chosen schedules now? This cannot be undone.</p>
                            <div className="admin-action__buttons">
                                <Button size="sm" variant="danger" loading={busy} disabled={!ready} onClick={() => void reset()}>
                                    Reset selected
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                                    Cancel
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <Button size="sm" variant="secondary" disabled={!ready} onClick={() => setConfirming(true)}>
                            Preview reset…
                        </Button>
                    )}
                </div>
            )}
        </section>
    );
}
