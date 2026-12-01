import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { todayIso } from '../chores/choreUtils';
import { fetchOneOffs, type OneOffChore } from '../chores/oneOffApi';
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

const NO_PETS: Pet[] = [];
const NO_ROUTINES: Routine[] = [];
const NO_LOGS: PetLog[] = [];
const NO_MEMBERS: HouseholdMember[] = [];
const NO_ONE_OFFS: OneOffChore[] = [];

export function usePets(householdId: string) {
    const load = useCallback(async () => {
        const day = todayIso();
        const [pets, routines, logs, members, myPersonId, oneOffs] = await Promise.all([
            fetchPets(householdId),
            fetchRoutines(householdId),
            fetchLogsOn(householdId, day),
            listHouseholdMembers(householdId),
            fetchMyPersonId(),
            fetchOneOffs(householdId),
        ]);
        // Chores pushed for today, so the board can show which pet tasks were already handed off
        const pushedToday = oneOffs.filter((o) => o.due_on === day);
        return { pets, routines, logs, members, pushedToday, myPersonId };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(load, messageOf);

    return {
        pets: data?.pets ?? NO_PETS,
        routines: data?.routines ?? NO_ROUTINES,
        logs: data?.logs ?? NO_LOGS,
        members: data?.members ?? NO_MEMBERS,
        pushedToday: data?.pushedToday ?? NO_ONE_OFFS,
        myPersonId: data?.myPersonId ?? null,
        loading,
        error,
        refresh,
    };
}

export type PetsData = ReturnType<typeof usePets>;
