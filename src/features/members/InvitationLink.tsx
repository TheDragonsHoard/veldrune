import { MailIcon } from '../../components/icons';
import { useAsyncData } from '../../lib/useAsyncData';
import { listMyInvitations, type MyInvitation } from './memberApi';

const INVITATIONS_KEY = ['my-invitations'];
const FRESH_MS = 60_000;
const NO_INVITATIONS: MyInvitation[] = [];

/**
 * The header's count of households waiting to be joined (Dec 12, 2026). It sits
 * beside Messages and the bell so an invitation is visible without opening the
 * phone menu, where the household's name is; tapping it jumps to the invitation
 * itself, which is above the page on every screen.
 */
export function InvitationLink() {
    const { data } = useAsyncData(INVITATIONS_KEY, listMyInvitations, undefined, {
        staleTime: FRESH_MS,
    });
    const count = (data ?? NO_INVITATIONS).length;
    if (count === 0) return null;

    return (
        <a
            href="#pending-invitations"
            className="app-header__link app-header__invite"
            aria-label={
                count === 1
                    ? 'You have an invitation waiting'
                    : `You have ${count} invitations waiting`
            }
        >
            <span className="app-header__icon">
                <MailIcon />
            </span>
            <span className="app-header__label">Invitation</span>{' '}
            <span className="unread-badge" aria-hidden="true">
                {count > 99 ? '99+' : count}
            </span>
        </a>
    );
}
