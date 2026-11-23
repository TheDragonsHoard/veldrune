import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, FormField, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import {
    createInvite,
    inviteUrl,
    isActiveAdmin,
    listActiveInvites,
    revokeInvite,
    ROLE_LABELS,
    type ActiveInvite,
    type InviteRole,
} from './inviteApi';

const ROLE_OPTIONS = Object.keys(ROLE_LABELS) as InviteRole[];

function formatExpiry(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

interface InvitePanelProps {
    householdId: string;
}

export function InvitePanel({ householdId }: InvitePanelProps) {
    const [isAdmin, setIsAdmin] = useState(false);
    const [checked, setChecked] = useState(false);
    const [invites, setInvites] = useState<ActiveInvite[]>([]);
    const [role, setRole] = useState<InviteRole>('adult');
    const [busy, setBusy] = useState(false);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const admin = await isActiveAdmin(householdId);
            setIsAdmin(admin);
            setInvites(admin ? await listActiveInvites(householdId) : []);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setChecked(true);
        }
    }, [householdId]);

    useEffect(() => {
        void load();
    }, [load]);

    if (!checked || !isAdmin) return null;

    async function handleCreate() {
        setBusy(true);
        setError(null);
        setMessage(null);
        try {
            await createInvite(householdId, role);
            setMessage('Invite created. Copy the link below and send it to them.');
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function handleCopy(invite: ActiveInvite) {
        try {
            await navigator.clipboard.writeText(inviteUrl(invite.token));
            setCopiedId(invite.id);
            window.setTimeout(() => {
                setCopiedId((current) => (current === invite.id ? null : current));
            }, 2000);
        } catch {
            setError('Could not copy automatically. Select the link and copy it another way.');
        }
    }

    async function handleRevoke(id: string) {
        setError(null);
        try {
            await revokeInvite(id);
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <Card elevated>
            <Stack gap="md">
                <header className="page-heading">
                    <p className="eyebrow">Members</p>
                    <h3>Invite someone</h3>
                    <p className="muted">Links work once and expire after seven days.</p>
                </header>

                {message && <Alert tone="success">{message}</Alert>}
                {error && <Alert tone="error">{error}</Alert>}

                <div className="invite-form">
                    <FormField label="Role" htmlFor="inviteRole">
                        <select
                            id="inviteRole"
                            className="input"
                            value={role}
                            onChange={(e) => setRole(e.target.value as InviteRole)}
                        >
                            {ROLE_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                    {ROLE_LABELS[option]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <Button loading={busy} onClick={handleCreate}>
                        Create link
                    </Button>
                </div>

                {invites.length > 0 && (
                    <ul className="invite-list list-reset">
                        {invites.map((invite) => (
                            <li key={invite.id} className="invite-item">
                <span>
                  {ROLE_LABELS[invite.role]} · expires {formatExpiry(invite.expires_at)}
                </span>
                                <span className="invite-item__actions">
                  <Button variant="secondary" size="sm" onClick={() => handleCopy(invite)}>
                    {copiedId === invite.id ? 'Copied' : 'Copy link'}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => handleRevoke(invite.id)}>
                    Revoke
                  </Button>
                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </Stack>
        </Card>
    );
}
