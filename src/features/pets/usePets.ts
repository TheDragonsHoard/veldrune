import { useCallback, useEffect, useState } from 'react';
import { todayIso } from '../chores/choreUtils';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { listHouseholdMembers, type HouseholdMember } from '../members/memberApi';
import {
    fetchLogsOn,
    fetchPets,
    fetchRoutines,
    messageOf,
    type Pet,
    type PetLog,
    type Routine,
} from './petsApi';

export function usePets(householdId: string) {
    const [pets, setPets] = useState<Pet[]>([]);
    const [routines, setRoutines] = useState<Routine[]>([]);
    const [logs, setLogs] = useState<PetLog[]>([]);
    const [members, setMembers] = useState<HouseholdMember[]>([]);
    const [myPersonId, setMyPersonId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        try {
            const [petList, routineList, logList, roster, me] = await Promise.all([
                fetchPets(householdId),
                fetchRoutines(householdId),
                fetchLogsOn(householdId, todayIso()),
                listHouseholdMembers(householdId),
                fetchMyPersonId(),
            ]);
            setPets(petList);
            setRoutines(routineList);
            setLogs(logList);
            setMembers(roster);
            setMyPersonId(me);
            setError(null);
        } catch (err) {
            setError(messageOf(err));
        } finally {
            setLoading(false);
        }
    }, [householdId]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    return { pets, routines, logs, members, myPersonId, loading, error, refresh };
}

export type PetsData = ReturnType<typeof usePets>;
