import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Spinner } from '../../components/ui';
import { isEmailVerified } from './emailVerified';
import { VerifyEmailPage } from './VerifyEmailPage';
import { useAuth } from './useAuth';

export function RequireAuth() {
    const { user, loading } = useAuth();
    const location = useLocation();

    if (loading) {
        return (
            <div className="full-page-center">
                <Spinner size="lg" />
            </div>
        );
    }

    if (!user) {
        // Keep the query string too, so links like /save-recipe?url=… survive signing in
        return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
    }

    // Someone who signed up with an email and password sees nothing of a household
    // until they have opened the link that proves the address is theirs (Dec 7, 2026)
    if (!isEmailVerified(user)) {
        return <VerifyEmailPage email={user.email ?? 'your email address'} />;
    }

    return <Outlet />;
}
