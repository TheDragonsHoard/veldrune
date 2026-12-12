import type { MyInvitation } from './memberApi';

/**
 * What an invitation says, wherever it is shown: the household, then who asked
 * and for which role. On a phone the leading "Joining as" and the inviter drop
 * out of sight so the household, the role and the two buttons share one line: the
 * inviter is in the title (a long press or a hovering pointer shows it), stays in
 * the sentence for screen readers, and is always spelled out in the header panel,
 * the phone menu and Profile > Household (Dec 12, 2026).
 */
export function InvitationWords({ invitation }: { invitation: MyInvitation }) {
    return (
        <>
            <p className="invite-summary__name">{invitation.household_name}</p>
            <p
                className="muted invite-summary__meta"
                title={`Joining as ${invitation.role_name}, invited by ${invitation.invited_by_name}`}
            >
                <span className="invite-summary__lead">Joining as </span>
                {invitation.role_name}
                <span className="invite-summary__by">
                    , invited by {invitation.invited_by_name}
                </span>
            </p>
        </>
    );
}
