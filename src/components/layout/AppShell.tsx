import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Wordmark } from '../brand';
import { AnimatedOutlet } from '../motion';
import { Button } from '../ui';
import { cn } from '../../lib/cn';
import { getErrorMessage, signOut } from '../../lib/auth';
import { useAuth } from '../../features/auth';
import { HouseholdSwitcher } from '../../features/households';
import { NotificationBell } from '../../features/notifications';
import { PendingInvitationsCard } from '../../features/members';

export function AppShell() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [signingOut, setSigningOut] = useState(false);

    async function handleSignOut() {
        setSigningOut(true);
        try {
            await signOut();
            navigate('/sign-in', { replace: true });
        } catch (err) {
            console.error(getErrorMessage(err));
        } finally {
            setSigningOut(false);
        }
    }

    return (
        <div className="app-shell">
            <header className="app-header">
                <Wordmark />
                <div className="app-header__actions">
                    <HouseholdSwitcher />
                    <NavLink
                        to="/messages"
                        className={({ isActive }) =>
                            cn('app-header__link', isActive && 'app-header__link--active')
                        }
                    >
                        Messages
                    </NavLink>
                    <NotificationBell />
                    <span className="app-header__email muted">{user?.email}</span>
                    <Button variant="ghost" size="sm" onClick={handleSignOut} loading={signingOut}>
                        Sign out
                    </Button>
                </div>
            </header>
            <main className="container">
                <PendingInvitationsCard />
                <AnimatedOutlet />
            </main>
        </div>
    );
}
