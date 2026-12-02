import { useCallback, useEffect } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { todayIso } from '../chores/choreUtils';
import { fetchOneOffs, type OneOffChore } from '../chores/oneOffApi';
import { fetchPantry, type PantryItem } from '../kitchen/kitchenApi';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { listHouseholdMembers, type HouseholdMember } from '../members/memberApi';
import {
    fetchLogsOn,
    fetchPets,
    fetchRoutines,
    messageOf,
    subscribeToPetChanges,
    type Pet,
    type PetLog,
    type Routine,
} from './petsApi';

const NO_PETS: Pet[] = [];
const NO_ROUTINES: Routine[] = [];
const NO_LOGS: PetLog[] = [];
const NO_MEMBERS: HouseholdMember[] = [];
const NO_ONE_OFFS: OneOffChore[] = [];
const NO_PANTRY: PantryItem[] = [];

/**
 * One action can change several rows at once (finishing a pushed chore updates the
 * chore and adds a pet log), so changes arriving within this window reload once.
 */
const LIVE_RELOAD_DELAY_MS = 300;

export function usePets(householdId: string) {
    const load = useCallback(async () => {
        const day = todayIso();
        const [pets, routines, logs, members, myPersonId, oneOffs, pantry] = await Promise.all([
            fetchPets(householdId),
            fetchRoutines(householdId),
            fetchLogsOn(householdId, day),
            listHouseholdMembers(householdId),
            fetchMyPersonId(),
            fetchOneOffs(householdId),
            // Pet care uses pantry items (pet_pantry_phase32.sql); logging a task changes them
            fetchPantry(householdId),
        ]);
        // Chores pushed for today, so the board can show which pet tasks were already handed off
        const pushedToday = oneOffs.filter((o) => o.due_on === day);
        return { pets, routines, logs, members, pushedToday, myPersonId, pantry };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['pets', householdId], load, messageOf);

    // Reload when anyone changes the board: a task logged here or elsewhere, a pushed
    // chore finished on the Chores page, or a routine edited by a manager
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const unsubscribe = subscribeToPetChanges(householdId, () => {
            clearTimeout(timer);
            timer = setTimeout(() => void refresh(), LIVE_RELOAD_DELAY_MS);
        });
        return () => {
            clearTimeout(timer);
            unsubscribe();
        };
    }, [householdId, refresh]);

    return {
        pets: data?.pets ?? NO_PETS,
        routines: data?.routines ?? NO_ROUTINES,
        logs: data?.logs ?? NO_LOGS,
        members: data?.members ?? NO_MEMBERS,
        pushedToday: data?.pushedToday ?? NO_ONE_OFFS,
        pantry: data?.pantry ?? NO_PANTRY,
        myPersonId: data?.myPersonId ?? null,
        loading,
        error,
        refresh,
    };
}

export type PetsData = ReturnType<typeof usePets>;
