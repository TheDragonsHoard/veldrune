import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPermissions } from './memberApi';
import type { PermissionKey } from './permissions';
import { fetchRoles, type Role } from './roleApi';

export function useAccess(householdId: string) {
    const [permissions, setPermissions] = useState<PermissionKey[]>([]);
    const [roles, setRoles] = useState<Role[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        if (!householdId) return;
        try {
            const [perms, list] = await Promise.all([
                fetchMyPermissions(householdId),
                fetchRoles(householdId),
            ]);
            setPermissions(perms);
            setRoles(list);
            setError(null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [householdId]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    const can = useCallback(
        (perm: PermissionKey) => permissions.includes(perm),
        [permissions],
    );

    return { permissions, roles, loading, error, refresh, can };
}

export type AccessState = ReturnType<typeof useAccess>;
