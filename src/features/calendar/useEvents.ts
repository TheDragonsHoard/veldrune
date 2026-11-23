import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPermissions } from '../members/memberApi';
import type { PermissionKey } from '../members/permissions';
import {
    fetchEventShares,
    fetchEvents,
    fetchHouseholdMembers,
    fetchMyPersonId,
    type CalendarEvent,
    type EventShare,
    type HouseholdMember,
} from './calendarApi';

export function useEvents(householdId: string) {
    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [shares, setShares] = useState<EventShare[]>([]);
    const [members, setMembers] = useState<HouseholdMember[]>([]);
    const [myPersonId, setMyPersonId] = useState<string | null>(null);
    const [permissions, setPermissions] = useState<PermissionKey[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        setError(null);
        try {
            const [list, personId, perms, roster] = await Promise.all([
                fetchEvents(householdId),
                fetchMyPersonId(),
                fetchMyPermissions(householdId),
                fetchHouseholdMembers(householdId),
            ]);
            const shareList = await fetchEventShares(list.map((e) => e.id));

            setEvents(list);
            setMyPersonId(personId);
            setPermissions(perms);
            setMembers(roster);
            setShares(shareList);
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
        shares,
        members,
        myPersonId,
        // True when the user can manage the Google calendar and share events
        isAdmin: permissions.includes('manage_calendar'),
        // True when the user can edit or delete events made by others
        canManageContent: permissions.includes('manage_content'),
        loading,
        error,
        refresh,
    };
}
