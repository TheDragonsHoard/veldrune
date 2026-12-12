import type { MyInvitation } from './memberApi';

/**
 * What an invitation says, wherever it is shown: the household, then who asked
 * and for which role. On a phone the leading "Joining as" drops away (see
 * responsive.css), leaving "Member, invited by Ana", so each household still fits
 * on one line beside its buttons.
 */
export function InvitationWords({ invitation }: { invitation: MyInvitation }) {
    return (
        <>
            <p className="invite-summary__name">{invitation.household_name}</p>
            <p className="muted invite-summary__meta">
                <span className="invite-summary__lead">Joining as </span>
                {invitation.role_name}, invited by {invitation.invited_by_name}
            </p>
        </>
    );
}
