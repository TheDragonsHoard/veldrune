import type { MyInvitation } from './memberApi';

interface InvitationWordsProps {
    invitation: MyInvitation;
    /**
     * Give the inviter a quiet line of their own under the household, for Profile >
     * Household, where there is room and the section is read rather than scanned
     * (Dec 12, 2026).
     */
    inviterLine?: boolean;
}

/**
 * What an invitation says, wherever it is shown: the household, then who asked
 * and for which role. On a phone the leading "Joining as" and the inviter drop
 * out of sight so the household, the role and the two buttons share one line: the
 * inviter is in the title (a long press or a hovering pointer shows it), stays in
 * the sentence for screen readers, and is always spelled out in the header panel,
 * the phone menu and Profile > Household (Dec 12, 2026).
 */
export function InvitationWords({ invitation, inviterLine = false }: InvitationWordsProps) {
    const inviter = `invited by ${invitation.invited_by_name}`;
    return (
        <>
            <p className="invite-summary__name">{invitation.household_name}</p>
            <p
                className="muted invite-summary__meta"
                title={inviterLine ? undefined : `Joining as ${invitation.role_name}, ${inviter}`}
            >
                <span className="invite-summary__lead">Joining as </span>
                {invitation.role_name}
                {!inviterLine && <span className="invite-summary__by">, {inviter}</span>}
            </p>
            {inviterLine && (
                <p className="muted invite-summary__inviter">Invited by {invitation.invited_by_name}</p>
            )}
        </>
    );
}
