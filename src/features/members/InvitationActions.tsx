import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { queryClient } from '../../lib/queryClient';
import { rememberHousehold } from '../households/lastHousehold';
import { respondToInvitation, type MyInvitation } from './memberApi';

/**
 * Accept and Decline for one invitation, shared by the card above the page and
 * the phone menu (Dec 12, 2026). Accepting clears the cached list, remembers the
 * household and opens it; declining clears it. The labels name the household, so
 * two invitations on one screen don't present two bare "Accept" buttons.
 */
export function InvitationActions({
    invitation,
    onDone,
}: {
    invitation: MyInvitation;
    onDone?: () => void;
}) {
    const navigate = useNavigate();
    const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function respond(accept: boolean) {
        setBusy(accept ? 'accept' : 'decline');
        setError(null);
        try {
            const householdId = await respondToInvitation(invitation.invitation_id, accept);
            await queryClient.invalidateQueries({ queryKey: ['my-invitations'] });
            onDone?.();
            if (accept && householdId) {
                rememberHousehold(householdId);
                navigate(`/h/${householdId}`);
            }
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    return (
        <>
            <div className="invitation-actions">
                <Button
                    variant="ghost"
                    size="sm"
                    loading={busy === 'decline'}
                    aria-label={`Decline the invitation to ${invitation.household_name}`}
                    onClick={() => respond(false)}
                >
                    Decline
                </Button>
                <Button
                    size="sm"
                    loading={busy === 'accept'}
                    aria-label={`Accept the invitation to ${invitation.household_name}`}
                    onClick={() => respond(true)}
                >
                    Accept
                </Button>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
        </>
    );
}
