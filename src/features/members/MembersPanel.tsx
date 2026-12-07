import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Row, RowList } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMonthDay } from '../../lib/dates';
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
    // The invitation's own local day, through the one formatter (M1)
    return formatMonthDay(new Date(iso));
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
        <section className="section" aria-labelledby="manage-people">
            <header className="section-head">
                <h2 id="manage-people" className="section-head__title">People</h2>
                <span className="section-head__figure">
                    {members.length === 1 ? '1 person' : `${members.length} people`}
                </span>
            </header>

            {loadError && <Alert tone="error">{loadError}</Alert>}
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {canInvite && (
                <form className="invite-form section__form" onSubmit={handleInvite}>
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

            <RowList label="People in this household">
                {members.map((member) => {
                    const changeable =
                        canInvite && !member.is_self && assignable.some((r) => r.id === member.role_id);

                    return (
                        <Row
                            key={member.membership_id}
                            title={member.display_name}
                            meta={member.is_self ? `You · ${member.role_name}` : member.role_name}
                            actions={
                                changeable ? (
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
                                ) : undefined
                            }
                        />
                    );
                })}
            </RowList>

            {canInvite && pending.length > 0 && (
                <>
                    <header className="section-head section-head--sub">
                        <h3 className="section-head__title">Invited, waiting to join</h3>
                        <span className="section-head__figure">
                            {pending.length === 1 ? '1 pending' : `${pending.length} pending`}
                        </span>
                    </header>
                    <RowList label="Pending invitations">
                        {pending.map((invite) => (
                            <Row
                                key={invite.id}
                                title={invite.email}
                                meta={`${roleName(invite.role_id)} · expires ${formatExpiry(invite.expires_at)}`}
                                actions={
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        loading={rowBusy === invite.id}
                                        onClick={() => handleRevoke(invite.id)}
                                    >
                                        Revoke
                                    </Button>
                                }
                            />
                        ))}
                    </RowList>
                </>
            )}
        </section>
    );
}
