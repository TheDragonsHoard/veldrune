import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPermissions } from './memberApi';
import type { PermissionKey } from './permissions';
import { fetchRoles, type Role } from './roleApi';

const NO_PERMISSIONS: PermissionKey[] = [];
const NO_ROLES: Role[] = [];

export function useAccess(householdId: string) {
    const load = useCallback(async () => {
        if (!householdId) return { permissions: NO_PERMISSIONS, roles: NO_ROLES };
        const [permissions, roles] = await Promise.all([
            fetchMyPermissions(householdId),
            fetchRoles(householdId),
        ]);
        return { permissions, roles };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['access', householdId], load, undefined, { staleTime: 5 * 60_000 });
    const permissions = data?.permissions ?? NO_PERMISSIONS;

    const can = useCallback(
        (perm: PermissionKey) => permissions.includes(perm),
        [permissions],
    );

    return { permissions, roles: data?.roles ?? NO_ROLES, loading, error, refresh, can };
}

export type AccessState = ReturnType<typeof useAccess>;
