import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPermissions } from '../members/memberApi';
import type { PermissionKey } from '../members/permissions';
import { fetchEvents, fetchMyPersonId, type CalendarEvent } from './calendarApi';

export function useEvents(householdId: string) {
    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [myPersonId, setMyPersonId] = useState<string | null>(null);
    const [permissions, setPermissions] = useState<PermissionKey[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        setError(null);
        try {
            const [list, personId, perms] = await Promise.all([
                fetchEvents(householdId),
                fetchMyPersonId(),
                fetchMyPermissions(householdId),
            ]);

            setEvents(list);
            setMyPersonId(personId);
            setPermissions(perms);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [householdId]);

    useEffect(() => {
        refresh();
    }, [refresh]);

    return {
        events,
        myPersonId,
        // True when the user can connect and manage the household's Google calendar
        isAdmin: permissions.includes('manage_calendar'),
        // True when the user can edit or delete events made by others
        canManageContent: permissions.includes('manage_content'),
        loading,
        error,
        refresh,
    };
}
