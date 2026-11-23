import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wordmark } from '../brand';
import { AnimatedOutlet } from '../motion';
import { Button } from '../ui';
import { getErrorMessage, signOut } from '../../lib/auth';
import { useAuth } from '../../features/auth/useAuth';
import { HouseholdSwitcher } from '../../features/households/HouseholdSwitcher';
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
