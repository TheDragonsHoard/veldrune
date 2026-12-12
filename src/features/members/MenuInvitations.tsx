import { useAsyncData } from '../../lib/useAsyncData';
import { InvitationActions } from './InvitationActions';
import { listMyInvitations, type MyInvitation } from './memberApi';

const INVITATIONS_KEY = ['my-invitations'];
const FRESH_MS = 60_000;
const NO_INVITATIONS: MyInvitation[] = [];

/**
 * A household's invitation, with Accept and Decline, inside the phone's menu
 * (Dec 12, 2026). The block above the page is behind the open panel, so the menu
 * carries the same two facts and the same actions rather than a link to them.
 */
export function MenuInvitations({ onDone }: { onDone?: () => void }) {
    const { data } = useAsyncData(INVITATIONS_KEY, listMyInvitations, undefined, {
        staleTime: FRESH_MS,
    });
    const invitations = data ?? NO_INVITATIONS;
    if (invitations.length === 0) return null;

    return (
        <div className="header-menu__invites">
            <p className="header-menu__label">
                {invitations.length === 1 ? 'Invitation' : 'Invitations'}
            </p>
            {invitations.map((invite) => (
                <div key={invite.invitation_id} className="header-menu__invite">
                    <p className="header-menu__invite-name">{invite.household_name}</p>
                    <p className="muted">
                        Joining as {invite.role_name}, invited by {invite.invited_by_name}
                    </p>
                    <InvitationActions invitation={invite} onDone={onDone} />
                </div>
            ))}
        </div>
    );
}
