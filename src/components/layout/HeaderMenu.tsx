import * as Popover from '@radix-ui/react-popover';
import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { HouseholdSwitcher } from '../../features/households';
import { MenuInvitations } from '../../features/members';
import { CloseIcon, MenuIcon } from '../icons';
import { Button } from '../ui';

interface HeaderMenuProps {
    email: string | undefined;
    /** The server says this account is a platform admin (is_platform_admin()). */
    isAdmin: boolean;
    signingOut: boolean;
    onSignOut: () => void;
}

/**
 * The phone header's menu: the household switcher, your email, your profile, Report a
 * problem, Admin (for platform admins only), and Sign out, which
 * don't fit across a phone screen. Hidden on wider screens, where they sit in the header.
 * Radix Popover handles focus, Escape, tapping outside, and announcing the panel.
 */
export function HeaderMenu({ email, isAdmin, signingOut, onSignOut }: HeaderMenuProps) {
    const [open, setOpen] = useState(false);

    // Following a link inside the menu closes it
    function closeOnLink(event: MouseEvent<HTMLDivElement>) {
        if ((event.target as HTMLElement).closest('a')) setOpen(false);
    }

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <div className="header-menu">
                <Popover.Trigger className="header-menu__button" aria-label={open ? 'Close menu' : 'Menu'}>
                    {open ? <CloseIcon /> : <MenuIcon />}
                </Popover.Trigger>
            </div>

            <Popover.Portal>
                <Popover.Content
                    className="header-menu__panel popover"
                    aria-label="Menu"
                    align="end"
                    sideOffset={8}
                    collisionPadding={12}
                    tabIndex={-1}
                    onClick={closeOnLink}
                    onOpenAutoFocus={(event) => {
                        // Focus the panel, not its first button, so Enter can't sign out by accident
                        event.preventDefault();
                        (event.currentTarget as HTMLElement).focus();
                    }}
                >
                    <p className="header-menu__label">Household</p>
                    <HouseholdSwitcher onNavigate={() => setOpen(false)} />
                    <MenuInvitations onDone={() => setOpen(false)} />
                    {email && <p className="header-menu__email muted">Signed in as {email}</p>}
                    <Link to="/account" className="link">
                        Your profile
                    </Link>
                    <Link to="/account/reports" className="link">
                        Report a problem
                    </Link>
                    {isAdmin && (
                        <Link to="/admin" className="link">
                            Admin
                        </Link>
                    )}
                    <Button variant="secondary" size="sm" loading={signingOut} onClick={onSignOut}>
                        Sign out
                    </Button>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}
