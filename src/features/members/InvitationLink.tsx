import * as Popover from '@radix-ui/react-popover';
import { useEffect, useRef, useState } from 'react';
import { MailIcon } from '../../components/icons';
import { useAsyncData } from '../../lib/useAsyncData';
import { InvitationActions } from './InvitationActions';
import { listMyInvitations, type MyInvitation } from './memberApi';

const INVITATIONS_KEY = ['my-invitations'];
const FRESH_MS = 60_000;
const NO_INVITATIONS: MyInvitation[] = [];

/** How long the pointer must rest on the envelope before its detail opens. */
const HOVER_OPEN_MS = 180;
/** A moment of grace, so crossing the gap into the panel doesn't close it. */
const HOVER_CLOSE_MS = 220;

/**
 * The header's count of households waiting to be joined (Dec 12, 2026). It sits
 * beside Messages and the bell so an invitation is visible without opening the
 * phone menu, where the household's name is. Hovering names the household, its
 * role and who invited you, and so does tapping; either opens the same panel,
 * with a link to the invitation itself, which is above the page on every screen.
 * A pointer that can't hover (a finger) taps; one that can opens on rest, and the
 * panel closes when the pointer leaves it.
 */
export function InvitationLink() {
    const { data } = useAsyncData(INVITATIONS_KEY, listMyInvitations, undefined, {
        staleTime: FRESH_MS,
    });
    const [open, setOpen] = useState(false);
    const hoverable = useRef(false);
    const openedByHover = useRef(false);
    const openTimer = useRef<number | null>(null);
    const closeTimer = useRef<number | null>(null);

    useEffect(() => {
        hoverable.current = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        return () => {
            if (openTimer.current !== null) window.clearTimeout(openTimer.current);
            if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
        };
    }, []);

    const invitations = data ?? NO_INVITATIONS;
    if (invitations.length === 0) return null;

    const count = invitations.length;

    function cancelOpen() {
        if (openTimer.current !== null) {
            window.clearTimeout(openTimer.current);
            openTimer.current = null;
        }
    }
    function cancelClose() {
        if (closeTimer.current !== null) {
            window.clearTimeout(closeTimer.current);
            closeTimer.current = null;
        }
    }
    function closeSoon() {
        cancelClose();
        closeTimer.current = window.setTimeout(() => {
            closeTimer.current = null;
            openedByHover.current = false;
            setOpen(false);
        }, HOVER_CLOSE_MS);
    }
    function changeOpen(next: boolean) {
        cancelOpen();
        cancelClose();
        if (!next) openedByHover.current = false;
        setOpen(next);
    }

    return (
        <Popover.Root open={open} onOpenChange={changeOpen}>
            <Popover.Trigger asChild>
                <button
                    type="button"
                    className="app-header__link app-header__invite"
                    aria-label={`Invitation: ${count} waiting`}
                    onPointerEnter={() => {
                        if (!hoverable.current || open) return;
                        cancelOpen();
                        openTimer.current = window.setTimeout(() => {
                            openTimer.current = null;
                            openedByHover.current = true;
                            setOpen(true);
                        }, HOVER_OPEN_MS);
                    }}
                    onPointerLeave={() => {
                        if (!hoverable.current) return;
                        if (openTimer.current !== null) {
                            cancelOpen();
                            return;
                        }
                        if (openedByHover.current) closeSoon();
                    }}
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
                    onPointerEnter={cancelClose}
                    onPointerLeave={() => {
                        if (hoverable.current && openedByHover.current) closeSoon();
                    }}
                    onOpenAutoFocus={(event) => {
                        // Opened by a resting pointer: don't take focus from the page
                        if (openedByHover.current) event.preventDefault();
                    }}
                >
                    <p className="header-menu__label">
                        {count === 1 ? 'Invitation' : `${count} invitations`}
                    </p>
                    {invitations.map((invite) => (
                        <div key={invite.invitation_id} className="invite-summary">
                            <p className="invite-summary__name">{invite.household_name}</p>
                            <p className="muted">
                                Joining as {invite.role_name}, invited by {invite.invited_by_name}
                            </p>
                            <InvitationActions
                                invitation={invite}
                                onDone={() => changeOpen(false)}
                            />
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
