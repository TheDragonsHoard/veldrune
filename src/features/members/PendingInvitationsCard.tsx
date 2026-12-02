import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { queryClient } from '../../lib/queryClient';
import { useAsyncData } from '../../lib/useAsyncData';
import { rememberHousehold } from '../households/lastHousehold';
import {
    listMyInvitations,
    respondToInvitation,
    type MyInvitation,
} from './memberApi';

const INVITATIONS_KEY = ['my-invitations'];

/** How long a check counts as current. Page changes within this time don't check again. */
const FRESH_MS = 60_000;

const NO_INVITATIONS: MyInvitation[] = [];

export function PendingInvitationsCard() {
    const navigate = useNavigate();
    const location = useLocation();
    const [busyId, setBusyId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const { data, error: loadError, refresh: load } = useAsyncData(
        INVITATIONS_KEY,
        listMyInvitations,
        undefined,
        { staleTime: FRESH_MS },
    );
    const items = data ?? NO_INVITATIONS;
    const error = actionError ?? loadError;

    // A new invitation shows up when you move to another page, checked at most once a
    // minute (it used to be checked on every page change). Coming back to the tab also
    // checks, once the last check is a minute old.
    useEffect(() => {
        void queryClient
            .fetchQuery({ queryKey: INVITATIONS_KEY, queryFn: listMyInvitations, staleTime: FRESH_MS })
            .catch(() => undefined);
    }, [location.pathname]);

    async function respond(invite: MyInvitation, accept: boolean) {
        setBusyId(invite.invitation_id);
        setActionError(null);
        try {
            const householdId = await respondToInvitation(invite.invitation_id, accept);
            await load();
            if (accept && householdId) {
                rememberHousehold(householdId);
                navigate(`/h/${householdId}`);
            }
        } catch (err) {
            setActionError(getErrorMessage(err));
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
