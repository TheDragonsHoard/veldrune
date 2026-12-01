import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { rememberHousehold } from '../households/lastHousehold';
import {
    listMyInvitations,
    respondToInvitation,
    type MyInvitation,
} from './memberApi';

export function PendingInvitationsCard() {
    const navigate = useNavigate();
    const location = useLocation();
    const [items, setItems] = useState<MyInvitation[]>([]);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            setItems(await listMyInvitations());
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }, []);

    // Check again on each page change, so a new invitation appears without a reload.
    // A check that finishes after the next page change is ignored.
    useEffect(() => {
        let active = true;
        listMyInvitations().then(
            (list) => {
                if (active) setItems(list);
            },
            (err: unknown) => {
                if (active) setError(getErrorMessage(err));
            },
        );
        return () => {
            active = false;
        };
    }, [location.pathname]);

    async function respond(invite: MyInvitation, accept: boolean) {
        setBusyId(invite.invitation_id);
        setError(null);
        try {
            const householdId = await respondToInvitation(invite.invitation_id, accept);
            await load();
            if (accept && householdId) {
                rememberHousehold(householdId);
                navigate(`/h/${householdId}`);
            }
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusyId(null);
        }
    }

    if (items.length === 0 && !error) return null;

    return (
        <Card elevated className="invitations-card">
            <Stack gap="md">
                <header className="page-heading">
                    <p className="eyebrow">Invitations</p>
                    <h3>You've been invited</h3>
                </header>

                {error && <Alert tone="error">{error}</Alert>}

                <ul className="list-reset invitation-list">
                    {items.map((invite) => (
                        <li key={invite.invitation_id} className="invitation-item">
                            <div className="invitation-item__body">
                                <span className="invitation-item__name">{invite.household_name}</span>
                                <span className="muted">
                  Joining as {invite.role_name}, invited by {invite.invited_by_name}
                </span>
                            </div>
                            <div className="invitation-item__actions">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    loading={busyId === invite.invitation_id}
                                    onClick={() => respond(invite, false)}
                                >
                                    Decline
                                </Button>
                                <Button
                                    size="sm"
                                    loading={busyId === invite.invitation_id}
                                    onClick={() => respond(invite, true)}
                                >
                                    Accept
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
            </Stack>
        </Card>
    );
}
