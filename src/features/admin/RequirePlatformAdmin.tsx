import type { ReactNode } from 'react';
import { Alert, Spinner } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchIsPlatformAdmin } from './adminApi';

/**
 * The gate on every /admin route (admin_dashboard_phase9, Dec 7, 2026).
 *
 * The check is the database's: is_platform_admin() asks platform_admins, and it
 * is re-checked by every function the pages call, so hiding the door is not the
 * security. A signed-in person who isn't an admin is told plainly that this
 * isn't for them, with no hint of what is behind it.
 */
export function RequirePlatformAdmin({ children }: { children: ReactNode }) {
    const { data, loading, error } = useAsyncData(['is-platform-admin'], fetchIsPlatformAdmin, undefined, {
        staleTime: 5 * 60_000,
    });

    if (loading) {
        return (
            <div className="full-page-center">
                <Spinner size="lg" />
            </div>
        );
    }

    if (error) return <Alert tone="error">{error}</Alert>;

    if (!data) {
        return (
            <div className="container admin-denied">
                <Alert tone="error">This area is for platform administrators only.</Alert>
                <p className="muted">
                    If you think you should have access, ask the owner of Veldrune to add your account.
                </p>
            </div>
        );
    }

    return <>{children}</>;
}
