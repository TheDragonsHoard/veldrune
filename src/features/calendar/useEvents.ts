import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { useAccess } from '../members/useAccess';
import { fetchEvents, fetchMyPersonId, type CalendarEvent } from './calendarApi';

const NO_EVENTS: CalendarEvent[] = [];

export function useEvents(householdId: string) {
    const load = useCallback(async () => {
        const [events, myPersonId] = await Promise.all([fetchEvents(householdId), fetchMyPersonId()]);
        return { events, myPersonId };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['events', householdId], load);

    // Permissions come from the shared access cache (5 minutes, refreshed when roles
    // change), not with every events load
    const access = useAccess(householdId);

    return {
        events: data?.events ?? NO_EVENTS,
        myPersonId: data?.myPersonId ?? null,
        // True when the user can connect and manage the household's Google calendar
        isAdmin: access.can('manage_calendar'),
        // True when the user can edit or delete events made by others
        canManageContent: access.can('manage_content'),
        // Wait for both, so Host-only controls don't appear a moment after the calendar
        loading: loading || access.loading,
        error: error ?? access.error,
        refresh,
    };
}
