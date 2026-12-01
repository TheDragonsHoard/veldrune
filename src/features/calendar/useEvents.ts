import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPermissions } from '../members/memberApi';
import type { PermissionKey } from '../members/permissions';
import { fetchEvents, fetchMyPersonId, type CalendarEvent } from './calendarApi';

const NO_EVENTS: CalendarEvent[] = [];
const NO_PERMISSIONS: PermissionKey[] = [];

export function useEvents(householdId: string) {
    const load = useCallback(async () => {
        const [events, myPersonId, permissions] = await Promise.all([
            fetchEvents(householdId),
            fetchMyPersonId(),
            fetchMyPermissions(householdId),
        ]);
        return { events, myPersonId, permissions };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['events', householdId], load);
    const permissions = data?.permissions ?? NO_PERMISSIONS;

    return {
        events: data?.events ?? NO_EVENTS,
        myPersonId: data?.myPersonId ?? null,
        // True when the user can connect and manage the household's Google calendar
        isAdmin: permissions.includes('manage_calendar'),
        // True when the user can edit or delete events made by others
        canManageContent: permissions.includes('manage_content'),
        loading,
        error,
        refresh,
    };
}
