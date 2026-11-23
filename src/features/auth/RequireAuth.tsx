import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Spinner } from '../../components/ui';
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
        return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
    }

    return <Outlet />;
}
