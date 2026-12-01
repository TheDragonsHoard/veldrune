import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Alert, Button, Card, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import {
    inviteMember,
    listHouseholdMembers,
    listPendingInvites,
    revokeInvitation,
    setMemberRole,
    type HouseholdMember,
    type PendingInvite,
} from './memberApi';
import type { AccessState } from './useAccess';

interface MembersPanelProps {
    householdId: string;
    access: AccessState;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

const NO_MEMBERS: HouseholdMember[] = [];
const NO_INVITES: PendingInvite[] = [];

function formatExpiry(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function MembersPanel({ householdId, access }: MembersPanelProps) {
    const canInvite = access.can('manage_members');

    const [email, setEmail] = useState('');
    /** The role picked in the invite form. Empty means the default below. */
    const [pickedRoleId, setRoleId] = useState('');
    const [inviting, setInviting] = useState(false);
    const [rowBusy, setRowBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);

    // Roles you can give: only those whose permissions you already hold
    const assignable = useMemo(
        () => access.roles.filter((r) => r.permissions.every((p) => access.permissions.includes(p))),
        [access.roles, access.permissions],
    );

    const roleName = (id: string) => access.roles.find((r) => r.id === id)?.name ?? 'Unknown role';

    // Member is preselected; any role you can give is the fallback
    const defaultRoleId = (assignable.find((r) => r.system_key === 'member') ?? assignable[0])?.id ?? '';
    const roleId = pickedRoleId || defaultRoleId;

    const loadMembers = useCallback(async () => {
        const [roster, invites] = await Promise.all([
            listHouseholdMembers(householdId),
            canInvite ? listPendingInvites(householdId) : Promise.resolve(NO_INVITES),
        ]);
        return { members: roster, pending: invites };
    }, [householdId, canInvite]);

    const { data, error: loadError, refresh: load } = useAsyncData(['members-panel', householdId, canInvite], loadMembers);
    const members = data?.members ?? NO_MEMBERS;
    const pending = data?.pending ?? NO_INVITES;

    async function handleInvite(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setInviting(true);
        setNotice(null);
        try {
            const sentTo = email.trim();
            await inviteMember(householdId, sentTo, roleId);
            setNotice({
                tone: 'success',
                text: `Invitation saved for ${sentTo}. They'll see it when they sign in with that email.`,
            });
            setEmail('');
            await load();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setInviting(false);
        }
    }

    async function handleRevoke(inviteId: string) {
        setRowBusy(inviteId);
        setNotice(null);
        try {
            await revokeInvitation(inviteId);
            await load();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setRowBusy(null);
        }
    }

    async function handleRoleChange(member: HouseholdMember, newRoleId: string) {
        setRowBusy(member.membership_id);
        setNotice(null);
        try {
            await setMemberRole(member.membership_id, newRoleId);
            setNotice({ tone: 'success', text: `Updated ${member.display_name}'s role.` });
            await load();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setRowBusy(null);
        }
    }

    return (
        <Card elevated>
            <Stack gap="md">
                <header className="page-heading">
                    <p className="eyebrow">Members</p>
                    <h3>People</h3>
                </header>

                {loadError && <Alert tone="error">{loadError}</Alert>}
                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                {canInvite && (
                    <form className="invite-form" onSubmit={handleInvite}>
                        <FormField label="Email" htmlFor="inviteEmail">
                            <Input
                                id="inviteEmail"
                                type="email"
                                autoComplete="off"
                                required
                                placeholder="name@example.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </FormField>
                        <FormField label="Role" htmlFor="inviteRole">
                            <select
                                id="inviteRole"
                                className="input"
                                value={roleId}
                                onChange={(e) => setRoleId(e.target.value)}
                            >
                                {assignable.map((role) => (
                                    <option key={role.id} value={role.id}>
                                        {role.name}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <Button type="submit" loading={inviting} disabled={!roleId}>
                            Send invite
                        </Button>
                    </form>
                )}

                {canInvite && pending.length > 0 && (
                    <Stack gap="sm">
                        <p className="eyebrow">Pending</p>
                        <ul className="list-reset member-list">
                            {pending.map((invite) => (
                                <li key={invite.id} className="member-item">
                                    <div className="member-item__body">
                                        <span className="member-item__name">{invite.email}</span>
                                        <span className="muted member-item__meta">
                      {roleName(invite.role_id)} · expires {formatExpiry(invite.expires_at)}
                    </span>
                                    </div>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        loading={rowBusy === invite.id}
                                        onClick={() => handleRevoke(invite.id)}
                                    >
                                        Revoke
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    </Stack>
                )}

                <Stack gap="sm">
                    <p className="eyebrow">Current</p>
                    <ul className="list-reset member-list">
                        {members.map((member) => {
                            const changeable =
                                canInvite && !member.is_self && assignable.some((r) => r.id === member.role_id);

                            return (
                                <li key={member.membership_id} className="member-item">
                                    <div className="member-item__body">
                    <span className="member-item__name">
                      {member.display_name}
                        {member.is_self && <span className="muted"> (you)</span>}
                    </span>
                                    </div>

                                    {changeable ? (
                                        <select
                                            className="input input--compact"
                                            aria-label={`Role for ${member.display_name}`}
                                            value={member.role_id}
                                            disabled={rowBusy === member.membership_id}
                                            onChange={(e) => handleRoleChange(member, e.target.value)}
                                        >
                                            {assignable.map((role) => (
                                                <option key={role.id} value={role.id}>
                                                    {role.name}
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <span className="muted">{member.role_name}</span>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </Stack>
            </Stack>
        </Card>
    );
}
