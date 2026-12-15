import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Wordmark } from '../brand';
import { MessageIcon } from '../icons';
import { AnimatedOutlet } from '../motion';
import { Alert, Button } from '../ui';
import { cn } from '../../lib/cn';
import { getErrorMessage, signOut } from '../../lib/auth';
import { recordScreenView } from '../../lib/screenViews';
import { useIsPlatformAdmin } from '../../features/admin/platformAdmin';
import { useAuth } from '../../features/auth';
import { HouseholdSwitcher } from '../../features/households';
import { useUnreadTotal } from '../../features/messages';
import { forgetPushOnSignOut, NotificationBell, useOpenPageFromNotifications } from '../../features/notifications';
import { InvitationLink, PendingInvitationsCard } from '../../features/members';
import { HeaderMenu } from './HeaderMenu';
import { OfflineBar } from './OfflineBar';

export function AppShell() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [signingOut, setSigningOut] = useState(false);
    // Signing out can fail (a blocked request, a device that won't let go of its
    // push subscription). Say so: silently staying signed in looks like a dead button.
    const [signOutError, setSignOutError] = useState<string | null>(null);
    const unreadMessages = useUnreadTotal();
    // Only shows the link; /admin and every admin function check again on the server
    const isAdmin = useIsPlatformAdmin().data === true;
    useOpenPageFromNotifications();
    // Counts the screen's pattern for the admin Usage page; no id or person is sent
    const { pathname } = useLocation();
    useEffect(() => {
        recordScreenView(pathname);
    }, [pathname]);

    async function handleSignOut() {
        setSigningOut(true);
        setSignOutError(null);
        try {
            // This device stops getting the person's notifications
            await forgetPushOnSignOut();
            await signOut();
            navigate('/sign-in', { replace: true });
        } catch (err) {
            setSignOutError(`Could not sign out. ${getErrorMessage(err)}`);
        } finally {
            setSigningOut(false);
        }
    }

    return (
        <div className="app-shell">
            {/* First Tab stop: past the header and the section bar (WCAG 2.4.1) */}
            <a className="skip-link" href="#main">
                Skip to content
            </a>
            <header className="app-header">
                <Wordmark className="app-header__brand" />
                <div className="app-header__actions">
                    {/* On phones, the switcher, email and Sign out move into the menu */}
                    <div className="app-header__wide">
                        <HouseholdSwitcher />
                    </div>
                    <InvitationLink />
                    <NavLink
                        to="/messages"
                        className={({ isActive }) =>
                            cn(
                                'app-header__link',
                                'app-header__messages',
                                isActive && 'app-header__link--active',
                            )
                        }
                        aria-label={unreadMessages > 0 ? `Messages ${unreadMessages} unread` : 'Messages'}
                    >
                        <span className="app-header__icon">
                            <MessageIcon />
                        </span>
                        <span className="app-header__label">Messages</span>{' '}
                        {unreadMessages > 0 && (
                            <span className="unread-badge" aria-hidden="true">
                                {unreadMessages > 99 ? '99+' : unreadMessages}
                            </span>
                        )}
                    </NavLink>
                    <NotificationBell />
                    {/* On phones this is in the menu; without it here, tablet and desktop had no way in */}
                    <Link to="/account/reports" className="app-header__wide link">
                        Report a problem
                    </Link>
                    <Link to="/account/requests?tab=new" className="app-header__wide link">
                        Request a feature
                    </Link>
                    {isAdmin && (
                        <Link to="/admin" className="app-header__wide app-header__admin link">
                            Admin
                        </Link>
                    )}
                    <Link to="/account" className="app-header__email app-header__wide link" title="Your profile">
                        {user?.email}
                    </Link>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="app-header__wide"
                        onClick={handleSignOut}
                        loading={signingOut}
                    >
                        Sign out
                    </Button>
                    <HeaderMenu email={user?.email} isAdmin={isAdmin} signingOut={signingOut} onSignOut={handleSignOut} />
                </div>
            </header>
            <main id="main" tabIndex={-1} className="container">
                {signOutError && <Alert tone="error">{signOutError}</Alert>}
                <OfflineBar />
                <PendingInvitationsCard />
                <AnimatedOutlet />
            </main>
        </div>
    );
}
