import * as Popover from '@radix-ui/react-popover';
import { MailIcon } from '../../components/icons';
import { useAsyncData } from '../../lib/useAsyncData';
import { listMyInvitations, type MyInvitation } from './memberApi';

const INVITATIONS_KEY = ['my-invitations'];
const FRESH_MS = 60_000;
const NO_INVITATIONS: MyInvitation[] = [];

/**
 * The header's count of households waiting to be joined (Dec 12, 2026). It sits
 * beside Messages and the bell so an invitation is visible without opening the
 * phone menu, where the household's name is. Hovering names the household, its
 * role and who invited you (the title); tapping opens the same three facts with
 * a link to the invitation itself, which is above the page on every screen.
 */
export function InvitationLink() {
    const { data } = useAsyncData(INVITATIONS_KEY, listMyInvitations, undefined, {
        staleTime: FRESH_MS,
    });
    const invitations = data ?? NO_INVITATIONS;
    if (invitations.length === 0) return null;

    const count = invitations.length;
    const detail = invitations
        .map((invite) => `${invite.household_name} — joining as ${invite.role_name}, invited by ${invite.invited_by_name}`)
        .join('\n');

    return (
        <Popover.Root>
            <Popover.Trigger asChild>
                <button
                    type="button"
                    className="app-header__link app-header__invite"
                    aria-label={
                        count === 1
                            ? 'You have an invitation waiting'
                            : `You have ${count} invitations waiting`
                    }
                    title={detail}
                >
                    <span className="app-header__icon">
                        <MailIcon />
                    </span>
                    <span className="app-header__label">Invitation</span>{' '}
                    <span className="unread-badge" aria-hidden="true">
                        {count > 99 ? '99+' : count}
                    </span>
                </button>
            </Popover.Trigger>

            <Popover.Portal>
                <Popover.Content
                    className="popover invite-detail"
                    aria-label={count === 1 ? 'Your invitation' : 'Your invitations'}
                    align="end"
                    sideOffset={8}
                    collisionPadding={12}
                >
                    <p className="header-menu__label">
                        {count === 1 ? 'Invitation' : `${count} invitations`}
                    </p>
                    {invitations.map((invite) => (
                        <div key={invite.invitation_id} className="invite-detail__row">
                            <p className="invite-detail__name">{invite.household_name}</p>
                            <p className="muted">
                                Joining as {invite.role_name}, invited by {invite.invited_by_name}
                            </p>
                        </div>
                    ))}
                    <Popover.Close asChild>
                        <a href="#pending-invitations" className="link">
                            Open the invitation
                        </a>
                    </Popover.Close>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}
